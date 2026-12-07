import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth";
import { ActionForm } from "@/components/action-form";
import { CATEGORIES, type Category } from "@/lib/booking";
import { cairoDateLabel, cairoDay } from "@/lib/cairo";
import { createPromo, setPromoActive, updatePromo } from "./actions";

type Promo = {
  code: string;
  kind: "percent" | "fixed";
  amount: number;
  category: Category | null;
  active: boolean;
  expires_on: string | null;
  max_uses: number | null;
  once_per_customer: boolean;
  min_order: number | null;
};

const nowMs = () => Date.now(); // same pattern as the Customers page (keeps the render pure for the linter)

export default function PromosPage() {
  return (
    <Suspense fallback={<p className="card p-6">Loading promo codes…</p>}>
      <Promos />
    </Suspense>
  );
}

async function Promos() {
  const { supabase } = await requireAdmin();
  const [promosRes, usesRes] = await Promise.all([
    supabase.from("promo_codes").select("*").order("created_at", { ascending: false }),
    // Orders that used a code and still count (not cancelled/expired), like the database's own limit check.
    supabase.from("orders").select("promo_code, discount, status, expires_at").not("promo_code", "is", null),
  ]);
  if (promosRes.error) throw promosRes.error;
  const promos = promosRes.data as Promo[];
  const now = nowMs();
  const uses = new Map<string, { n: number; given: number }>();
  for (const o of usesRes.data ?? []) {
    const counts = !["expired", "cancelled"].includes(o.status) && !(o.status === "pending_payment" && Date.parse(o.expires_at) <= now);
    if (!counts) continue;
    const u = uses.get(o.promo_code) ?? { n: 0, given: 0 };
    uses.set(o.promo_code, { n: u.n + 1, given: u.given + Number(o.discount) });
  }
  const today = cairoDay();

  return (
    <div className="space-y-4">
      <section className="card p-4 sm:p-6">
        <h1 className="font-serif text-3xl font-bold italic">Promo codes</h1>
        <p className="mt-1 text-sm">Customers type a code at checkout. Leave a limit empty for no limit.</p>
        <ActionForm action={createPromo} submitLabel="Create code" className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Code" name="code" required minLength={3} maxLength={20} placeholder="NONZ10" autoCapitalize="characters" />
          </div>
          <PromoFields minDate={today} />
        </ActionForm>
      </section>

      <section className="card p-4 sm:p-6">
        {promos.length === 0 && <p>No promo codes yet.</p>}
        <ul className="divide-y divide-brown/20">
          {promos.map((p) => {
            const u = uses.get(p.code) ?? { n: 0, given: 0 };
            const expired = p.expires_on !== null && p.expires_on < today;
            const usedUp = p.max_uses !== null && u.n >= p.max_uses;
            const live = p.active && !expired && !usedUp;
            const rules = [
              p.min_order ? `min ${Number(p.min_order)} EGP` : null,
              p.once_per_customer ? "once per customer" : null,
              p.expires_on ? `until ${cairoDateLabel(p.expires_on)}` : null,
            ].filter(Boolean);
            return (
              <li key={p.code} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
                <span className="font-bold tracking-wider">{p.code}</span>
                <span className="font-semibold">
                  {p.kind === "percent" ? `${Number(p.amount)}% off` : `${Number(p.amount)} EGP off`}{" "}
                  {p.category ? `${CATEGORIES.find((c) => c.key === p.category)?.title ?? p.category} only` : "all drinks"}
                </span>
                <span
                  className={`rounded-full border-[1.5px] border-brown px-2 text-xs font-bold ${live ? "bg-[#BFE3C6]" : "bg-[#E3E0DD]"}`}
                >
                  {live ? "On" : !p.active ? "Off" : expired ? "Expired" : "Used up"}
                </span>
                <span className="w-full text-sm sm:w-auto">
                  Used {u.n}
                  {p.max_uses ? ` of ${p.max_uses}` : ""} · {Math.round(u.given)} EGP given
                  {rules.length > 0 && <> · {rules.join(" · ")}</>}
                </span>
                <ActionForm
                  action={setPromoActive.bind(null, p.code, !p.active)}
                  submitLabel={p.active ? "Switch off" : "Switch on"}
                  variant="secondary"
                  className="sm:ml-auto"
                />
                <details className="w-full">
                  <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold underline">Edit {p.code}</summary>
                  <ActionForm action={updatePromo.bind(null, p.code)} submitLabel="Save changes" className="mt-2 space-y-3">
                    <PromoFields p={p} />
                    <p className="text-xs">Orders already placed keep the discount they got.</p>
                  </ActionForm>
                </details>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

/** Discount, scope and limits; pre-filled from p when editing. Shared by Create and Edit. */
function PromoFields({ p, minDate }: { p?: Promo; minDate?: string }) {
  const opt = (v: number | null | undefined) => (v === null || v === undefined ? undefined : Number(v));
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="text-sm font-semibold">Discount type</span>
          <select name="kind" defaultValue={p?.kind ?? "percent"} className="field mt-1">
            <option value="percent">% off</option>
            <option value="fixed">EGP off</option>
          </select>
        </label>
        <Field label="Amount (% or EGP)" name="amount" type="number" required min={1} step="1" placeholder="10" defaultValue={opt(p?.amount)} />
        <label className="block">
          <span className="text-sm font-semibold">Applies to</span>
          <select name="category" defaultValue={p?.category ?? "all"} className="field mt-1">
            <option value="all">All drinks</option>
            {CATEGORIES.map((c) => (
              <option key={c.key} value={c.key}>Only {c.title}</option>
            ))}
          </select>
        </label>
        <Field label="Last day it works (optional)" name="expires_on" type="date" min={minDate} defaultValue={p?.expires_on ?? undefined} />
        <Field label="Max total uses (optional)" name="max_uses" type="number" min={1} step="1" placeholder="e.g. 20" defaultValue={opt(p?.max_uses)} />
        <Field label="Minimum order, EGP (optional)" name="min_order" type="number" min={0} step="1" placeholder="e.g. 200" defaultValue={opt(p?.min_order)} />
      </div>
      <label className="flex min-h-11 items-center gap-2">
        <input name="once_per_customer" type="checkbox" defaultChecked={p?.once_per_customer} className="size-5 accent-[var(--brown)]" />
        <span className="text-sm font-semibold">Once per customer (per phone number)</span>
      </label>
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
