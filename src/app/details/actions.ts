"use server";

import { createClient } from "@/lib/supabase/server";
import { CATEGORIES, ORDER_ERRORS } from "@/lib/booking";

export type PlaceOrderInput = {
  name: string;
  phone: string;
  notes: string;
  pickupAt: string;
  items: { itemId: string; qty: number; addonIds: string[]; note?: string }[];
  promo?: string;
};

const PROMO = /^[A-Za-z0-9 ]{0,24}$/;

/** Checkout preview of a promo code; create_order re-checks it when the order is placed. */
export async function previewPromo(code: string, phone: string, total: number, byCategory: Record<string, number>): Promise<{ ok: true; code: string; discount: number } | { ok: false; error: string }> {
  if (typeof code !== "string" || !PROMO.test(code) || !code.trim() || typeof phone !== "string" || !Number.isFinite(total)) {
    return { ok: false, error: ORDER_ERRORS.PROMO_INVALID };
  }
  const keys: string[] = CATEGORIES.map((c) => c.key);
  const sections = Object.fromEntries(
    Object.entries(byCategory ?? {}).filter(([k, v]) => keys.includes(k) && Number.isFinite(v) && v >= 0 && v <= 100_000),
  );
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("check_promo", { p_code: code, p_phone: phone.slice(0, 40), p_total: total, p_by_category: sections });
  if (error || !data) return { ok: false, error: "Couldn't check the code. Please try again." };
  if (data.error) {
    const min = data.error === "PROMO_MIN_ORDER" && data.min_order ? ` Add drinks to reach ${Number(data.min_order)} EGP.` : "";
    return { ok: false, error: (ORDER_ERRORS[data.error] ?? ORDER_ERRORS.PROMO_INVALID) + min };
  }
  return { ok: true, code: data.code, discount: Number(data.discount) };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Public endpoint: shape-checks input, then create_order (which re-validates and prices everything). */
export async function placeOrder(input: PlaceOrderInput): Promise<{ ok: true; code: string } | { ok: false; error: string; slotProblem?: boolean; promoProblem?: boolean }> {
  const items = Array.isArray(input?.items) ? input.items : [];
  const shapeOk =
    typeof input?.name === "string" &&
    typeof input?.phone === "string" &&
    typeof input?.notes === "string" &&
    typeof input?.pickupAt === "string" &&
    !Number.isNaN(Date.parse(input.pickupAt)) &&
    items.length > 0 &&
    items.length <= 20 &&
    items.every(
      (i) =>
        typeof i?.itemId === "string" && UUID.test(i.itemId) &&
        Number.isInteger(i.qty) && i.qty >= 1 && i.qty <= 10 &&
        Array.isArray(i.addonIds) && i.addonIds.length <= 5 && i.addonIds.every((a) => typeof a === "string" && UUID.test(a)) &&
        (i.note === undefined || (typeof i.note === "string" && i.note.length <= 120)),
    ) &&
    (input.promo === undefined || (typeof input.promo === "string" && PROMO.test(input.promo)));
  if (!shapeOk) return { ok: false, error: ORDER_ERRORS.INVALID_ITEMS };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_order", {
    p_name: input.name.slice(0, 200),
    p_phone: input.phone.slice(0, 40),
    p_notes: input.notes.slice(0, 1000),
    p_pickup_at: input.pickupAt,
    p_items: items.map((i) => ({ item_id: i.itemId, qty: i.qty, addon_ids: i.addonIds, note: (i.note ?? "").trim() })),
    p_promo: input.promo ?? "",
  });

  if (error) {
    const known = ORDER_ERRORS[error.message];
    if (!known) console.error("create_order failed", error);
    return {
      ok: false,
      error: known ?? "We couldn't place your order. Please try again.",
      slotProblem: error.message === "SLOT_FULL" || error.message === "SLOT_UNAVAILABLE",
      promoProblem: error.message.startsWith("PROMO_"),
    };
  }
  return { ok: true, code: String(data) };
}
