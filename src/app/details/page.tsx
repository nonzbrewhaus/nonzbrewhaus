import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { DetailsClient } from "./details-client";

export default function DetailsPage() {
  return (
    <main className="mx-auto w-full max-w-md px-3.5 pb-32 pt-4">
      <Suspense fallback={<p className="mt-6 text-center">Loading…</p>}>
        <Details />
      </Suspense>
    </main>
  );
}

async function Details() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("bake_deal_pct"); // if it fails, no deal is shown; create_order still applies it
  return <DetailsClient dealPct={Number(data ?? 0)} />;
}
