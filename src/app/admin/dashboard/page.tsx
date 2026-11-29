import { Suspense } from "react";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { cairoDay, cairoDateLabel } from "@/lib/cairo";
import { change, daysBetween, periodRange, previousRange, type PeriodKey, type Range } from "@/lib/periods";
import { fmtQty } from "@/lib/units";
import { BarChart, HBars, KpiTile } from "./charts";

type Unit = "g" | "ml" | "pcs";
type Kpis = {
  sales: { orders: number; revenue: number; drinks: number; by_day: { day: string; revenue: number; orders: number; cost: number }[]; by_hour: { hour: number; orders: number; drinks: number }[] };
  cost: { cogs: number; ingredients: number; packaging: number; restock_spend: number; waste_cost: number };
  consumption: { name: string; unit: Unit; kind: string; qty: number; cost: number; waste_qty: number; waste_cost: number }[];
  customers: { unique: number; new: number; returning: number; new_revenue: number; returning_revenue: number; repeat: number; top: { name: string; phone: string; orders: number; revenue: number }[] };
  products: { id: string; name: string; category: string; status: string; qty: number; revenue: number; cost: number }[];
  addons: { name: string; drinks: number; revenue: number; by_drink: Record<string, number> | null }[];
  drinks_by_name: Record<string, number>;
};

const PERIODS: { key: Exclude<PeriodKey, "custom">; label: string }[] = [
  { key: "this_week", label: "This week" },
  { key: "last_week", label: "Last week" },
  { key: "this_month", label: "This month" },
  { key: "last_month", label: "Last month" },
];
const egp = (n: number) => `${Math.round(Number(n)).toLocaleString("en-US")} EGP`;
const pct = (n: number | null) => (n === null ? "–" : `${n.toFixed(1)}%`);
const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

export default function DashboardPage({ searchParams }: PageProps<"/admin/dashboard">) {
  return (
    <Suspense fallback={<p className="card p-6">Crunching the numbers…</p>}>
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}

async function Dashboard({ searchParams }: { searchParams: PageProps<"/admin/dashboard">["searchParams"] }) {
  const { supabase } = await requireAdmin();
  const sp = await searchParams;
  const today = cairoDay();

  const { data: s } = await supabase.from("settings").select("week_starts_on, margin_target_pct").eq("id", 1).single();
  const weekStart = Number(s?.week_starts_on ?? 6);
  const target = Number(s?.margin_target_pct ?? 60);

  let key: PeriodKey = PERIODS.some((p) => p.key === sp.period) ? (sp.period as PeriodKey) : "this_week";
  let range: Range;
  if (sp.period === "custom" && isDay(sp.from) && isDay(sp.to) && sp.from <= sp.to && daysBetween(sp.from, sp.to) <= 366) {
    key = "custom";
    range = { from: sp.from, to: sp.to };
  } else {
    range = periodRange(key === "custom" ? "this_week" : key, today, weekStart);
  }
  const prev = previousRange(range);

  const [curRes, prevRes] = await Promise.all([
    supabase.rpc("admin_kpis", { p_from: range.from, p_to: range.to }),
    supabase.rpc("admin_kpis", { p_from: prev.from, p_to: prev.to }),
  ]);
  if (curRes.error || prevRes.error) throw curRes.error ?? prevRes.error;
  const k = curRes.data as Kpis;
  const p = prevRes.data as Kpis;

  // Headline numbers.
  const profit = (x: Kpis) => Number(x.sales.revenue) - Number(x.cost.cogs);
  const margin = (x: Kpis) => (Number(x.sales.revenue) > 0 ? (profit(x) / Number(x.sales.revenue)) * 100 : null);
  const aov = (x: Kpis) => (x.sales.orders ? Number(x.sales.revenue) / x.sales.orders : 0);
  const repeatRate = (x: Kpis) => (x.customers.unique ? (x.customers.repeat / x.customers.unique) * 100 : null);
  const overhead = Math.max(0, Number(k.cost.cogs) - Number(k.cost.ingredients) - Number(k.cost.packaging));

  // Busiest hours (Cairo).
  const hours = k.sales.by_hour.map((h) => ({
    label: `${h.hour % 12 || 12} ${h.hour < 12 ? "AM" : "PM"}`,
    value: Number(h.orders),
    display: `${h.orders} orders`,
    sub: `· ${h.drinks} drinks`,
  }));
  const morning = k.sales.by_hour.filter((h) => h.hour < 16).reduce((a, h) => a + Number(h.orders), 0);
  const evening = k.sales.by_hour.filter((h) => h.hour >= 16).reduce((a, h) => a + Number(h.orders), 0);

  // Products: mix and menu matrix (popularity vs profit per drink).
  const totalDrinks = Number(k.sales.drinks) || 0;
  const sold = k.products.filter((x) => Number(x.qty) > 0);
  const avgQty = sold.length ? totalDrinks / sold.length : 0;
  const unitProfit = (x: Kpis["products"][number]) => (Number(x.revenue) - Number(x.cost)) / Number(x.qty);
  const avgProfit = sold.length ? sold.reduce((a, x) => a + unitProfit(x), 0) / sold.length : 0;
  const quad = (x: Kpis["products"][number]) => {
    const popular = Number(x.qty) >= avgQty * 0.7; // classic menu-engineering 70% rule
    const rich = unitProfit(x) >= avgProfit;
    return popular && rich ? "stars" : popular ? "workhorses" : rich ? "puzzles" : "dogs";
  };
  const matrix = { stars: [] as string[], workhorses: [] as string[], puzzles: [] as string[], dogs: [] as string[] };
  sold.forEach((x) => matrix[quad(x)].push(x.name));
  const zeroSales = k.products.filter((x) => Number(x.qty) === 0 && x.status === "active").map((x) => x.name);
  const byCategory = (cat: string) => k.products.filter((x) => x.category === cat).reduce((a, x) => ({ qty: a.qty + Number(x.qty), rev: a.rev + Number(x.revenue) }), { qty: 0, rev: 0 });
  const coffee = byCategory("coffee");
  const matcha = byCategory("matcha");
  const addonRevenue = k.addons.reduce((a, x) => a + Number(x.revenue), 0);

  const periodLink = (key2: string, label: string) => (
    <Link
      key={key2}
      href={`/admin/dashboard?period=${key2}`}
      aria-current={key === key2 ? "page" : undefined}
      className={`rounded-full border-[1.5px] border-brown px-3 py-2 text-sm font-semibold ${key === key2 ? "bg-brown text-cream" : "bg-cream"}`}
    >
      {label}
    </Link>
  );

  return (
    <div className="space-y-4">
      <section className="card p-4 sm:p-6">
        <h1 className="font-serif text-3xl font-bold italic">Dashboard</h1>
        <nav aria-label="Period" className="mt-3 flex flex-wrap items-center gap-2">
          {PERIODS.map((x) => periodLink(x.key, x.label))}
          <form className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="period" value="custom" />
            <label className="sr-only" htmlFor="from">From</label>
            <input id="from" type="date" name="from" defaultValue={range.from} className="field !min-h-10 !w-auto !py-1" />
            <label className="sr-only" htmlFor="to">To</label>
            <input id="to" type="date" name="to" defaultValue={range.to} className="field !min-h-10 !w-auto !py-1" />
            <button className="btn btn-secondary !min-h-10 text-sm">Show</button>
          </form>
        </nav>
        <p className="mt-2 text-sm">
          <strong>{cairoDateLabel(range.from)} – {cairoDateLabel(range.to)}</strong>, compared with {cairoDateLabel(prev.from)} – {cairoDateLabel(prev.to)}.
          Confirmed orders only, by pickup day.
        </p>
      </section>

      <section className="card p-4 sm:p-6" aria-labelledby="h-sales">
        <h2 id="h-sales" className="font-serif text-2xl font-bold italic">Sales</h2>
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <KpiTile label="Revenue" value={egp(k.sales.revenue)} delta={change(Number(k.sales.revenue), Number(p.sales.revenue))} />
          <KpiTile label="Orders" value={String(k.sales.orders)} delta={change(k.sales.orders, p.sales.orders)} />
          <KpiTile label="Drinks" value={String(k.sales.drinks)} delta={change(Number(k.sales.drinks), Number(p.sales.drinks))} />
          <KpiTile label="Avg order" value={egp(aov(k))} delta={change(aov(k), aov(p))} />
        </dl>
        <h3 className="mt-5 font-semibold">Revenue per day</h3>
        <BarChart
          label="Revenue per day"
          data={k.sales.by_day.map((d) => ({
            label: cairoDateLabel(d.day).split(" ").slice(1).join(" "),
            value: Number(d.revenue),
            tip: `${cairoDateLabel(d.day)}: ${egp(d.revenue)} · ${d.orders} orders`,
          }))}
          format={(v) => egp(v)}
        />
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <div>
            <h3 className="font-semibold">Busiest pickup hours</h3>
            {hours.length ? <HBars label="Orders by pickup hour" rows={hours} /> : <p className="text-sm">No orders yet.</p>}
          </div>
          <div>
            <h3 className="font-semibold">Morning vs evening</h3>
            <HBars
              label="Orders by shift"
              rows={[
                { label: "Morning", value: morning, display: `${morning} orders` },
                { label: "Evening", value: evening, display: `${evening} orders` },
              ]}
            />
          </div>
        </div>
      </section>

      <section className="card p-4 sm:p-6" aria-labelledby="h-margin">
        <h2 id="h-margin" className="font-serif text-2xl font-bold italic">Cost & margins</h2>
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <KpiTile label="Gross profit" value={egp(profit(k))} delta={change(profit(k), profit(p))} />
          <KpiTile label="Margin" value={pct(margin(k))} note={margin(k) !== null && margin(k)! < target ? `below your ${target}% target` : `target ${target}%`} />
          <KpiTile label="Cost of drinks" value={egp(k.cost.cogs)} delta={change(Number(k.cost.cogs), Number(p.cost.cogs))} goodWhenDown />
          <KpiTile label="Avg cost / drink" value={egp(totalDrinks ? Number(k.cost.cogs) / totalDrinks : 0)} />
          <KpiTile label="Ingredients" value={egp(k.cost.ingredients)} />
          <KpiTile label="Packaging" value={egp(k.cost.packaging)} />
          <KpiTile label="Overhead" value={egp(overhead)} />
          <KpiTile label="Restock spend" value={egp(k.cost.restock_spend)} delta={change(Number(k.cost.restock_spend), Number(p.cost.restock_spend))} goodWhenDown note="money paid for stock" />
        </dl>
        <h3 className="mt-5 font-semibold">Profit per day</h3>
        <BarChart
          label="Gross profit per day"
          data={k.sales.by_day.map((d) => ({
            label: cairoDateLabel(d.day).split(" ").slice(1).join(" "),
            value: Math.max(0, Number(d.revenue) - Number(d.cost)),
            tip: `${cairoDateLabel(d.day)}: profit ${egp(Number(d.revenue) - Number(d.cost))} (revenue ${egp(d.revenue)}, cost ${egp(d.cost)})`,
          }))}
          format={(v) => egp(v)}
        />
        {Number(k.cost.cogs) === 0 && Number(k.sales.revenue) > 0 && (
          <p className="mt-2 text-sm font-semibold">Costs show 0 until you restock ingredients with real prices (Inventory).</p>
        )}
      </section>

      <section className="card p-4 sm:p-6" aria-labelledby="h-cons">
        <h2 id="h-cons" className="font-serif text-2xl font-bold italic">Consumption</h2>
        <p className="text-sm">What these orders used, and what was wasted ({egp(k.cost.waste_cost)}{Number(k.cost.cogs) > 0 ? `, ${((Number(k.cost.waste_cost) / Number(k.cost.cogs)) * 100).toFixed(1)}% of cost` : ""}).</p>
        {k.consumption.length ? (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[480px] text-sm">
              <thead>
                <tr className="border-b-[1.5px] border-brown text-left">
                  <th className="py-2">Item</th><th className="text-right">Used</th><th className="text-right">Cost</th><th className="text-right">Wasted</th>
                </tr>
              </thead>
              <tbody>
                {k.consumption.slice(0, 15).map((c) => (
                  <tr key={c.name} className="border-b border-brown/15">
                    <td className="py-1.5">{c.name}</td>
                    <td className="text-right">{fmtQty(c.qty, c.unit)}</td>
                    <td className="text-right">{egp(c.cost)}</td>
                    <td className="text-right">{Number(c.waste_qty) ? `${fmtQty(c.waste_qty, c.unit)} (${egp(c.waste_cost)})` : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-2 text-sm">Nothing used yet in this period.</p>
        )}
      </section>

      <section className="card p-4 sm:p-6" aria-labelledby="h-cust">
        <h2 id="h-cust" className="font-serif text-2xl font-bold italic">Customers</h2>
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <KpiTile label="Customers" value={String(k.customers.unique)} delta={change(k.customers.unique, p.customers.unique)} />
          <KpiTile label="New" value={String(k.customers.new)} note={`${egp(k.customers.new_revenue)} revenue`} />
          <KpiTile label="Returning" value={String(k.customers.returning)} note={`${egp(k.customers.returning_revenue)} revenue`} />
          <KpiTile label="Repeat rate" value={pct(repeatRate(k))} note="ordered 2+ times this period" />
        </dl>
        <h3 className="mt-5 font-semibold">Top customers</h3>
        {k.customers.top.length ? (
          <HBars
            label="Top customers by spend"
            rows={k.customers.top.map((c) => ({ label: c.name, value: Number(c.revenue), display: egp(c.revenue), sub: `· ${c.orders} orders` }))}
          />
        ) : (
          <p className="text-sm">No customers yet in this period.</p>
        )}
        <Link href="/admin/customers" className="mt-3 inline-block text-sm font-semibold underline">All customers & “we miss you” list →</Link>
      </section>

      <section className="card p-4 sm:p-6" aria-labelledby="h-prod">
        <h2 id="h-prod" className="font-serif text-2xl font-bold italic">Products</h2>
        <div className="mt-3 grid gap-5 sm:grid-cols-2">
          <div>
            <h3 className="font-semibold">Most → least sold</h3>
            {sold.length ? (
              <HBars
                label="Drinks sold"
                rows={sold.map((x) => ({
                  label: x.name,
                  value: Number(x.qty),
                  display: String(x.qty),
                  sub: `· ${totalDrinks ? ((Number(x.qty) / totalDrinks) * 100).toFixed(0) : 0}%`,
                }))}
              />
            ) : (
              <p className="text-sm">No drinks sold yet in this period.</p>
            )}
            {zeroSales.length > 0 && <p className="mt-2 text-sm"><strong>No sales:</strong> {zeroSales.join(", ")}</p>}
          </div>
          <div>
            <h3 className="font-semibold">Product mix (revenue)</h3>
            <HBars
              label="Revenue by category"
              rows={[
                { label: "Coffee", value: coffee.rev, display: egp(coffee.rev), sub: `· ${coffee.qty} drinks` },
                { label: "Matcha", value: matcha.rev, display: egp(matcha.rev), sub: `· ${matcha.qty} drinks` },
                { label: "Add-ons", value: addonRevenue, display: egp(addonRevenue) },
              ]}
            />
            <h3 className="mt-5 font-semibold">Add-ons</h3>
            {k.addons.length ? (
              <ul className="mt-1 space-y-2 text-sm">
                {k.addons.map((a) => (
                  <li key={a.name}>
                    <strong>{a.name}</strong>: on {a.drinks} of {totalDrinks} drinks ({totalDrinks ? ((a.drinks / totalDrinks) * 100).toFixed(0) : 0}%) · {egp(a.revenue)}
                    <span className="block text-xs">
                      {Object.entries(a.by_drink ?? {})
                        .sort((x, y) => y[1] - x[1])
                        .map(([drink, n]) => `${drink} ${k.drinks_by_name[drink] ? Math.round((n / k.drinks_by_name[drink]) * 100) : 0}%`)
                        .join(" · ")}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm">No add-ons sold yet.</p>
            )}
          </div>
        </div>

        <h3 className="mt-6 font-semibold">Menu matrix</h3>
        <p className="text-sm">Popularity (vs average) × profit per drink (vs average). Promote Stars, re-price Workhorses, push Puzzles, rethink Dogs.</p>
        <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
          {([
            ["stars", "Stars", "popular · high profit"],
            ["puzzles", "Puzzles", "less popular · high profit"],
            ["workhorses", "Workhorses", "popular · low profit"],
            ["dogs", "Dogs", "less popular · low profit"],
          ] as const).map(([q, title, sub]) => (
            <div key={q} className="rounded-xl border-[1.5px] border-brown bg-[#FFF8F4] p-3">
              <p className="font-bold">{title}</p>
              <p className="text-xs">{sub}</p>
              <p className="mt-1">{matrix[q].length ? matrix[q].join(", ") : "–"}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
