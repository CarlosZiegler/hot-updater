import { useQuery } from "@tanstack/react-query";
import { Cable, Monitor, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

import type { Registry } from "./apps";
import {
  ConfirmAction,
  type Confirmation,
  CopyField,
  Panel,
} from "./WorkspaceUI";

type Connection = {
  id: string;
  project: string;
  pending: number;
  created: number;
  expires: number;
};
type Action =
  | { action: "list" }
  | { action: "revoke"; id: string }
  | { action: "approve"; appId: string; code: string };

async function connections(accountId: string | undefined, action: Action) {
  const response = await fetch("/api/auth/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    cache: "no-store",
    credentials: "same-origin",
    body: JSON.stringify({ accountId, ...action }),
  });
  if (!response.ok) throw new Error("Connection request unavailable.");
  const data = (await response.json()) as { connections: Connection[] };
  return data.connections;
}

export function McpSettings({ registry }: { registry: Registry }) {
  return <ProjectConnections key={registry.accountId} registry={registry} />;
}

function ProjectConnections({ registry }: { registry: Registry }) {
  const { organization, apps, userId, accountId } = registry;
  const [appId, select] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [request, confirm] = useState<Confirmation>();
  const project = apps.find((app) => app.id === appId);
  const query = useQuery({
    queryKey: ["mcp-connections", userId, accountId],
    queryFn: () => connections(accountId, { action: "list" }),
    retry: false,
    gcTime: 0,
    refetchInterval: (state) =>
      state.state.data?.some(
        (item) => item.pending && item.expires > Date.now(),
      )
        ? 3000
        : false,
  });
  async function save(action: Action) {
    setBusy(true);
    try {
      await connections(accountId, action);
      if (action.action === "approve") {
        setCode("");
        select(null);
        toast.success("Connection approved. Check your terminal.");
      } else toast.success("Connection revoked.");
      await query.refetch();
    } catch {
      toast.error(
        action.action === "approve"
          ? "Code unavailable. Start a new MCP login and check your project access."
          : "Could not revoke access. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid min-w-0 gap-4">
      <ConfirmAction request={request} close={() => confirm(undefined)} />
      <Panel
        icon={Cable}
        title="Connect an MCP client"
        description={
          "Grant read-only access to one project in " +
          organization +
          " for eight hours."
        }
      >
        <CopyField
          label="Run in your terminal"
          value="hu mcp login"
          copyLabel="Copy MCP login command"
        />
        {apps.length ? (
          <form
            className="grid min-w-0 gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!project || !/^\d{13}-[a-f0-9]{32}$/.test(code) || busy)
                return;
              confirm({
                title: "Approve connection",
                description:
                  "Allow the client showing code …" +
                  code.slice(-8) +
                  " to read build history, activity and submission records for " +
                  organization +
                  " / " +
                  project.name +
                  " for eight hours? Only approve a login you started.",
                action: () =>
                  void save({ action: "approve", appId: project.id, code }),
              });
            }}
          >
            <div className="grid min-w-0 items-start gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <Field>
                <FieldLabel htmlFor="mcp-project">Project</FieldLabel>
                <Select
                  items={apps.map((app) => ({
                    label: app.name,
                    value: app.id,
                  }))}
                  value={appId}
                  onValueChange={select}
                >
                  <SelectTrigger
                    id="mcp-project"
                    className="w-full data-[size=default]:h-10 max-md:data-[size=default]:h-11"
                  >
                    <SelectValue placeholder="Choose a project" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {apps.map((app) => (
                        <SelectItem key={app.id} value={app.id}>
                          {app.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="mcp-code">Pairing code</FieldLabel>
                <Input
                  className="h-10 max-md:h-11 max-md:text-base"
                  id="mcp-code"
                  placeholder="Paste the code from your terminal"
                  autoComplete="off"
                  spellCheck={false}
                  required
                  maxLength={46}
                  value={code}
                  onChange={(event) =>
                    setCode(event.target.value.trim().toLowerCase())
                  }
                />
              </Field>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                Codes expire after three minutes. Never enter a code sent to you
                by someone else.
              </p>
              <Button
                className="min-h-9 max-md:min-h-11"
                type="submit"
                disabled={
                  !project || busy || !/^\d{13}-[a-f0-9]{32}$/.test(code)
                }
              >
                <ShieldCheck />
                Review access
              </Button>
            </div>
          </form>
        ) : (
          <p className="text-muted-foreground">
            You need access to a project before connecting.
          </p>
        )}
        <CopyField
          label="MCP client configuration after login"
          multiline
          copyLabel="Copy MCP client configuration"
          value={JSON.stringify(
            {
              mcpServers: {
                "hot-updater": { command: "hu", args: ["mcp", "serve"] },
              },
            },
            null,
            2,
          )}
        />
      </Panel>
      <Panel
        title="Your connections"
        icon={Monitor}
        description={
          "Clients you approved in " +
          organization +
          ". Revoking a connection stops its next request."
        }
        action={
          <Button
            className="min-h-9 max-md:min-h-11"
            variant="outline"
            type="button"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            Refresh
          </Button>
        }
      >
        {query.isError ? (
          <p role="alert">Could not load connections. Refresh to try again.</p>
        ) : query.isPending ? (
          <Skeleton className="h-14 w-full" />
        ) : query.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No active connections.
          </p>
        ) : (
          <div className="divide-y">
            {query.data.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center gap-3 py-3"
              >
                <div className="min-w-0 flex-1 basis-44">
                  <p className="truncate font-medium">{item.project}</p>
                  <p className="text-xs leading-5 text-muted-foreground">
                    Approved {new Date(item.created).toLocaleString()} · Expires{" "}
                    {new Date(item.expires).toLocaleString()}
                  </p>
                </div>
                <Badge variant="muted">
                  {item.expires <= Date.now()
                    ? "Expired"
                    : item.pending
                      ? "Awaiting terminal"
                      : "Read only"}
                </Badge>
                <Button
                  className="min-h-9 max-md:min-h-11"
                  type="button"
                  disabled={busy}
                  variant="outline"
                  onClick={() =>
                    confirm({
                      title: "Revoke access",
                      description:
                        "Disconnect the client approved for " +
                        item.project +
                        " at " +
                        new Date(item.created).toLocaleString() +
                        "? A new login will be required.",
                      destructive: true,
                      action: () =>
                        void save({ action: "revoke", id: item.id }),
                    })
                  }
                >
                  Revoke
                </Button>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
