import { Suspense } from "react";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { cairoDateLabel } from "@/lib/cairo";

type Customer = {
  phone: string;
  name: string;
  orders: number;
  spent: number;
  first_order: string;
  last_order: string;
  favorite: string | null;
  favorite_addon: string | null;
};

const DAY = 86_400_000;

/** New = first order in the last 30 days; "miss you" = 2+ orders but none in 30 days. */
function classify(now: number) {
  return {
    isNew: (c: Customer) => now - new Date(c.first_order).getTime() < 30 * DAY,
    missYou: (c: Customer) => c.orders >= 2 && now - new Date(c.last_order).getTime() > 30 * DAY,
  };
}
const nowMs = () => Date.now();
const day = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
const egp = (n: number) => `${Math.round(Number(n)).toLocaleString("en-US")} EGP`;

export default function CustomersPage({ searchParams }: PageProps<"/admin/customers">) {
  return (
    <Suspense fallback={<p className="card p-6">Loading customers…</p>}>
      <Customers searchParams={searchParams} />
    </Suspense>
  );
}

async function Customers({ searchParams }: { searchParams: PageProps<"/admin/customers">["searchParams"] }) {
  const { supabase } = await requireAdmin();
  const { q: raw, show } = await searchParams;
  const q = typeof raw === "string" ? raw.trim().toLowerCase().slice(0, 40) : "";
  const { data, error } = await supabase.rpc("admin_customers");
  if (error) throw error;
  const all = data as Customer[];
  const { isNew, missYou } = classify(nowMs());
  const digits = q.replace(/\D/g, "").replace(/^0+/, "");
  let list = all.filter((c) => !q || c.name.toLowerCase().includes(q) || (digits.length >= 3 && c.phone.includes(digits)));
  if (show === "miss") list = list.filter(missYou);
  if (show === "new") list = list.filter(isNew);
  if (show === "regulars") list = list.filter((c) => c.orders >= 3);

  const tab = (key: string | undefined, label: string, count: number) => (
    <Link
      href={`/admin/customers${key ? `?show=${key}` : ""}`}
      aria-current={show === key ? "page" : undefined}
      className={`rounded-full border-[1.5px] border-brown px-3 py-2 text-sm font-semibold ${show === key ? "bg-brown text-cream" : "bg-cream"}`}
    >
      {label} ({count})
    </Link>
  );

  return (
    <div className="space-y-4">
      <section className="card p-4 sm:p-6">
        <h1 className="font-serif text-3xl font-bold italic">Customers</h1>
        <p className="mt-1 text-sm">Everyone with a confirmed order, by phone number. Newest activity first.</p>
        <nav aria-label="Filter" className="mt-3 flex flex-wrap gap-2">
          {tab(undefined, "All", all.length)}
          {tab("new", "New (30 days)", all.filter(isNew).length)}
          {tab("regulars", "Regulars (3+ orders)", all.filter((c) => c.orders >= 3).length)}
          {tab("miss", "We miss you", all.filter(missYou).length)}
        </nav>
        <form className="mt-3 flex gap-2">
          {typeof show === "string" && <input type="hidden" name="show" value={show} />}
          <label htmlFor="cq" className="sr-only">Search customers by name or phone</label>
          <input id="cq" name="q" defaultValue={q} placeholder="Name or phone" className="field !min-h-10 !py-1 sm:!w-64" />
          <button className="btn btn-secondary !min-h-10 text-sm">Search</button>
        </form>
        {show === "miss" && (
          <p className="mt-2 text-sm">Regulars (2+ orders) who haven&apos;t ordered in over 30 days. A friendly message can bring them back.</p>
        )}
      </section>

      <section className="card p-4 sm:p-6">
        {list.length === 0 && <p>No customers here yet.</p>}
        <ul className="divide-y divide-brown/20">
          {list.map((c) => {
            const wa = `https://wa.me/${c.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Hi ${c.name}! It's Nonzz's Brew Haus ☕`)}`;
            return (
              <li key={c.phone} className="py-3">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-semibold">{c.name}</span>
                  <span className="text-sm">{c.phone.replace("+20", "0")}</span>
                  {isNew(c) && <span className="rounded-full border-[1.5px] border-brown bg-[#BFD7F2] px-2 text-xs font-bold">New</span>}
                  {c.orders >= 2 && <span className="rounded-full border-[1.5px] border-brown bg-[#BFE3C6] px-2 text-xs font-bold">Returning</span>}
                  {missYou(c) && <span className="rounded-full border-[1.5px] border-brown bg-[#F6D58E] px-2 text-xs font-bold">Miss you</span>}
                  <span className="ml-auto font-bold">{egp(c.spent)}</span>
                </div>
                <p className="mt-1 text-sm">
                  {c.orders} {c.orders === 1 ? "order" : "orders"} · first {cairoDateLabel(day(c.first_order))} · last {cairoDateLabel(day(c.last_order))}
                  {c.favorite && <> · loves <strong>{c.favorite}</strong></>}
                  {c.favorite_addon && <> + {c.favorite_addon}</>}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Link href={`/admin/search?q=${encodeURIComponent(c.phone)}`} className="btn btn-secondary inline-flex items-center text-sm">Order history</Link>
                  <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-secondary inline-flex items-center text-sm">WhatsApp</a>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
