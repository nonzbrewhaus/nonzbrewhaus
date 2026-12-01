import { useSyncExternalStore } from "react";
import { normalizeEgPhone } from "./booking";

// "Remember me": the customer's name + phone, kept on this device only (localStorage).
// shortcut: no verification (owner's choice), anyone typing a number sees its recent orders; add WhatsApp/SMS codes before points can be spent without the owner approving.
export type Customer = { name: string; phone: string };

const KEY = "nz-customer-v1"; // same key checkout always used, so past customers are already signed in
const listeners = new Set<() => void>();
let cache: { raw: string | null | undefined; value: Customer | null } = { raw: undefined, value: null };

export function readCustomer(): Customer | null {
  if (typeof window === "undefined") return null;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {}
  if (raw === cache.raw) return cache.value; // stable reference for useSyncExternalStore
  let value: Customer | null = null;
  try {
    const s = JSON.parse(raw ?? "null");
    if (typeof s?.name === "string" && s.name.trim() && typeof s?.phone === "string" && normalizeEgPhone(s.phone)) {
      value = { name: s.name.trim(), phone: s.phone };
    }
  } catch {}
  cache = { raw, value };
  return value;
}

function write(raw: string | null) {
  try {
    if (raw === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, raw);
  } catch {
    // private mode / blocked storage: just not remembered
  }
  listeners.forEach((l) => l());
}

export const saveCustomer = (c: Customer) => write(JSON.stringify({ name: c.name.trim(), phone: c.phone.trim() }));
export const forgetCustomer = () => write(null);

export function useCustomer(): Customer | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    readCustomer,
    () => null,
  );
}
