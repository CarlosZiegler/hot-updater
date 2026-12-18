import { useQuery } from "@tanstack/react-query";
import { Activity, Settings2, Terminal, ListFilter } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { AppleReleaseStatus } from "@/components/features/overview/AppleReleaseStatus";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectItem,
} from "@/components/ui/select";
import type { AppleRelease } from "@/lib/apple-release";

import { operation } from "./operation";
import { ProjectBuilds, type Build } from "./ProjectBuilds";
import { ProjectPush } from "./ProjectPush";
import {
  ConfirmAction,
  type Confirmation,
  CopyField,
  Panel,
  WorkspaceError,
  WorkspaceSkeleton,
} from "./WorkspaceUI";

type App = { id: string; role: string; name: string };
type Entry = { name: string; environment: string; kind: string };
type Summary = {
  builds: Build[];
  activity: {
    action: string;
    state: string;
    created: number;
    durationSeconds?: number | null;
    cacheHits?: number | null;
    cacheTasks?: number | null;
  }[];
  apple: AppleRelease | null;
  values: Entry[];
  events: { type: string; state: string; received: number }[];
};

export function CliPairing() {
  const [pair, setPair] = useState("");
  const [code, setCode] = useState("");
  const [request, confirm] = useState<Confirmation>();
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
      <Panel
        title="Terminal access"
        icon={Terminal}
        description="Run this command to connect your terminal for up to eight hours."
      >
        <CopyField label="Login command" value="hu login" />
        <ConfirmAction request={request} close={() => confirm(undefined)} />
        <div>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => {
              confirm({
                title: "Disconnect CLI",
                description: "Disconnect all terminals for your account?",
                destructive: true,
                action: () => void act(),
              });
            }}
          >
            Disconnect CLI
          </Button>
        </div>
      </Panel>
    );
  return (
    <Panel title="Connect your terminal" icon={Terminal}>
      <p>
        Only continue if you just ran hu login yourself. The terminal will have
        access to your projects for eight hours. This replaces any previous
        connection.
      </p>
      <Field>
        <FieldLabel htmlFor="cli-code">
          Enter the eight characters from your terminal
        </FieldLabel>
        <Input
          id="cli-code"
          className="mt-2 max-w-48"
          autoComplete="off"
          maxLength={8}
          value={code}
          onChange={(event) => setCode(event.target.value)}
        />
      </Field>
      <div>
        <Button
          disabled={busy || code !== pair.slice(0, 8)}
          onClick={() => void act()}
        >
          Connect CLI
        </Button>
      </div>
    </Panel>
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
  const [request, confirm] = useState<Confirmation>();
  const [busy, setBusy] = useState(false);
  const [environment, setEnvironment] = useState("development");
  const [kind, setKind] = useState("secret");
  const admin = app.role === "admin";
  async function save(fields: Record<string, string>, form?: HTMLFormElement) {
    if (busy) return;
    if (
      !form ||
      values.some(
        (v) => v.name === fields.name && v.environment === fields.environment,
      )
    ) {
      confirm({
        title: form ? "Replace variable" : "Delete variable",
        description:
          (form ? "Replace " : "Delete ") +
          fields.name +
          " in " +
          fields.environment +
          "?",
        destructive: true,
        action: () => void commit(fields, form),
      });
      return;
    }
    await commit(fields, form);
  }
  async function commit(
    fields: Record<string, string>,
    form?: HTMLFormElement,
  ) {
    setBusy(true);
    try {
      await operation({
        ...fields,
        action: form ? "set" : "remove",
        appId: app.id,
      });
      if (form) {
        form.reset();
        setEnvironment("development");
        setKind("secret");
      }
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
    <>
      <ConfirmAction request={request} close={() => confirm(undefined)} />
      <Panel
        title="Environment variables"
        icon={ListFilter}
        description="Saved values stay hidden here. Signing stays on your build machine."
      >
        {values.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No variables visible for this project.
          </p>
        )}
        {values.map((v) => (
          <div
            key={v.environment + ":" + v.name}
            className="flex flex-wrap items-center gap-3 border-b pb-2"
          >
            <div className="min-w-0 flex-1 basis-64">
              <CopyField label="Variable name" value={v.name} />
            </div>
            <Badge variant="muted">
              {v.environment} · {v.kind}
            </Badge>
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
      </Panel>
      {admin && (
        <Panel title="Add a variable" icon={Settings2}>
          <form
            className="grid gap-4"
            autoComplete="off"
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const data = new FormData(form);
              void save(
                {
                  environment,
                  name: String(data.get("name")),
                  value: String(data.get("value")),
                  kind,
                },
                form,
              );
            }}
          >
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="environment">Environment</FieldLabel>
                <Select
                  value={environment}
                  onValueChange={(v) => {
                    if (v) setEnvironment(v);
                  }}
                >
                  <SelectTrigger id="environment" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {["development", "preview", "production"].map((x) => (
                        <SelectItem key={x} value={x}>
                          {x}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="visibility">Visibility</FieldLabel>
                <Select
                  value={kind}
                  onValueChange={(v) => {
                    if (v) setKind(v);
                  }}
                >
                  <SelectTrigger id="visibility" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {["secret", "credential", "public"].map((x) => (
                        <SelectItem key={x} value={x}>
                          {x}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="variable-name">Name</FieldLabel>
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
              </Field>
              <Field>
                <FieldLabel htmlFor="variable-value">Value</FieldLabel>
                <Input
                  id="variable-value"
                  aria-describedby="variable-policy"
                  required
                  name="value"
                  key={kind}
                  autoComplete="new-password"
                  type={kind === "public" ? "text" : "password"}
                />
              </Field>
            </FieldGroup>
            <p
              id="variable-policy"
              role="status"
              className={
                kind === "public"
                  ? "rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200"
                  : "text-sm text-muted-foreground"
              }
            >
              {kind === "public"
                ? "Public values are stored as plain text and can be downloaded by developers or included in the app. Never enter private keys or passwords here."
                : "The server encrypts this value before storage. The dashboard and CLI cannot show it again. Keep a separate copy for signing and builds."}
            </p>
            <div>
              <Button type="submit" disabled={busy}>
                Save variable
              </Button>
            </div>
          </form>
        </Panel>
      )}
    </>
  );
}
const date = (n: number) => new Date(n).toLocaleString();
export function ProjectOperations({ app, view }: { app: App; view: string }) {
  if (view === "push") return <ProjectPush app={app} />;
  return <ProjectDetails app={app} view={view} />;
}

function ProjectDetails({ app, view }: { app: App; view: string }) {
  const query = useQuery({
    queryKey: ["app-details", app.id, app.role],
    queryFn: () => operation<Summary>({ action: "details", appId: app.id }),
    retry: false,
    refetchInterval: 60000,
    gcTime: 0,
  });
  if (query.isError)
    return (
      <WorkspaceError
        message="Project details unavailable."
        retry={() => void query.refetch()}
      />
    );
  const info = query.data;
  if (!info)
    return (
      <WorkspaceSkeleton label="Loading project…" summary={view === "builds"} />
    );
  return (
    <div className="grid min-w-0 gap-4">
      {view === "builds" && (
        <>
          {info.apple && <AppleReleaseStatus release={info.apple} />}
          <ProjectBuilds builds={info.builds} />
        </>
      )}
      {view === "activity" && (
        <Panel title="Project activity" icon={Activity}>
          <p className="text-muted-foreground">
            CLI results describe local commands. Store processing is tracked
            separately.
          </p>
          {info.apple && <AppleReleaseStatus release={info.apple} />}
          {!info.activity.length && !info.events.length && (
            <p>No commands or workflow runs recorded.</p>
          )}
          {[
            ...info.activity,
            ...info.events.map<Summary["activity"][number]>((e) => ({
              action: e.type,
              state: e.state,
              created: e.received,
            })),
          ]
            .sort((a, b) => b.created - a.created)
            .map((e, i) => (
              <div key={i} className="flex flex-wrap gap-3 border-b pb-2">
                <span className="font-medium">
                  {e.action === "build-submit" ? "Build and submit" : e.action}
                </span>
                <Badge variant="muted">{e.state}</Badge>
                {"durationSeconds" in e && e.durationSeconds != null && (
                  <span className="text-muted-foreground tabular-nums">
                    {Math.floor(e.durationSeconds / 60)}m{" "}
                    {e.durationSeconds % 60}s
                    {e.cacheTasks != null &&
                      e.cacheHits != null &&
                      " · " + e.cacheHits + "/" + e.cacheTasks + " cache hits"}
                  </span>
                )}
                <time className="ml-auto text-muted-foreground">
                  {date(e.created)}
                </time>
              </div>
            ))}
        </Panel>
      )}
      {view === "configuration" && app.role !== "viewer" && (
        <Settings
          app={app}
          values={info.values}
          reload={() => void query.refetch()}
        />
      )}
    </div>
  );
}
