import { Suspense } from "react";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { requireBakesAccess } from "@/lib/auth";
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
};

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
  const { data, error } = await supabase.rpc("bakes_overview");
  if (error) throw error;
  const bakes = (data ?? []) as Bake[];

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
