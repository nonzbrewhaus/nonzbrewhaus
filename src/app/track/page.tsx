import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { normalizeEgPhone } from "@/lib/booking";
import { createClient } from "@/lib/supabase/server";
import { MyOrders } from "./my-orders";
import { OrderList, type PhoneOrder } from "./order-list";

export default function TrackPage({ searchParams }: PageProps<"/track">) {
  return (
    <main className="mx-auto w-full max-w-md px-3.5 pb-10 pt-4">
      <div className="card px-5 py-6">
        <Link href="/" className="inline-flex min-h-11 items-center text-[15px] font-bold">← Back to menu</Link>
        <h1 className="font-serif text-[34px] font-bold italic">My orders</h1>
        <MyOrders />

        <h2 className="mt-6 border-t-[1.5px] border-brown pt-3 text-sm font-bold tracking-wider">TRACK ANOTHER ORDER</h2>
        <p className="mt-1 text-sm">
          Enter the mobile number you ordered with, or your order number (like <strong>K7Q2M8XP</strong>).
        </p>

        <form action="/track" className="mt-4 flex gap-2">
          <label htmlFor="code" className="sr-only">Mobile number or order number</label>
          <input
            id="code"
            name="code"
            required
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={20}
            placeholder="01xxxxxxxxx or order number"
            className="field flex-1 text-base"
          />
          <button className="btn btn-primary">Find</button>
        </form>

        <Suspense>
          <Lookup searchParams={searchParams} />
        </Suspense>

      </div>
    </main>
  );
}

async function Lookup({ searchParams }: { searchParams: PageProps<"/track">["searchParams"] }) {
  const { code: raw } = await searchParams;
  if (typeof raw !== "string" || !raw.trim()) return null;

  // A mobile number: list that number's orders from the last 14 days (the database re-checks the number).
  if (normalizeEgPhone(raw)) {
    const supabase = await createClient();
    const { data } = await supabase.rpc("orders_by_phone", { p_phone: raw.slice(0, 20) });
    const orders = (data ?? []) as PhoneOrder[];
    if (orders.length === 1) redirect(`/o/${orders[0].code}`);
    if (!orders.length) {
      return (
        <p role="alert" className="mt-3 rounded-xl border-[1.5px] border-brown bg-cream p-3 text-sm font-semibold">
          No orders in the last 14 days for this number. Check the number, or message us on Instagram (@nonzbrewhaus).
        </p>
      );
    }
    return (
      <div className="mt-4">
        <h2 className="text-sm font-bold tracking-wider">ORDERS FOR THIS NUMBER</h2>
        <OrderList orders={orders} />
      </div>
    );
  }

  // Forgive "#", spaces, dashes and lowercase.
  const code = raw.toUpperCase().replace(/[#\s-]/g, "");
  if (/^[A-HJ-NP-Z2-9]{8}$/.test(code)) {
    const supabase = await createClient();
    const { data } = await supabase.rpc("get_order", { p_code: code });
    if (data) redirect(`/o/${code}`);
  }
  return (
    <p role="alert" className="mt-3 rounded-xl border-[1.5px] border-brown bg-cream p-3 text-sm font-semibold">
      We couldn&apos;t find order “{raw.slice(0, 20)}”. Check the 8 letters and numbers, or message us on Instagram (@nonzbrewhaus).
    </p>
  );
}
