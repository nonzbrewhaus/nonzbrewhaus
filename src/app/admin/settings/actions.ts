"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin, requireBakesAccess } from "@/lib/auth";
import { InputError, num, text, time, type ActionResult } from "@/lib/form";

/** Asks the low-stock-email Edge Function to send a test email now (it re-checks that the caller is the owner). */
export async function sendTestEmail(_prev: ActionResult | null, _fd: FormData): Promise<ActionResult> {
  const { supabase } = await requireAdmin();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, message: "Please sign in again." };
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/low-stock-email`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ mode: "test" }),
      cache: "no-store",
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const hint = String(body?.error ?? "").includes("RESEND_API_KEY") ? " Add your Resend API key in Supabase first." : "";
      return { ok: false, message: `${body?.error ?? `Failed (${res.status}).`}${hint}` };
    }
    return { ok: true, message: `Sent! Check your inbox (and spam) for "[Test] Nonzz's stock".` };
  } catch (e) {
    console.error(e);
    return { ok: false, message: "Couldn't reach the email service. Please try again." };
  }
}

/** Sets the owner's password so they can sign in without an email link. */
export async function setPassword(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const { supabase } = await requireBakesAccess(); // owner or bake partner: it only changes their own password
  const password = String(fd.get("password") ?? "");
  // Length is the main defence against guessing; Supabase bcrypt only uses the first 72 bytes.
  if (password.length < 12 || password.length > 72) return { ok: false, message: "Use 12 to 72 characters." };
  if (password !== String(fd.get("confirm") ?? "")) return { ok: false, message: "The two passwords don't match." };

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === "reauthentication_needed") return { ok: false, message: "For safety, sign out, sign in again with an email link, then set the password." };
    if (error.code === "same_password") return { ok: false, message: "That's already your password." };
    if (error.code === "weak_password") return { ok: false, message: "That password is too easy to guess. Try a longer one." };
    console.error(error);
    return { ok: false, message: "Couldn't save the password. Please try again." };
  }
  return { ok: true, message: "Password saved ✓ Next time, sign in with your email and this password." };
}

export async function saveSettings(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const { supabase } = await requireAdmin();

    const whatsapp = text(fd, "whatsapp_number", { max: 20 }).replace(/[\s-]/g, "");
    if (whatsapp && !/^\+20\d{10}$/.test(whatsapp)) throw new InputError("WhatsApp number must look like +201xxxxxxxxx.");

    // Customers tap this link to pay, so only accept a real https URL.
    const instapayLink = text(fd, "instapay_link", { max: 300 });
    if (instapayLink) {
      let u: URL;
      try {
        u = new URL(instapayLink);
      } catch {
        throw new InputError("InstaPay link must be a full link starting with https://");
      }
      if (u.protocol !== "https:") throw new InputError("InstaPay link must start with https://");
    }

    const instagram = text(fd, "instagram_username", { max: 31 }).replace(/^@/, "");
    if (!/^[A-Za-z0-9._]{0,30}$/.test(instagram)) throw new InputError("Instagram username can only have letters, numbers, dots and underscores.");

    // Matches the DB checks: the cut-off is the evening before, early pickups end by noon.
    const nightCutoff = time(fd, "night_cutoff_at");
    if (nightCutoff < "12:00") throw new InputError("Night cut-off must be in the afternoon or evening (12:00 or later).");
    const earlyFrom = time(fd, "early_pickups_from");
    if (earlyFrom > "12:00") throw new InputError("Earliest pickup after the cut-off must be in the morning (12:00 or earlier).");

    const { error } = await supabase
      .from("settings")
      .update({
        night_cutoff_at: nightCutoff,
        early_pickups_from: earlyFrom,
        instagram_username: instagram,
        instapay_handle: text(fd, "instapay_handle", { max: 80 }),
        instapay_link: instapayLink,
        whatsapp_number: whatsapp,
        hold_minutes: num(fd, "hold_minutes", { min: 5, max: 240, int: true }),
        booking_days_ahead: num(fd, "booking_days_ahead", { min: 0, max: 14, int: true }),
        overhead_pct: num(fd, "overhead_pct", { min: 0, max: 100 }),
        margin_target_pct: num(fd, "margin_target_pct", { min: 0, max: 100 }),
        bake_deal_pct: num(fd, "bake_deal_pct", { min: 0, max: 50, int: true }),
        low_stock_email_time: time(fd, "low_stock_email_time"),
        week_starts_on: num(fd, "week_starts_on", { min: 0, max: 6, int: true }),
      })
      .eq("id", 1);
    if (error) throw error;

    revalidatePath("/admin/settings");
    return { ok: true, message: "Settings saved." };
  } catch (e) {
    if (e instanceof InputError) return { ok: false, message: e.message };
    if (e && typeof e === "object" && "digest" in e) throw e; // redirect()
    console.error(e);
    return { ok: false, message: "Something went wrong. Please try again." };
  }
}
