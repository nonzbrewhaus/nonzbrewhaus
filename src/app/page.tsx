import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { AccountLink } from "./account-link";
import { MenuClient, type MenuItem } from "./menu-client";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-md px-3.5 pb-32 pt-4">
      <div className="card px-5 pb-[18px] pt-[22px]">
        <header className="text-center">
          <p className="font-serif text-[34px] font-bold italic leading-none tracking-wide">Nonzz&apos;s</p>
          <p className="mt-1 text-[11px] tracking-[0.3em]">BREW HAUS</p>
          <h1 className="mt-2.5 font-serif text-5xl font-bold italic leading-tight">Menu</h1>
          <p className="font-script text-2xl">Pick up, sip, repeat.</p>
          <AccountLink />
        </header>

        <Suspense fallback={<p className="mt-6 text-center">Brewing the menu…</p>}>
          <Menu />
        </Suspense>

        <p className="mt-5 flex justify-between border-t-[1.5px] border-brown pt-2.5 text-[11px] font-semibold tracking-widest">
          <span>PICKUP ONLY · DAILY 8–3 &amp; 7–10</span>
          <span>EGP</span>
        </p>
      </div>
    </main>
  );
}

async function Menu() {
  const supabase = await createClient();
  const [itemsRes, addonsRes, soldOutRes, leftRes] = await Promise.all([
    supabase
      .from("menu_items")
      .select("id, category, name, description, price, is_signature, is_new, status, paused_display")
      .in("status", ["active", "paused"])
      .order("sort_order"),
    supabase.from("addons").select("id, name, price, is_milk").eq("status", "active").order("sort_order"),
    supabase.rpc("sold_out_products"),
    supabase.rpc("bakes_left"),
  ]);
  // If the sold-out check fails, show the menu anyway: create_order re-checks before accepting an order.
  // Bakes: pieces left, so the basket can't take more than there are. If it fails, create_order still checks.
  const piecesLeft = new Map(((leftRes.data ?? []) as { item_id: string; pieces_left: number }[]).map((r) => [r.item_id, r.pieces_left]));
  const soldOut = new Set(((soldOutRes.data ?? []) as { product_id: string }[]).map((r) => r.product_id));

  if (itemsRes.error || addonsRes.error) {
    return <p role="alert" className="mt-6 text-center">The menu is unavailable right now. Please try again in a minute.</p>;
  }

  const items: MenuItem[] = itemsRes.data
    .filter((i) => i.status === "active" || i.paused_display === "greyed")
    .map((i) => ({
      id: i.id,
      category: i.category,
      name: i.name,
      description: i.description,
      price: Number(i.price),
      is_signature: i.is_signature,
      is_new: i.is_new,
      available: i.status === "active" && !soldOut.has(i.id),
      soldOut: i.status === "active" && soldOut.has(i.id),
      left: piecesLeft.get(i.id),
    }));
  const addons = addonsRes.data
    .filter((a) => !soldOut.has(a.id))
    .map((a) => ({ id: a.id, name: a.name, price: Number(a.price), milk: a.is_milk }));

  return <MenuClient items={items} addons={addons} />;
}
