import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { AppleReleaseStatus } from "@/components/features/overview/AppleReleaseStatus";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AppleRelease } from "@/lib/apple-release";

import { operation } from "./operation";
import { ProjectPush } from "./ProjectPush";

type App = { id: string; role: string; name: string };
type Entry = { name: string; environment: string; kind: string };
type Summary = {
  builds: {
    platform: string;
    version: string;
    source: string;
    created: number;
    cache: string | null;
    channel: string;
  }[];
  activity: { action: string; state: string; created: number }[];
  apple: AppleRelease | null;
  values: Entry[];
  events: { type: string; state: string; received: number }[];
};

export function CliPairing() {
  const [pair, setPair] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const challenge = new URLSearchParams(location.search).get("pair");
    if (challenge && /^[a-f0-9]{64}$/.test(challenge)) setPair(challenge);
  }, []);
  const act = async () => {
    setBusy(true);
    try {
      await operation({ action: pair ? "pair" : "logout", challenge: pair });
      toast.success(
        pair
          ? "Terminal connected for up to eight hours."
          : "CLI access revoked.",
      );
      if (pair) {
        const url = new URL(location.href);
        url.searchParams.delete("pair");
        history.replaceState(history.state, "", url);
        setPair("");
        setCode("");
      }
    } catch {
      toast.error("Could not change CLI access.");
    } finally {
      setBusy(false);
    }
  };
  if (!pair)
    return (
      <div className="flex items-center justify-end gap-3 text-xs text-muted-foreground">
        <code>hu login</code>
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => {
            if (window.confirm("Disconnect all terminals for your account?"))
              void act();
          }}
        >
          Disconnect CLI
        </Button>
      </div>
    );
  return (
    <section className="grid gap-3 rounded-xl border p-4">
      <h2 className="font-semibold">Connect your terminal</h2>
      <p>
        Only continue if you just ran hu login yourself. The terminal will have
        access to your projects for eight hours. This replaces any previous
        connection.
      </p>
      <label htmlFor="cli-code">
        Enter the eight characters from your terminal
        <Input
          id="cli-code"
          className="mt-2 max-w-48"
          autoComplete="off"
          maxLength={8}
          value={code}
          onChange={(event) => setCode(event.target.value)}
        />
      </label>
      <div>
        <Button
          disabled={busy || code !== pair.slice(0, 8)}
          onClick={() => void act()}
        >
          Connect CLI
        </Button>
      </div>
    </section>
  );
}
function Settings({
  app,
  values,
  reload,
}: {
  app: App;
  values: Entry[];
  reload: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState("public");
  const admin = app.role === "admin";
  async function save(fields: Record<string, string>, form?: HTMLFormElement) {
    if (busy) return;
    if (
      (!form ||
        values.some(
          (v) => v.name === fields.name && v.environment === fields.environment,
        )) &&
      !window.confirm(
        (form ? "Replace " : "Delete ") +
          fields.name +
          " in " +
          fields.environment +
          "?",
      )
    )
      return;
    setBusy(true);
    try {
      await operation({
        ...fields,
        action: form ? "set" : "remove",
        appId: app.id,
      });
      form?.reset();
      setKind("public");
      reload();
      toast.success("Configuration updated.");
    } catch {
      toast.error(
        "Could not save. Check the name, value and your permissions.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-4">
      <p className="text-muted-foreground">
        Public variables can ship in the app. Secrets and credentials are
        encrypted and hidden after saving. Signing stays on your build machine.
      </p>
      {values.length === 0 && <p>No configuration visible.</p>}
      {values.map((v) => (
        <div
          key={v.environment + ":" + v.name}
          className="flex flex-wrap items-center gap-3 border-b pb-2"
        >
          <code className="break-all">{v.name}</code>
          <span>
            {v.environment} · {v.kind}
          </span>
          {admin && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              className="ml-auto"
              onClick={() => void save({ ...v })}
            >
              Remove
            </Button>
          )}
        </div>
      ))}
      {admin && (
        <form
          className="grid gap-3 sm:grid-cols-2"
          autoComplete="off"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = new FormData(form);
            void save(
              {
                environment: String(data.get("environment")),
                name: String(data.get("name")),
                value: String(data.get("value")),
                kind,
              },
              form,
            );
          }}
        >
          <label>
            Environment
            <select
              className="mt-1 block w-full rounded-md border bg-background p-2"
              name="environment"
            >
              {["development", "preview", "production"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Visibility
            <select
              className="mt-1 block w-full rounded-md border bg-background p-2"
              value={kind}
              onChange={(event) => setKind(event.target.value)}
            >
              {["public", "secret", "credential"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label htmlFor="variable-name">
            Name
            <Input
              id="variable-name"
              key={kind}
              name="name"
              required
              maxLength={80}
              pattern={
                kind === "public"
                  ? "EXPO_PUBLIC_[A-Z0-9_]+"
                  : "(?!EXPO_PUBLIC_)[A-Z][A-Z0-9_]*"
              }
              placeholder={
                kind === "public" ? "EXPO_PUBLIC_API_URL" : "API_KEY"
              }
            />
          </label>
          <label htmlFor="variable-value">
            Value
            <Input
              id="variable-value"
              required
              name="value"
              key={kind}
              autoComplete="new-password"
              type={kind === "public" ? "text" : "password"}
            />
          </label>
          <div>
            <Button disabled={busy}>Save variable</Button>
          </div>
        </form>
      )}
    </div>
  );
}
const date = (n: number) => new Date(n).toLocaleString();
export function ProjectOperations({ app }: { app: App }) {
  const [view, setView] = useState(() =>
    typeof window !== "undefined" &&
    new URLSearchParams(location.search).get("tab") === "push"
      ? "Push notifications"
      : "Builds",
  );
  const query = useQuery({
    queryKey: ["app-details", app.id, app.role],
    queryFn: () => operation<Summary>({ action: "details", appId: app.id }),
    retry: false,
    refetchInterval: 60000,
    gcTime: 0,
  });
  if (query.isError)
    return (
      <p role="alert">
        Project details unavailable.{" "}
        <button
          type="button"
          className="underline"
          onClick={() => void query.refetch()}
        >
          Try again
        </button>
      </p>
    );
  const info = query.data;
  if (!info) return <p role="status">Loading project…</p>;
  return (
    <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
      <nav
        aria-label="Project tools"
        className="flex gap-1 overflow-x-auto border-b p-2"
      >
        {[
          "Builds",
          "Activity",
          "Push notifications",
          ...(app.role === "viewer" ? [] : ["Configuration"]),
        ].map((tab) => (
          <Button
            type="button"
            key={tab}
            variant={view === tab ? "secondary" : "ghost"}
            size="sm"
            aria-pressed={tab === view}
            onClick={() => {
              setView(tab);
              const url = new URL(location.href);
              if (tab === "Push notifications")
                url.searchParams.set("tab", "push");
              else url.searchParams.delete("tab");
              history.replaceState(history.state, "", url);
            }}
          >
            {tab}
          </Button>
        ))}
      </nav>
      <div className="grid min-w-0 gap-4 p-4">
        {view === "Builds" && (
          <>
            {info.apple && <AppleReleaseStatus release={info.apple} />}
            {info.builds.length === 0 ? (
              <p className="text-muted-foreground">
                No builds recorded for this project.
              </p>
            ) : (
              <div className="overflow-auto">
                <table className="w-full whitespace-nowrap text-left text-sm">
                  <thead>
                    <tr>
                      {[
                        "Version",
                        "Platform",
                        "Channel",
                        "Source",
                        "Cache",
                        "Created",
                      ].map((v) => (
                        <th
                          key={v}
                          className="pb-2 pr-5 font-medium text-muted-foreground"
                        >
                          {v}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {info.builds.map((b, i) => (
                      <tr className="border-t" key={b.created + "-" + i}>
                        {[
                          b.version,
                          b.platform,
                          b.channel,
                          b.source,
                          b.cache ?? "Not reported",
                          date(b.created),
                        ].map((v, j) => (
                          <td key={j} className="py-3 pr-5">
                            {v}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
        {view === "Activity" && (
          <>
            <p className="text-muted-foreground">
              CLI results describe local commands. Store processing is tracked
              separately.
            </p>
            {!info.activity.length && !info.events.length && (
              <p>No activity recorded.</p>
            )}
            {[
              ...info.activity,
              ...info.events.map((e) => ({
                action: e.type,
                state: e.state,
                created: e.received,
              })),
            ]
              .sort((a, b) => b.created - a.created)
              .map((e, i) => (
                <div key={i} className="flex flex-wrap gap-3 border-b pb-2">
                  <span className="font-medium">{e.action}</span>
                  <span>{e.state}</span>
                  <time className="ml-auto text-muted-foreground">
                    {date(e.created)}
                  </time>
                </div>
              ))}
          </>
        )}
        {view === "Configuration" && (
          <Settings
            app={app}
            values={info.values}
            reload={() => void query.refetch()}
          />
        )}
        {view === "Push notifications" && <ProjectPush app={app} />}
      </div>
    </div>
  );
}
