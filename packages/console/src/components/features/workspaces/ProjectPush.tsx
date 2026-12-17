import { useQuery } from "@tanstack/react-query";
import {
  BellRing,
  CircleCheck,
  CircleDashed,
  Clock3,
  KeyRound,
  Radio,
  Send,
  Smartphone,
  TabletSmartphone,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
} from "@/components/ui/empty";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";

import { operation } from "./operation";
import { PushSetup, ProviderGuide } from "./PushSetup";
import {
  ConfirmAction,
  type Confirmation,
  CopyField,
  Metric,
  Panel,
  WorkspaceError,
  WorkspaceSkeleton,
} from "./WorkspaceUI";

type ProviderState = "configured" | "invalid" | "missing";
const providerLabel = {
  configured: "Key configured",
  invalid: "Check credentials",
  missing: "Credentials needed",
};
type Status = {
  providers?: { apns: ProviderState; fcm: ProviderState; expo: boolean };
  connected: boolean;
  enabled: boolean;
  devices: number;
  key: number | null;
  recent: { id: string; state: string; created: number }[];
};
export function ProjectPush({
  app,
}: {
  app: { id: string; name: string; role: string };
}) {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [device, setDevice] = useState("");
  const [request, confirm] = useState<Confirmation>();
  const admin = app.role === "admin";
  const query = useQuery({
    queryKey: ["push", app.id, app.role],
    queryFn: () => operation<Status>({ action: "pushStatus", appId: app.id }),
    retry: false,
    gcTime: 0,
    refetchInterval: 30000,
  });
  const info = query.data;
  if (query.isError && !info)
    return (
      <WorkspaceError
        message="Push status unavailable."
        retry={() => void query.refetch()}
      />
    );
  if (!info)
    return (
      <WorkspaceSkeleton label="Checking push service…" summary split={admin} />
    );
  const platforms = [
    {
      name: "Apple Push Notification service",
      label: "iOS · APNs",
      state: info.providers?.apns,
    },
    {
      name: "Firebase Cloud Messaging",
      label: "Android · FCM",
      state: info.providers?.fcm,
    },
  ];
  const ready = platforms.filter((p) => p.state === "configured").length;
  const available = ready > 0 || info.providers?.expo === true;
  const canTest =
    info.connected && info.enabled && available && !busy && !query.isError;
  function ask(
    action: string,
    title: string,
    description: string,
    destructive = false,
  ) {
    confirm({
      title,
      description,
      destructive,
      action: () => void change(action),
    });
  }
  async function change(action: string) {
    if (busy) return;
    setBusy(true);
    setToken("");
    try {
      const result = await operation<{ token?: string }>({
        action,
        appId: app.id,
        deviceId: device.trim(),
      });
      setToken(result.token ?? "");
      setDevice("");
      toast.success(
        action === "pushTest"
          ? "Test request accepted."
          : "Push settings updated.",
      );
      void query.refetch();
    } catch {
      toast.error("Request failed. Check project access and push settings.");
    } finally {
      setBusy(false);
    }
  }
  const accepted = info.recent.filter((row) => row.state === "accepted").length;
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      {query.isError && (
        <WorkspaceError
          message="Push status could not refresh. Showing the last known status."
          retry={() => void query.refetch()}
        />
      )}
      <div className="grid gap-2 sm:grid-cols-3 sm:gap-4">
        <Metric
          icon={Radio}
          label="Sending"
          value={
            !info.connected ? "Offline" : info.enabled ? "Enabled" : "Paused"
          }
        >
          {!info.connected
            ? "Service not connected"
            : !available
              ? "Configure a provider to start"
              : info.enabled
                ? "Accepting new requests"
                : "No new sends"}
        </Metric>
        <Metric
          icon={Smartphone}
          label="Registered devices"
          value={info.connected ? info.devices.toLocaleString() : "—"}
        >
          {info.connected
            ? "Installations in this project"
            : "Count unavailable"}
        </Metric>
        <Metric
          icon={BellRing}
          label="Provider acceptance"
          value={
            !info.connected || !info.recent.length
              ? "—"
              : Math.round((100 * accepted) / info.recent.length) + "%"
          }
        >
          {info.recent.length ? (
            <>
              <Progress
                aria-label="Accepted requests"
                value={(100 * accepted) / info.recent.length}
              />
              {accepted} of {info.recent.length} recent requests
            </>
          ) : info.connected ? (
            "No recent requests"
          ) : (
            "Receipts unavailable"
          )}
        </Metric>
      </div>
      <div
        className={
          admin ? "grid min-w-0 gap-4 xl:grid-cols-2" : "grid min-w-0 gap-4"
        }
      >
        <Panel
          title="Direct delivery"
          icon={TabletSmartphone}
          action={
            info.providers && (
              <Badge variant={ready === 2 ? "success" : "muted"}>
                {ready} of 2 configured
              </Badge>
            )
          }
        >
          {info.connected && info.providers ? (
            <>
              {platforms.map(({ state, name, label }) => {
                const Icon =
                  state === "configured"
                    ? CircleCheck
                    : state === "invalid"
                      ? TriangleAlert
                      : CircleDashed;
                return (
                  <div
                    key={label}
                    className="flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="grid gap-1">
                      <span className="font-medium">{label}</span>
                      <span className="text-xs text-muted-foreground">
                        {name}
                      </span>
                    </div>
                    <Badge
                      variant={
                        state === "configured"
                          ? "success"
                          : state === "invalid"
                            ? "warning"
                            : "muted"
                      }
                    >
                      <Icon aria-hidden className="mr-1 size-3.5" />
                      {providerLabel[state ?? "missing"]}
                    </Badge>
                  </div>
                );
              })}
              <Separator />
              <p className="text-xs leading-5 text-muted-foreground">
                {info.providers.expo
                  ? "Expo delivery is also allowed."
                  : "Expo Push Service is off."}{" "}
                A device test checks the connection.
              </p>
            </>
          ) : (
            <p className="text-muted-foreground">
              Provider status unavailable. Check the push service connection.
            </p>
          )}
          {admin && <ProviderGuide />}
          {admin && info.connected && (
            <div>
              <Button
                size="lg"
                variant={info.enabled ? "outline" : "default"}
                disabled={busy || (!info.enabled && !available)}
                onClick={() =>
                  ask(
                    info.enabled ? "pushPause" : "pushEnable",
                    info.enabled ? "Pause sending" : "Enable sending",
                    info.enabled
                      ? "Pause new sends for " +
                          app.name +
                          "? Messages already sent cannot be recalled."
                      : "Enable real notifications for " +
                          app.name +
                          "? This action sends no messages.",
                  )
                }
              >
                {info.enabled ? "Pause sending" : "Enable sending"}
              </Button>
            </div>
          )}
        </Panel>
        {admin && <PushSetup app={app} />}
        <Panel
          title="Server key"
          icon={KeyRound}
          action={
            <Badge variant={info.key ? "success" : "muted"}>
              {info.key
                ? "Created " + new Date(info.key).toLocaleDateString()
                : "Not configured"}
            </Badge>
          }
        >
          {admin && (
            <>
              {token ? (
                <>
                  <p role="status">
                    Save this key now. You can only see it once.
                  </p>
                  <CopyField
                    label="New server key"
                    secret
                    value={token}
                    copyLabel="Copy key"
                  />
                  <div>
                    <Button variant="outline" onClick={() => setToken("")}>
                      Done
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">
                    Use this key only on your backend. Keep provider credentials
                    in Worker secrets.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="lg"
                      variant="outline"
                      disabled={busy || !info.connected}
                      onClick={() =>
                        ask(
                          "pushCreate",
                          info.key ? "Rotate key" : "Create server key",
                          info.key
                            ? "The current key for " +
                                app.name +
                                " will stop working immediately."
                            : "Generate a key for " +
                                app.name +
                                "? You can only copy it once.",
                          !!info.key,
                        )
                      }
                    >
                      {info.key ? "Rotate key" : "Create server key"}
                    </Button>
                    {info.key && (
                      <Button
                        variant="destructive"
                        size="lg"
                        disabled={busy}
                        onClick={() =>
                          ask(
                            "pushRevoke",
                            "Revoke key",
                            "Block new server requests with this key for " +
                              app.name +
                              "?",
                            true,
                          )
                        }
                      >
                        Revoke key
                      </Button>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </Panel>

        {(admin || app.role === "publisher") && (
          <Panel
            title="Send a test"
            icon={Send}
            description={
              canTest
                ? "Send a fixed message to your own registered device."
                : !available
                  ? "Configure a provider before testing."
                  : !info.enabled
                    ? "Enable sending to test your own device."
                    : "Waiting for the push service."
            }
          >
            <Field>
              <FieldLabel htmlFor="test-device">Test device ID</FieldLabel>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  id="test-device"
                  className="h-10 min-w-0 flex-1 basis-48 font-mono"
                  placeholder="Installation ID…"
                  autoComplete="off"
                  disabled={!canTest}
                  value={device}
                  onChange={(event) => setDevice(event.target.value)}
                />
                <Button
                  size="lg"
                  disabled={!canTest || !device.trim()}
                  onClick={() =>
                    ask(
                      "pushTest",
                      "Send test",
                      "Send a real test notification for " +
                        app.name +
                        " to " +
                        device.trim() +
                        "?",
                    )
                  }
                >
                  Send test
                </Button>
              </div>
            </Field>
          </Panel>
        )}
      </div>
      <Panel title="Recent requests" icon={Clock3}>
        {!info.recent.length ? (
          <Empty className="py-4">
            <EmptyHeader>
              <EmptyTitle>
                {info.connected
                  ? "No requests recorded"
                  : "Requests unavailable"}
              </EmptyTitle>
              <EmptyDescription>
                {info.connected
                  ? "Receipts appear here after the first request."
                  : "Reconnect the push service to view receipts."}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <>
            <p className="text-muted-foreground">
              Provider acceptance does not confirm delivery to a phone.
            </p>
            {info.recent.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
              >
                <div className="min-w-0 flex-1 basis-80">
                  <CopyField label="Request ID" value={r.id} />
                </div>
                <Badge variant={r.state === "accepted" ? "success" : "muted"}>
                  {r.state === "sent"
                    ? "Waiting for receipt"
                    : r.state === "accepted"
                      ? "Accepted by provider"
                      : r.state.replaceAll("_", " ")}
                </Badge>
                <time className="text-xs tabular-nums text-muted-foreground">
                  {new Date(r.created).toLocaleString()}
                </time>
              </div>
            ))}
          </>
        )}
      </Panel>
      <ConfirmAction request={request} close={() => confirm(undefined)} />
    </div>
  );
}
