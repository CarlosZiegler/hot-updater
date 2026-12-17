import { useQuery } from "@tanstack/react-query";
import { BellRing, KeyRound, Smartphone } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { operation } from "./operation";

type Status = {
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
  const admin = app.role === "admin";
  const query = useQuery({
    queryKey: ["push", app.id, app.role],
    queryFn: () => operation<Status>({ action: "pushStatus", appId: app.id }),
    retry: false,
    gcTime: 0,
    refetchInterval: 30000,
  });
  const info = query.data;
  if (query.isError)
    return (
      <p role="alert">
        Push status unavailable.{" "}
        <button
          className="underline"
          type="button"
          onClick={() => void query.refetch()}
        >
          Retry
        </button>
      </p>
    );
  if (!info) return <p role="status">Checking push service…</p>;
  async function change(action: string, message: string) {
    if (busy || !window.confirm(message)) return;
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
  return (
    <div className="grid min-w-0 gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold">
          <BellRing size={16} />
          Push notifications
        </h3>
        <span className="rounded-full border px-3 py-1 text-xs">
          {!info.connected
            ? "Service not connected"
            : info.enabled
              ? "Sending enabled"
              : "Sending paused"}
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border p-4">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Smartphone size={15} />
            Registered devices
          </div>
          <div className="mt-2 text-2xl font-semibold">
            {info.connected ? info.devices : "—"}
          </div>
        </div>
        <div className="rounded-lg border p-4">
          <div className="flex items-center gap-2 text-muted-foreground">
            <KeyRound size={15} />
            Server key
          </div>
          <div className="mt-2 font-medium">
            {info.key
              ? "Created " + new Date(info.key).toLocaleDateString()
              : "Not configured"}
          </div>
        </div>
      </div>
      {admin && (
        <div className="grid min-w-0 gap-3">
          <p>
            Use a separate key on the server for {app.name}. Keep it out of
            mobile builds. Register consenting devices and send to one device at
            a time.
          </p>
          <details className="min-w-0 rounded-lg bg-muted p-3 text-xs">
            <summary className="cursor-pointer font-medium">
              Connect your backend
            </summary>
            <p className="my-3">
              Send JSON to <code>POST {location.origin}/api/auth/push</code>{" "}
              with <code>Authorization: Bearer &lt;server key&gt;</code>. Only
              register tokens with consent. Save the returned deviceId for this
              installation.
            </p>
            <pre className="overflow-auto">
              {JSON.stringify({
                action: "register",
                token: "ExpoPushToken[...]",
              })}
            </pre>
            <p className="my-3">
              Use that ID for the next send. Reuse a requestId only when
              retrying the same message.
            </p>
            <pre className="overflow-auto">
              {JSON.stringify(
                {
                  action: "send",
                  to: "hu_...",
                  title: "Update",
                  body: "Open the app.",
                  requestId: "<UUID>",
                },
                null,
                2,
              )}
            </pre>
            <p className="my-3">
              Use the requestId to check the receipt. Unregister the device when
              the user signs out or opts out.
            </p>
            <pre className="overflow-auto">
              {JSON.stringify({ action: "receipt", requestId: "<UUID>" }) +
                "\n" +
                JSON.stringify({ action: "unregister", deviceId: "hu_..." })}
            </pre>
          </details>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={busy || !info.connected}
              onClick={() =>
                void change(
                  "pushCreate",
                  info.key
                    ? "Replace the key and stop the old server connection?"
                    : "Generate a server key for " + app.name + "?",
                )
              }
            >
              {info.key ? "Rotate key" : "Create server key"}
            </Button>
            {info.connected && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() =>
                  void change(
                    info.enabled ? "pushPause" : "pushEnable",
                    info.enabled
                      ? "Pause new sends for " +
                          app.name +
                          "? Messages already sent cannot be recalled."
                      : "Enable real notifications for " +
                          app.name +
                          "? No message will be sent now.",
                  )
                }
              >
                {info.enabled ? "Pause sending" : "Enable sending"}
              </Button>
            )}
            {info.key && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() =>
                  void change(
                    "pushRevoke",
                    "Block new server requests with this key?",
                  )
                }
              >
                Revoke key
              </Button>
            )}
          </div>
          {token && (
            <div
              role="status"
              className="grid min-w-0 gap-2 rounded-lg border p-3"
            >
              <p>Save this key now. You can only see it once.</p>
              <Input
                type="password"
                readOnly
                aria-label="New server key"
                value={token}
              />
              <div className="flex gap-2">
                <Button
                  onClick={() =>
                    void navigator.clipboard.writeText(token).then(
                      () => toast.success("Copied."),
                      () => toast.error("Copy failed."),
                    )
                  }
                >
                  Copy key
                </Button>
                <Button variant="outline" onClick={() => setToken("")}>
                  Done
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
      {(admin || app.role === "publisher") && (
        <div className="grid gap-2 border-t pt-4">
          <h4 className="font-medium">Send a test</h4>
          <p className="text-muted-foreground">
            Only use your own registered test device. The test contains a fixed,
            generic message.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              className="min-w-0 flex-1"
              aria-label="Test device ID"
              placeholder="Device ID"
              autoComplete="off"
              disabled={!info.enabled || busy}
              value={device}
              onChange={(event) => setDevice(event.target.value)}
            />
            <Button
              disabled={!info.enabled || busy || !device.trim()}
              onClick={() =>
                void change(
                  "pushTest",
                  "Send a real test notification to this device for " +
                    app.name +
                    "?",
                )
              }
            >
              Send test
            </Button>
          </div>
        </div>
      )}
      <div className="grid gap-2 border-t pt-4">
        <h4 className="font-medium">Recent requests</h4>
        <p className="text-muted-foreground">
          A receipt confirms the provider accepted the message. Delivery to the
          phone is unconfirmed.
        </p>
        {!info.recent.length && <p>No requests recorded.</p>}
        {info.recent.map((r) => (
          <div key={r.id} className="flex flex-wrap gap-3 border-b py-2">
            <code>{r.id.slice(0, 8)}</code>
            <span>
              {r.state === "sent"
                ? "Waiting for receipt"
                : r.state === "accepted"
                  ? "Accepted by provider"
                  : r.state.replaceAll("_", " ")}
            </span>
            <time className="ml-auto">
              {new Date(r.created).toLocaleString()}
            </time>
          </div>
        ))}
      </div>
    </div>
  );
}
