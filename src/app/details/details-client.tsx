"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { BasketBar, barButtonOff, barButtonOn } from "@/components/basket-bar";
import { BasketEditor } from "@/components/basket-editor";
import { cartTotals, categoryTotals, lineNote, normalizeEgPhone, bakeDealDiscount } from "@/lib/booking";
import { cart, useCart } from "@/lib/cart-store";
import { readCustomer, saveCustomer } from "@/lib/customer";
import { rememberOrder } from "@/lib/recent-orders";
import { placeOrder, previewPromo } from "./actions";


export function DetailsClient({ dealPct }: { dealPct: number }) {
  const router = useRouter();
  const { lines, slot } = useCart();
  const { drinks, total } = cartTotals(lines);
  // Returning customers: name + phone remembered on this device only. (Inputs only render after
  // the cart loads on the client, so reading localStorage here can't cause a hydration mismatch.)
  const [name, setName] = useState(() => readCustomer()?.name ?? "");
  const [phone, setPhone] = useState(() => readCustomer()?.phone ?? "");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<{ text: string; slotProblem?: boolean } | null>(null);
  const [touched, setTouched] = useState(false);
  const [pending, startTransition] = useTransition();
  const [placed, setPlaced] = useState<string | null>(null);
  const [promoInput, setPromoInput] = useState("");
  const [promo, setPromo] = useState<{ code: string; discount: number } | null>(null);
  const [promoMsg, setPromoMsg] = useState("");
  const [checking, startCheck] = useTransition();
  const deal = bakeDealDiscount(lines, dealPct);
  const payable = Math.max(0, total - (promo?.discount ?? 0) - deal);

  function applyPromo(code = promoInput) {
    if (!code.trim()) return;
    startCheck(async () => {
      const res = await previewPromo(code, phone, total, categoryTotals(lines));
      setPromo(res.ok ? { code: res.code, discount: res.discount } : null);
      setPromoMsg(res.ok ? "" : res.error);
    });
  }
  // The discount (and a code's minimum order) depends on the basket: re-check when the total changes.
  useEffect(() => {
    if (promo) applyPromo(promo.code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total]);

  const phoneOk = normalizeEgPhone(phone) !== null;
  const ready = name.trim().length > 0 && phoneOk && drinks > 0 && !!slot;

  function submit(e?: React.FormEvent) {
    e?.preventDefault();
    setTouched(true);
    if (!ready || pending || !slot) return;
    setError(null);
    startTransition(async () => {
      const res = await placeOrder({
        name: name.trim(),
        phone,
        notes: notes.trim(),
        pickupAt: slot.pickupAt,
        items: lines.map((l) => ({ itemId: l.itemId, qty: l.qty, addonIds: l.addons.map((a) => a.id), note: lineNote(l) })),
        promo: promo?.code,
      });
      if (res.ok) {
        saveCustomer({ name, phone });
        rememberOrder(res.code, slot.label);
        setPlaced(res.code);
        router.push(`/o/${res.code}`);
        cart.clear();
      } else {
        if (res.slotProblem) cart.setSlot(null);
        if (res.promoProblem) setPromo(null);
        setError({ text: res.error, slotProblem: res.slotProblem });
      }
    });
  }

  if (placed) {
    return <p className="card p-6 text-center font-semibold">Order placed! Opening your order…</p>;
  }

  if (!drinks || !slot) {
    return (
      <div className="card p-6 text-center">
        <p className="font-serif text-2xl font-bold italic">{drinks ? "Pick a pickup time first" : "Your basket is empty"}</p>
        <Link href={drinks ? "/time" : "/"} className="btn btn-primary mt-4 inline-flex items-center">
          {drinks ? "Choose a time" : "Back to the menu"}
        </Link>
      </div>
    );
  }

  return (
    <>
      <form id="details-form" onSubmit={submit} noValidate className="card px-[18px] pb-5 pt-4">
        <Link href="/time" className="inline-flex min-h-11 items-center text-[15px] font-bold">← Back</Link>
        <h1 className="mb-3 font-serif text-[34px] font-bold italic">Your details</h1>

        <label className="block text-[13px] font-bold">
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} required className="field mt-1 text-base" />
        </label>
        {touched && !name.trim() && <p className="mt-1 text-sm font-semibold text-red-800">Please enter your name.</p>}

        <label className="mt-2.5 block text-[13px] font-bold">
          Phone (WhatsApp)
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            type="tel"
            inputMode="tel"
            placeholder="01xxxxxxxxx"
            autoComplete="tel"
            required
            aria-invalid={touched && !phoneOk}
            className="field mt-1 text-base"
          />
        </label>
        {touched && !phoneOk && <p className="mt-1 text-sm font-semibold text-red-800">Enter an Egyptian mobile number, like 01xxxxxxxxx.</p>}

        <h2 className="mt-5 border-t-[1.5px] border-brown pt-3 font-serif text-2xl font-bold italic">Your order</h2>
        <BasketEditor compact />
        <Link href="/" className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold underline">+ Add more drinks</Link>

        <label className="mt-2 block text-[13px] font-bold">
          Note for the whole order (optional)
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="Anything else we should know?"
            className="field mt-1 resize-none text-base"
          />
        </label>

        <div className="mt-3">
          <label htmlFor="promo" className="block text-[13px] font-bold">Promo code (optional)</label>
          <div className="mt-1 flex gap-2">
            <input
              id="promo"
              value={promoInput}
              onChange={(e) => setPromoInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault(); // Enter here applies the code, it doesn't place the order
                  applyPromo();
                }
              }}
              maxLength={20}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              className="field flex-1 text-base tracking-wider"
            />
            <button type="button" onClick={() => applyPromo()} disabled={!promoInput.trim() || checking} className="btn btn-secondary">
              {checking ? "Checking…" : "Apply"}
            </button>
          </div>
          {promo && (
            <p role="status" className="mt-1 flex flex-wrap items-center gap-x-2 text-sm font-semibold">
              ✓ {promo.code} applied: −{promo.discount} EGP
              <button type="button" onClick={() => setPromo(null)} className="min-h-11 underline">Remove</button>
            </p>
          )}
          {promoMsg && <p role="alert" className="mt-1 text-sm font-semibold text-red-800">{promoMsg}</p>}
        </div>

        <div className="mt-4 border-t-[1.5px] border-brown pt-2.5">
          <p className="mt-1.5 flex justify-between text-sm"><span>Pickup</span><span className="font-bold">{slot.label}</span></p>
          {(promo || deal > 0) && <p className="mt-1.5 flex justify-between text-sm"><span>Basket</span><span>{total} EGP</span></p>}
          {deal > 0 && (
            <p className="mt-1.5 flex justify-between text-sm"><span>Coffee + bake deal ({dealPct}% off)</span><span className="font-bold">−{deal} EGP</span></p>
          )}
          {promo && <p className="mt-1.5 flex justify-between text-sm"><span>Promo {promo.code}</span><span className="font-bold">−{promo.discount} EGP</span></p>}
          <p className="mt-1.5 flex justify-between text-lg font-bold"><span>Total</span><span>{payable} EGP</span></p>
          <p className="mt-2.5 text-xs">You&apos;ll pay by InstaPay on the next screen. We hold your slot while you pay.</p>
        </div>

        {error && (
          <div role="alert" className="mt-4 rounded-xl border-[1.5px] border-brown bg-cream p-3 text-sm font-semibold">
            {error.text}{" "}
            {error.slotProblem && <Link href="/time" className="underline">Choose another time</Link>}
          </div>
        )}
      </form>

      <BasketBar
        editable={false}
        title={`${payable} EGP`}
        sub={ready ? "Ready to place" : "Add your name and phone"}
        action={
          <button type="submit" form="details-form" disabled={pending} className={ready && !pending ? barButtonOn : barButtonOff.replace("pointer-events-none ", "")}>
            {pending ? "Placing…" : "Place order"}
          </button>
        }
      />
    </>
  );
}
