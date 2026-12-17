import { useEffect, useState } from "react";

import { HotUpdaterLogo } from "@/components/HotUpdaterLogo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import type { ConsoleAccess, ConsoleAuthProvider } from "../index";
import { changeOrganization } from "./features/workspaces/organization";

type ConsoleAccessPageProps = {
  readonly access: Exclude<ConsoleAccess, { status: "authorized" }>;
  readonly providers: readonly (ConsoleAuthProvider | "password")[];
};

const providerLabel: Record<ConsoleAuthProvider, string> = {
  github: "GitHub",
  google: "Google",
};

/** A path on this console, or the root for anything that could leave it. */
const consolePath = (target: string) =>
  target.startsWith("/") && !/^\/[/\\]/.test(target) ? target : "/";

/**
 * Where sign-in returns to: the page that asked for it, as a path on this
 * console, so a link to a build lands on that build. A page a route sent
 * here names its own target in `returnTo`, relative to the page, as the
 * native build download does: sign-in returns there instead, when it is on
 * this console's origin. Anything that could leave the console, such as
 * `//host` or `/\host`, returns to the page, or to the root.
 */
export const signInCallbackURL = (location: {
  readonly href: string;
  readonly pathname: string;
  readonly search: string;
}): string => {
  const page = consolePath(`${location.pathname}${location.search}`);
  const returnTo = new URLSearchParams(location.search).get("returnTo");
  if (returnTo === null) return page;
  try {
    const target = new URL(returnTo, location.href);
    return target.origin === new URL(location.href).origin
      ? consolePath(`${target.pathname}${target.search}`)
      : page;
  } catch {
    return page;
  }
};

/** Whether sign-in returns to a native build's download. */
const returnsToDownload = (callbackURL: string) =>
  /\/api\/native-builds\/[^/]+\/download$/.test(callbackURL);

export function ConsoleAccessPage({
  access,
  providers,
}: ConsoleAccessPageProps) {
  const [pendingProvider, setPendingProvider] =
    useState<ConsoleAuthProvider | null>(null);
  const [invite, setInvite] = useState<string | null>(null);
  const [accepting, setAccepting] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  // Read after the page mounts: the server renders it without a location.
  const [downloadAfterSignIn, setDownloadAfterSignIn] = useState(false);
  useEffect(() => {
    setInvite(new URLSearchParams(window.location.search).get("invitationId"));
    setDownloadAfterSignIn(
      returnsToDownload(signInCallbackURL(window.location)),
    );
  }, []);
  const [error, setError] = useState<string | null>(null);

  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [submitting, setSubmitting] = useState(false);
  const signInWithPassword = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    const fields = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: fields.get("email"),
          password: fields.get("password"),
          rememberMe: false,
        }),
      });
      if (!response.ok) {
        setError("Sign-in failed. Check your email and password.");
        return;
      }
      window.location.assign(signInCallbackURL(window.location));
    } catch {
      setError("Could not reach the console. Try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const signIn = async (provider: ConsoleAuthProvider) => {
    setPendingProvider(provider);
    setError(null);
    try {
      const response = await fetch("/api/auth/sign-in/social", {
        body: JSON.stringify({
          callbackURL: signInCallbackURL(window.location),
          provider,
        }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      const result = (await response.json()) as { readonly url?: unknown };
      if (!response.ok || typeof result.url !== "string") {
        throw new Error("The identity provider did not return a sign-in URL.");
      }
      window.location.assign(result.url);
    } catch (cause) {
      setPendingProvider(null);
      setError(cause instanceof Error ? cause.message : "Sign-in failed.");
    }
  };

  const accept = async () => {
    if (!invite) return;
    setAccepting(true);
    try {
      await changeOrganization({
        action: "accept-invitation",
        data: { invitationId: invite },
      });
      window.location.replace("/");
    } catch {
      setError(
        "Could not accept this invitation. Check the email address and whether the link has expired.",
      );
      setAccepting(false);
    }
  };

  const signOut = async () => {
    setSigningOut(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/sign-out", {
        body: "{}",
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      if (!response.ok) {
        throw new Error("Sign-out failed.");
      }
      window.location.reload();
    } catch (cause) {
      setSigningOut(false);
      setError(cause instanceof Error ? cause.message : "Sign-out failed.");
    }
  };

  return (
    <main className="bg-background text-foreground flex min-h-screen items-center justify-center p-6">
      <section className="border-border bg-card w-full max-w-sm rounded-xl border p-6 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <HotUpdaterLogo className="h-10 w-7" />
          <div>
            <h1 className="text-lg font-semibold">Hot Updater Console</h1>
            <p className="text-muted-foreground text-sm">
              {invite
                ? "Use the email address that received this project invitation."
                : downloadAfterSignIn
                  ? "Sign in to download the build. It starts once you're in."
                  : "Sign in to manage OTA bundles."}
            </p>
          </div>
        </div>

        {access.status === "forbidden" ? (
          <div className="space-y-3">
            {invite && access.principal.requiresProjectAccess ? (
              <>
                <p className="break-all text-sm">
                  Signed in as {access.principal.email}
                </p>
                <Button
                  className="w-full"
                  disabled={accepting || signingOut}
                  onClick={() => void accept()}
                >
                  {accepting ? "Accepting…" : "Accept invitation"}
                </Button>
              </>
            ) : (
              <>
                <p className="text-sm font-medium">Access denied</p>
                <p className="text-muted-foreground text-sm">
                  {access.principal.requiresProjectAccess
                    ? `${access.principal.email} needs an invitation to this project.`
                    : `${access.principal.email} is not in the console allowlist.`}
                </p>
              </>
            )}
            <Button
              className="w-full"
              disabled={signingOut}
              onClick={() => void signOut()}
              size="lg"
              variant="outline"
            >
              {signingOut ? "Signing out…" : "Sign out"}
            </Button>
          </div>
        ) : providers.includes("password") ? (
          <form
            method="post"
            action="/api/auth/sign-in/email"
            className="grid gap-3 text-sm"
            onSubmit={signInWithPassword}
          >
            <label htmlFor="login-email" className="grid gap-1">
              Email
              <Input
                disabled={!ready}
                id="login-email"
                name="email"
                type="email"
                autoComplete="username"
                required
              />
            </label>
            <label htmlFor="login-password" className="grid gap-1">
              Password
              <Input
                disabled={!ready}
                id="login-password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
            </label>
            <Button disabled={!ready || submitting} size="lg" type="submit">
              {submitting ? "Signing in…" : "Sign in"}
            </Button>
          </form>
        ) : providers.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No OAuth provider is configured for this console.
          </p>
        ) : (
          <div className="grid gap-2">
            {providers
              .filter((provider) => provider !== "password")
              .map((provider) => (
                <Button
                  className="w-full"
                  disabled={pendingProvider !== null}
                  key={provider}
                  onClick={() => void signIn(provider)}
                  size="lg"
                  variant="outline"
                >
                  {pendingProvider === provider
                    ? "Redirecting…"
                    : `Continue with ${providerLabel[provider]}`}
                </Button>
              ))}
          </div>
        )}

        {error ? (
          <p className="text-destructive mt-3 text-sm" role="alert">
            {error}
          </p>
        ) : null}
      </section>
    </main>
  );
}
