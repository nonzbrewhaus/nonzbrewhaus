import { Suspense } from "react";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { requireBakesAccess } from "@/lib/auth";
import { cairoDateTime } from "@/lib/cairo";
import { setPassword } from "@/app/admin/settings/actions";
import { signOut } from "@/app/login/actions";
import { changeBakeStock, saveBake, setBakeStatus } from "./actions";

type Bake = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  status: "active" | "paused";
  sort_order: number;
  on_hand: number;
  available: number;
  sold_today: number;
  sold_total: number;
  cost_each: number;
};

/** One bake line of a paid order (bake_sales). deal_share = her half of that order's coffee + bake deal. */
type Sale = {
  order_code: string;
  pickup_at: string;
  customer: string;
  status: string;
  bake: string;
  qty: number;
  price: number;
  cost_each: number;
  deal_share: number;
};

const SALES_DAYS = 7;
const egp = (n: number) => `${Math.round(n * 10) / 10} EGP`;

export const metadata = { title: "My bakes · Nonzz's Brew Haus" };

/** Oh Crumbs partner page: manage only the "Bakes by Oh Crumbs" section (the owner can open it too). */
export default function BakesPage() {
  return (
    <main className="mx-auto w-full max-w-2xl p-3 sm:p-6">
      <Suspense fallback={<p className="card p-6">Loading your bakes…</p>}>
        <Bakes />
      </Suspense>
    </main>
  );
}

async function Bakes() {
  const { supabase, email, isAdmin } = await requireBakesAccess();
  const [overview, salesRes] = await Promise.all([supabase.rpc("bakes_overview"), supabase.rpc("bake_sales", { p_days: SALES_DAYS })]);
  if (overview.error) throw overview.error;
  if (salesRes.error) throw salesRes.error;
  const bakes = (overview.data ?? []) as Bake[];
  const sales = (salesRes.data ?? []) as Sale[];

  return (
    <>
      <header className="card mb-4 flex flex-wrap items-center gap-3 px-4 py-3">
        <h1 className="flex-1 font-serif text-2xl font-bold italic">My bakes</h1>
        {isAdmin && (
          <Link href="/admin" className="rounded-full px-3 py-2 text-sm font-semibold hover:bg-cream">
            Admin
          </Link>
        )}
        <form action={signOut}>
          <button className="btn btn-secondary !min-h-10 text-sm">Log out</button>
        </form>
      </header>

      <p className="mb-4 px-1 text-sm">
        Everything here is the <b>Bakes by Oh Crumbs</b> section of the menu. When the pieces left reach 0, the bake shows
        &ldquo;Sold out&rdquo; and customers can&apos;t order it. Pieces in orders waiting for payment count as taken.
      </p>

      {bakes.length === 0 && <p className="card mb-4 p-4">No bakes yet. Add your first one below.</p>}

      <ul className="space-y-4">
        {bakes.map((b) => (
          <li key={b.id} className="card p-4">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="font-serif text-xl font-bold italic">{b.name}</h2>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${b.status === "active" ? "bg-brown text-cream" : "border border-brown"}`}>
                {b.status === "active" ? (Number(b.available) > 0 ? "On the menu" : "On the menu · Sold out") : "Hidden"}
              </span>
            </div>
            <p className="mt-1 text-sm">
              <b>{Number(b.available)}</b> left{Number(b.on_hand) !== Number(b.available) && <> ({Number(b.on_hand)} on hand, {Number(b.on_hand) - Number(b.available)} in unpaid orders)</>}
              {" · "}Sold today: <b>{b.sold_today}</b> · All time: <b>{b.sold_total}</b>
            </p>

            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <ActionForm action={changeBakeStock.bind(null, b.id)} submitLabel="Add pieces" className="space-y-2">
                <input type="hidden" name="mode" value="add" />
                <Field label="Baked more: how many?" name="qty" type="number" min={1} max={1000} step={1} required inputMode="numeric" />
              </ActionForm>
              <ActionForm action={changeBakeStock.bind(null, b.id)} submitLabel="Set count" variant="secondary" className="space-y-2">
                <input type="hidden" name="mode" value="set" />
                <Field label="Counted exactly (on hand)" name="qty" type="number" min={0} max={1000} step={1} required inputMode="numeric" defaultValue={Number(b.on_hand)} />
              </ActionForm>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {b.status === "active" ? (
                <ActionForm action={setBakeStatus.bind(null, b.id, "paused")} submitLabel="Hide from menu" variant="secondary" />
              ) : (
                <ActionForm action={setBakeStatus.bind(null, b.id, "active")} submitLabel="Put on the menu" />
              )}
            </div>

            <details className="mt-3">
              <summary className="cursor-pointer py-1 text-sm font-semibold">Edit name, price, description or order</summary>
              <ActionForm action={saveBake.bind(null, b.id)} submitLabel="Save" className="mt-2 space-y-3">
                <BakeFields bake={b} />
              </ActionForm>
              <ActionForm
                action={setBakeStatus.bind(null, b.id, "archived")}
                submitLabel="Remove this bake"
                variant="danger"
                confirm={`Remove ${b.name} from the menu for good? Its past sales stay in the records.`}
                className="mt-3"
              />
            </details>
          </li>
        ))}
      </ul>

      <SalesReport sales={sales} />

      <section className="card mt-6 p-4">
        <h2 className="font-serif text-xl font-bold italic">Add a bake</h2>
        <p className="mt-1 text-sm">It starts hidden with 0 pieces. Add pieces, then tap &ldquo;Put on the menu&rdquo;.</p>
        <ActionForm action={saveBake.bind(null, null)} submitLabel="Add bake" className="mt-3 space-y-3">
          <BakeFields />
        </ActionForm>
      </section>

      {/* Kept small and folded away: only needed once, to stop signing in with email links. */}
      <details className="mt-6 px-1 text-sm">
        <summary className="cursor-pointer py-2 font-semibold underline">Change my password</summary>
        <ActionForm action={setPassword} submitLabel="Save password" variant="secondary" className="mt-2 grid gap-3 sm:grid-cols-2">
          {/* Lets password managers save the password under the right account. */}
          <input type="hidden" name="username" autoComplete="username" value={email} readOnly />
          <Field label="New password" name="password" type="password" minLength={12} maxLength={72} required autoComplete="new-password" />
          <Field label="Type it again" name="confirm" type="password" minLength={12} maxLength={72} required autoComplete="new-password" />
        </ActionForm>
      </details>
    </>
  );
}

function BakeFields({ bake }: { bake?: Bake }) {
  return (
    <>
      <Field label="Name" name="name" required maxLength={80} defaultValue={bake?.name} />
      <Field label="Description" name="description" maxLength={200} defaultValue={bake?.description ?? ""} placeholder="Double Chocolate Cookie" />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Price (EGP)" name="price" type="number" min={0} max={10000} step="any" required defaultValue={bake ? Number(bake.price) : undefined} />
        <Field label="Order on menu (lower = first)" name="sort_order" type="number" min={0} max={999} step={1} required defaultValue={bake?.sort_order ?? 50} />
      </div>
      <Field label="Cost to make one piece (EGP), for your profit" name="cost" type="number" min={0} max={10000} step="any" defaultValue={bake ? Number(bake.cost_each) : undefined} />
    </>
  );
}

function Field({ label, ...input }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="text-sm font-semibold">{label}</span>
      <input {...input} className="field mt-1" />
    </label>
  );
}

/** Who bought what, and her money: sales − her half of the coffee + bake deal = payout; payout − cost = profit. */
function SalesReport({ sales }: { sales: Sale[] }) {
  const orders = new Map<string, Sale[]>();
  for (const s of sales) orders.set(s.order_code, [...(orders.get(s.order_code) ?? []), s]);
  const byBake = new Map<string, { pieces: number; sales: number; cost: number }>();
  for (const s of sales) {
    const b = byBake.get(s.bake) ?? { pieces: 0, sales: 0, cost: 0 };
    byBake.set(s.bake, { pieces: b.pieces + s.qty, sales: b.sales + s.qty * Number(s.price), cost: b.cost + s.qty * Number(s.cost_each) });
  }
  const total = [...byBake.values()].reduce((t, b) => ({ pieces: t.pieces + b.pieces, sales: t.sales + b.sales, cost: t.cost + b.cost }), { pieces: 0, sales: 0, cost: 0 });
  const deal = [...orders.values()].reduce((t, lines) => t + Number(lines[0].deal_share), 0); // once per order
  const payout = total.sales - deal;

  return (
    <section className="card mt-6 p-4">
      <h2 className="font-serif text-xl font-bold italic">Sales &amp; profit (last {SALES_DAYS} days)</h2>
      {sales.length === 0 ? (
        <p className="mt-2 text-sm">No paid orders with your bakes yet.</p>
      ) : (
        <>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
            <dt>Pieces sold</dt><dd className="font-bold sm:col-span-2">{total.pieces}</dd>
            <dt>Sales at menu price</dt><dd className="font-bold sm:col-span-2">{egp(total.sales)}</dd>
            <dt>Your half of the coffee + bake deal</dt><dd className="font-bold sm:col-span-2">−{egp(deal)}</dd>
            <dt>Your payout</dt><dd className="font-bold sm:col-span-2">{egp(payout)}</dd>
            <dt>Cost to make</dt><dd className="font-bold sm:col-span-2">−{egp(total.cost)}</dd>
            <dt className="text-base font-bold">Your profit</dt><dd className="text-base font-bold sm:col-span-2">{egp(payout - total.cost)}</dd>
          </dl>
          <p className="mt-2 text-xs">Paid orders only (confirmed, ready or picked up). Set each bake&apos;s cost under &ldquo;Edit&rdquo; above.</p>

          <h3 className="mt-4 font-bold">By bake</h3>
          <table className="mt-1 w-full text-sm">
            <thead><tr className="text-left"><th className="py-1">Bake</th><th>Pieces</th><th>Sales</th><th>Cost</th><th>Profit*</th></tr></thead>
            <tbody>
              {[...byBake].map(([name, b]) => (
                <tr key={name} className="border-t border-brown/20">
                  <td className="py-1">{name}</td><td>{b.pieces}</td><td>{egp(b.sales)}</td><td>{egp(b.cost)}</td><td>{egp(b.sales - b.cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-xs">*Before the deal share, which is per order.</p>

          <h3 className="mt-4 font-bold">Who bought</h3>
          <ul className="mt-1 divide-y divide-brown/20 text-sm">
            {[...orders].map(([code, lines]) => (
              <li key={code} className="py-2">
                <p><b>{lines[0].customer}</b> · {cairoDateTime(lines[0].pickup_at)} · {lines[0].status.replace("_", " ")}</p>
                <p>{lines.map((l) => `${l.qty} × ${l.bake}`).join(", ")} · {egp(lines.reduce((t, l) => t + l.qty * Number(l.price), 0))}{Number(lines[0].deal_share) > 0 && <> (−{egp(Number(lines[0].deal_share))} deal)</>}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
