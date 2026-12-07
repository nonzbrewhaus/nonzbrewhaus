"use server";

import { runAdmin } from "@/lib/admin-action";
import { CATEGORIES } from "@/lib/booking";
import { InputError, bool, num, oneOf, optionalDate, text, type ActionResult } from "@/lib/form";

const PATHS = ["/admin/promos"];

/** Creates a promo code. Optional limits left empty mean "no limit". */
export async function createPromo(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return runAdmin(PATHS, async (supabase) => {
    const code = text(fd, "code", { min: 3, max: 20 }).toUpperCase();
    if (!/^[A-Z0-9]+$/.test(code)) throw new InputError("Code can only have letters and numbers, like NONZ10.");
    const kind = oneOf(fd, "kind", ["percent", "fixed"] as const);
    const amount = num(fd, "amount", { min: 1, max: kind === "percent" ? 100 : 10_000 });
    const appliesTo = oneOf(fd, "category", ["all", ...CATEGORIES.map((c) => c.key)]);
    const optionalNum = (key: string, opts: { min: number; max: number; int?: boolean }) =>
      String(fd.get(key) ?? "").trim() === "" ? null : num(fd, key, opts);

    const { error } = await supabase.from("promo_codes").insert({
      code,
      kind,
      amount,
      category: appliesTo === "all" ? null : appliesTo,
      expires_on: optionalDate(fd, "expires_on"),
      max_uses: optionalNum("max_uses", { min: 1, max: 100_000, int: true }),
      once_per_customer: bool(fd, "once_per_customer"),
      min_order: optionalNum("min_order", { min: 0, max: 100_000 }),
    });
    if (error?.code === "23505") throw new InputError(`${code} already exists.`);
    if (error) throw error;
    return `${code} created and switched on.`;
  });
}

export async function setPromoActive(code: string, active: boolean, _prev: ActionResult | null, _fd: FormData): Promise<ActionResult> {
  return runAdmin(PATHS, async (supabase) => {
    if (!/^[A-Z0-9]{3,20}$/.test(code)) throw new InputError("Invalid code.");
    const { error } = await supabase.from("promo_codes").update({ active }).eq("code", code);
    if (error) throw error;
    return active ? `${code} is on.` : `${code} is off.`;
  });
}
