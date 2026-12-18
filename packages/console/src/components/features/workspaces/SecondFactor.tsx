import { Check, Copy, KeyRound, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { HotUpdaterLogo } from "@/components/HotUpdaterLogo";
import { QrCode } from "@/components/QrCode";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

import { CopyField, Panel } from "./WorkspaceUI";

type Action =
  | "begin"
  | "activate"
  | "challenge"
  | "regenerate"
  | "disable"
  | "status";
type Status = { enabled: boolean; recovered: boolean };
type Setup = { uri: string; codes: string[] };

async function send<T>(action: Action, code?: string): Promise<T> {
  const response = await fetch("/api/auth/second-factor", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, code }),
  });
  if (!response.ok) {
    if (response.status === 429)
      throw new Error("Too many attempts. Wait a minute before trying again.");
    if (response.status === 401)
      throw new Error(
        "Sign out, then sign back in to continue. Start setup within 15 minutes of signing in.",
      );
    if (response.status === 409)
      throw new Error(
        "Your setup expired or changed. Reload this page and try again.",
      );
    if (response.status === 400)
      throw new Error("Invalid or already used code. Try a new code.");
    throw new Error(
      "Could not verify this request. Reload the page and try again.",
    );
  }
  return response.json();
}
function message(error: unknown) {
  return error instanceof Error && !(error instanceof TypeError)
    ? error.message
    : "Check your connection and try again.";
}

function VerifyForm({
  action,
  busy,
  onConfirm,
  onCancel,
  recovered = false,
}: {
  action: "activate" | "challenge" | "disable" | "regenerate";
  busy: boolean;
  onConfirm: (code: string) => void;
  onCancel?: () => void;
  recovered?: boolean;
}) {
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState("");
  const maySkip = action === "disable" && recovered;
  const submitLabel = {
    challenge: "Verify and continue",
    activate: "Enable two-factor authentication",
    disable: "Disable two-factor authentication",
    regenerate: "Replace recovery codes",
  }[action];
  return (
    <form
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) onConfirm(code.trim());
      }}
    >
      {!maySkip && (
        <Field>
          <FieldLabel htmlFor="second-factor-code">
            {recovery ? "Recovery code" : "Authenticator code"}
          </FieldLabel>
          <Input
            key={String(recovery)}
            id="second-factor-code"
            required
            value={code}
            className={
              recovery
                ? "h-11 max-w-sm font-mono text-sm"
                : "h-11 max-w-sm text-base tracking-[0.3em] tabular-nums"
            }
            autoComplete={recovery ? "off" : "one-time-code"}
            inputMode={recovery ? "text" : "numeric"}
            maxLength={recovery ? 32 : 6}
            pattern={
              recovery
                ? "[a-zA-Z0-9 ]{24,32}|[a-zA-Z0-9]{4}(-[a-zA-Z0-9]{4}){5}"
                : "[0-9]{6}"
            }
            placeholder={recovery ? "One unused recovery code" : "000000"}
            disabled={busy}
            onChange={(event) => setCode(event.target.value)}
          />
        </Field>
      )}
      {action !== "activate" && !maySkip && (
        <Button
          type="button"
          className="min-h-9 w-fit px-0 text-sm"
          variant="link"
          disabled={busy}
          onClick={() => {
            setRecovery(!recovery);
            setCode("");
          }}
        >
          {recovery ? "Use an authenticator code" : "Use a recovery code"}
        </Button>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          className="min-h-10 max-sm:h-auto max-sm:whitespace-normal"
          variant={action === "disable" ? "destructive" : "default"}
          disabled={busy}
        >
          {busy ? "Verifying…" : submitLabel}
        </Button>
        {onCancel && (
          <Button
            type="button"
            className="min-h-10"
            variant="outline"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

function RecoveryCodes({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(codes.join("\n"));
      setCopied(true);
    } catch {
      toast.error("Copy the codes manually. Clipboard access is unavailable.");
    }
  }
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Recovery codes</h3>
        <Button
          type="button"
          variant="outline"
          className="min-h-9"
          onClick={() => void copy()}
        >
          {copied ? <Check /> : <Copy />}
          {copied ? "Copied" : "Copy codes"}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Save these codes in a safe place before continuing. Each works once if
        you lose your phone. You will not see them again.
      </p>
      <ul className="grid min-w-0 gap-2 rounded-lg border bg-muted/50 p-3 font-mono text-xs leading-5 sm:grid-cols-2">
        {codes.map((code, i) => (
          <li className="select-all break-all" key={i}>
            {code}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SecondFactorSettings({
  onChanged,
}: { onChanged?: () => void } = {}) {
  const [status, setStatus] = useState<Status>();
  const [setup, setSetup] = useState<Setup>();
  const [codes, setCodes] = useState<string[]>();
  const [action, setAction] = useState<"disable" | "regenerate" | "activate">();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void send<Status>("status").then(
      (value) => {
        if (active) setStatus(value);
      },
      (err) => {
        if (active) setError(message(err));
      },
    );
    return () => {
      active = false;
    };
  }, []);
  function reset() {
    setError("");
    setSetup(undefined);
    setCodes(undefined);
    setAction(undefined);
  }
  async function start() {
    reset();
    setBusy(true);
    try {
      setSetup(await send<Setup>("begin"));
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  async function confirm(code: string) {
    if (!action) return;
    setBusy(true);
    setError("");
    try {
      const result = await send<Status & { codes?: string[] }>(action, code);
      reset();
      setStatus({ enabled: result.enabled, recovered: result.recovered });
      setCodes(result.codes);
      if (action !== "regenerate") {
        toast.success(
          result.enabled
            ? "Two-factor authentication enabled."
            : "Two-factor authentication disabled.",
        );
        onChanged?.();
      }
    } catch (err) {
      if (action === "disable" && status?.recovered && !code) {
        setStatus({ enabled: true, recovered: false });
      }
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel
      title="Two-factor authentication"
      icon={ShieldCheck}
      description="Require an authenticator code after signing in."
      action={
        status ? (
          <Badge variant={status.enabled ? "success" : "muted"}>
            {status.enabled ? "Enabled" : "Off"}
          </Badge>
        ) : null
      }
    >
      {!status && !error && <Skeleton className="h-10 w-48" />}
      {status && !action && !codes && !setup && (
        <>
          {status.recovered && (
            <p className="text-sm text-muted-foreground">
              You used a recovery code. If you lost your authenticator, you can
              turn off two-factor authentication within five minutes of signing
              in. Then set up a new device.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {status.enabled ? (
              <>
                <Button
                  type="button"
                  className="min-h-10"
                  variant="outline"
                  onClick={() => {
                    reset();
                    setAction("regenerate");
                  }}
                >
                  <KeyRound />
                  Replace recovery codes
                </Button>
                <Button
                  type="button"
                  className="min-h-10"
                  variant="outline"
                  onClick={() => {
                    reset();
                    setAction("disable");
                  }}
                >
                  Disable
                </Button>
              </>
            ) : (
              <Button
                type="button"
                className="min-h-10"
                disabled={busy}
                onClick={() => void start()}
              >
                {busy ? "Preparing…" : "Set up authenticator"}
              </Button>
            )}
          </div>
        </>
      )}
      {setup && !action && (
        <>
          <div className="grid gap-4 sm:grid-cols-[10rem_minmax(0,1fr)] sm:items-center">
            <QrCode
              label="Authenticator setup QR code"
              className="size-40 border"
              value={setup.uri}
            />
            <div className="grid min-w-0 gap-3">
              <h3 className="font-semibold">Connect your authenticator</h3>
              <p className="text-sm text-muted-foreground">
                Scan the QR code in your authenticator app or enter the setup
                key manually. Finish within 10 minutes.
              </p>
              <CopyField
                label="Setup key"
                value={new URL(setup.uri).searchParams.get("secret") ?? ""}
              />
            </div>
          </div>
          <RecoveryCodes codes={setup.codes} />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="min-h-10"
              onClick={() => setAction("activate")}
            >
              I saved the codes
            </Button>
            <Button
              type="button"
              className="min-h-10"
              variant="outline"
              onClick={reset}
            >
              Cancel
            </Button>
          </div>
        </>
      )}
      {codes && (
        <>
          <RecoveryCodes codes={codes} />
          <Button type="button" className="min-h-10 w-fit" onClick={reset}>
            I saved the codes
          </Button>
        </>
      )}
      {action && (
        <>
          <p className="text-sm text-muted-foreground">
            {action === "regenerate"
              ? "This replaces every previous recovery code."
              : action === "activate"
                ? "Enter the six-digit code from your authenticator. Enabling this signs out your other sessions and disconnects the CLI and MCP."
                : "Turning this off invalidates recovery codes, signs out your other sessions and disconnects the CLI and MCP."}
          </p>
          <VerifyForm
            key={action}
            action={action}
            busy={busy}
            recovered={status?.recovered}
            onConfirm={(code) => void confirm(code)}
            onCancel={reset}
          />
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </Panel>
  );
}

export function SecondFactorChallenge() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function verify(code?: string) {
    setBusy(true);
    setError("");
    try {
      if (code === undefined) {
        const response = await fetch("/api/auth/sign-out", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{}",
        });
        if (!response.ok) throw new Error("Could not sign out. Try again.");
      } else await send("challenge", code);
      window.location.reload();
    } catch (err) {
      setBusy(false);
      setError(message(err));
    }
  }
  return (
    <main className="grid min-h-svh place-items-center bg-muted/30 p-4">
      <div className="grid w-full max-w-sm min-w-0 gap-5">
        <h1 className="flex items-center justify-center gap-2 font-semibold">
          <HotUpdaterLogo className="size-8" />
          Hot Updater
        </h1>
        <Panel
          title="Verify your sign-in"
          icon={ShieldCheck}
          description="Open your authenticator app to get the six-digit code."
        >
          <VerifyForm
            action="challenge"
            busy={busy}
            onConfirm={(code) => void verify(code)}
          />
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            className="min-h-10"
            disabled={busy}
            onClick={() => void verify()}
          >
            Sign out
          </Button>
        </Panel>
      </div>
    </main>
  );
}
