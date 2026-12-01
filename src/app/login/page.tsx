import { Suspense } from "react";
import { ActionForm } from "@/components/action-form";
import { sendMagicLink, signInWithPassword } from "./actions";

const ERRORS: Record<string, string> = {
  not_allowed: "That account isn't allowed into the admin area.",
  link_invalid: "That sign-in link is invalid or expired. Request a new one.",
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 items-center p-4">
      <div className="card w-full p-6">
        <p className="text-center text-xs tracking-[0.3em]">NONZZ&apos;S BREW HAUS</p>
        <h1 className="mt-2 text-center font-serif text-4xl font-bold italic">Owner sign in</h1>
        <Suspense>
          <ErrorNote searchParams={searchParams} />
        </Suspense>
        <ActionForm action={signInWithPassword} submitLabel="Sign in" className="mt-6 space-y-4">
          <label className="block">
            <span className="text-sm font-semibold">Email</span>
            <input name="email" type="email" required autoComplete="username" className="field mt-1" />
          </label>
          <label className="block">
            <span className="text-sm font-semibold">Password</span>
            <input name="password" type="password" required autoComplete="current-password" className="field mt-1" />
          </label>
        </ActionForm>
        <details className="mt-6 border-t-[1.5px] border-brown pt-4">
          <summary className="cursor-pointer text-sm font-semibold">Forgot password or haven&apos;t set one? Email me a link</summary>
          <ActionForm action={sendMagicLink} submitLabel="Email me a sign-in link" variant="secondary" className="mt-3 space-y-4">
            <label className="block">
              <span className="text-sm font-semibold">Email</span>
              <input name="email" type="email" required autoComplete="email" className="field mt-1" />
            </label>
          </ActionForm>
        </details>
      </div>
    </main>
  );
}

async function ErrorNote({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const { error } = await searchParams;
  const msg = typeof error === "string" ? ERRORS[error] : undefined;
  return msg ? <p role="alert" className="mt-4 rounded-lg bg-cream p-3 text-sm">{msg}</p> : null;
}
