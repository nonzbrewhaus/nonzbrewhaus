import Link from "next/link";
import { cairoDateTime } from "@/lib/cairo";

/** A row from orders_by_phone(). */
export type PhoneOrder = { code: string; pickup_at: string; status: string; drinks: number; total: number };

const STATUS: Record<string, string> = {
  pending_payment: "Waiting for payment",
  payment_submitted: "Under review",
  confirmed: "Confirmed",
  ready: "Ready for pickup",
  picked_up: "Picked up",
  expired: "Expired",
  cancelled: "Cancelled",
};

export function OrderList({ orders }: { orders: PhoneOrder[] }) {
  return (
    <ul className="mt-2 space-y-2">
      {orders.map((o) => (
        <li key={o.code}>
          <Link href={`/o/${o.code}`} className="flex min-h-11 items-center justify-between gap-3 rounded-xl border-[1.5px] border-brown bg-[#FFF8F4] px-3.5 py-2">
            <span>
              <span className="block font-bold tracking-wider">#{o.code}</span>
              <span className="block text-sm">{cairoDateTime(o.pickup_at)} · {o.drinks} {o.drinks === 1 ? "drink" : "drinks"}</span>
            </span>
            <span className="text-right text-sm font-semibold">{STATUS[o.status] ?? o.status}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
