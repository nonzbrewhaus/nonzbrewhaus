"use server";

import { runAdmin } from "@/lib/admin-action";
import { requireBakesAccess } from "@/lib/auth";
import { InputError, num, oneOf, text, uuid } from "@/lib/form";

// Every change goes through the bake_* database functions, which only touch the bakes section.
const PATHS = ["/bakes", "/", "/admin/menu", "/admin/inventory"];
const run = (fn: Parameters<typeof runAdmin>[1]) => runAdmin(PATHS, fn, requireBakesAccess);

/** Add (id = null) or edit a bake. */
export async function saveBake(id: string | null, _prev: unknown, fd: FormData) {
  return run(async (supabase) => {
    const { error } = await supabase.rpc("bake_save", {
      p_id: id ? uuid(id) : null,
      p_name: text(fd, "name", { min: 1, max: 80 }),
      p_description: text(fd, "description", { max: 200 }),
      p_price: num(fd, "price", { min: 0, max: 10_000 }),
      p_sort: num(fd, "sort_order", { min: 0, max: 999, int: true }),
      // Optional: blank keeps the cost as it is.
      p_cost: String(fd.get("cost") ?? "").trim() === "" ? null : num(fd, "cost", { min: 0, max: 10_000 }),
    });
    if (error) throw error;
    return id ? "Saved ✓" : "Added ✓ Add how many pieces you have, then put it on the menu.";
  });
}

export async function setBakeStatus(id: string, status: "active" | "paused" | "archived", _prev: unknown, _fd: FormData) {
  return run(async (supabase) => {
    const { error } = await supabase.rpc("bake_set_status", { p_id: uuid(id), p_status: status });
    if (error) throw error;
    return status === "active" ? "On the menu ✓" : status === "paused" ? "Hidden from the menu ✓" : "Removed ✓";
  });
}

export async function changeBakeStock(id: string, _prev: unknown, fd: FormData) {
  return run(async (supabase) => {
    const mode = oneOf(fd, "mode", ["add", "set"] as const);
    const qty = num(fd, "qty", { min: 0, max: 1000, int: true });
    if (mode === "add" && qty === 0) throw new InputError("Enter how many pieces you baked.");
    const { error } = await supabase.rpc("bake_stock", { p_id: uuid(id), p_mode: mode, p_qty: qty });
    if (error) throw error;
    return mode === "add" ? `Added ${qty} ✓` : `Count set to ${qty} ✓`;
  });
}
