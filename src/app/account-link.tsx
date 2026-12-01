"use client";

import Link from "next/link";
import { useCustomer } from "@/lib/customer";

/** Menu header button: "Hi Sara · My orders" when remembered on this phone, else sign in / track. */
export function AccountLink() {
  const me = useCustomer();
  return (
    <Link
      href="/track"
      className="mt-3 inline-flex min-h-11 items-center rounded-full border-[1.5px] border-brown bg-cream px-4 text-sm font-semibold"
    >
      {me ? `Hi ${me.name.split(" ")[0]} · My orders →` : "Sign in or track an order →"}
    </Link>
  );
}
