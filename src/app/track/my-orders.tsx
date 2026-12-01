"use client";

import { useEffect, useState } from "react";
import { normalizeEgPhone } from "@/lib/booking";
import { forgetCustomer, saveCustomer, useCustomer } from "@/lib/customer";
import { createClient } from "@/lib/supabase/client";
import { OrderList, type PhoneOrder } from "./order-list";
import { RecentOrders } from "./recent-orders";

/** Signed in ("remembered" on this phone): their orders. Otherwise: a phone + name sign-in form. */
export function MyOrders() {
  const me = useCustomer();
  return me ? <SignedIn name={me.name} phone={me.phone} /> : <SignIn />;
}

function SignedIn({ name, phone }: { name: string; phone: string }) {
  const [orders, setOrders] = useState<PhoneOrder[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    createClient()
      .rpc("orders_by_phone", { p_phone: phone })
      .then(({ data, error }) => {
        if (!live) return;
        setFailed(!!error);
        setOrders((data ?? []) as PhoneOrder[]);
      });
    return () => {
      live = false;
    };
  }, [phone]);

  return (
    <section aria-labelledby="mine" className="mt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="mine" className="font-semibold">Hi {name.split(" ")[0]}</h2>
        <button type="button" onClick={forgetCustomer} className="min-h-11 text-sm font-semibold underline">
          Not you? Sign out
        </button>
      </div>
      <p className="text-sm">Signed in on this phone as {phone}. Your orders from the last 14 days:</p>
      {orders === null && <p className="mt-2 text-sm">Loading your orders…</p>}
      {failed && <p role="alert" className="mt-2 text-sm font-semibold">Couldn&apos;t load your orders. Please try again in a minute.</p>}
      {orders && !failed && orders.length === 0 && <p className="mt-2 text-sm">No orders yet. Your next one will show up here.</p>}
      {orders && orders.length > 0 && <OrderList orders={orders} />}
    </section>
  );
}

function SignIn() {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [touched, setTouched] = useState(false);
  const phoneOk = normalizeEgPhone(phone) !== null;
  const ok = name.trim().length > 0 && phoneOk;

  return (
    <>
      <form
        className="mt-4 space-y-3 rounded-xl border-[1.5px] border-brown bg-[#FFF8F4] p-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          setTouched(true);
          if (ok) saveCustomer({ name: name.slice(0, 80), phone });
        }}
      >
        <h2 className="font-semibold">Sign in with your phone</h2>
        <p className="text-sm">We&apos;ll remember you on this phone: your orders show up here and checkout is filled in for you.</p>
        <label className="block">
          <span className="text-sm font-semibold">Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} autoComplete="name" className="field mt-1" />
        </label>
        <label className="block">
          <span className="text-sm font-semibold">Mobile number</span>
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="01xxxxxxxxx"
            aria-invalid={touched && !phoneOk}
            aria-describedby="phone-help"
            className="field mt-1"
          />
          {touched && !phoneOk && (
            <span id="phone-help" className="mt-1 block text-sm font-semibold text-red-800">Enter an Egyptian mobile number, like 01xxxxxxxxx.</span>
          )}
        </label>
        <button className="btn btn-primary w-full">Sign in</button>
      </form>
      <RecentOrders />
    </>
  );
}
