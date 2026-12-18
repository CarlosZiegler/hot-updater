import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, KeyRound, Monitor, UserRound, Camera } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

import type { Registry } from "./apps";
import { McpSettings } from "./McpSettings";
import {
  isSettingsPage,
  settingsLabels,
  type SettingsPage,
  UserAvatar,
} from "./ProfileMenu";
import { SecondFactorSettings } from "./SecondFactor";
import { Panel, ConfirmAction, type Confirmation } from "./WorkspaceUI";

type Provider = "github" | "google";
type Profile = {
  user: { name: string; email: string; image: string | null; joined: number };
  methods: { provider: Provider; linked: boolean; removable: boolean }[];
  sessions: {
    id: string;
    current: boolean;
    agent: string | null;
    created: number;
    expires: number;
  }[];
};
type Action =
  | { action: "save"; name: string; image?: string | null }
  | { action: "revoke"; id: string }
  | { action: "revokeOthers" }
  | { action: "link" | "unlink"; provider: Provider };
const providerNames = { github: "GitHub", google: "Google" };

async function profile(
  action?: Action,
  signal?: AbortSignal,
): Promise<Profile> {
  const response = await fetch("/api/auth/profile", {
    signal,
    credentials: "same-origin",
    cache: "no-store",
    method: action ? "POST" : "GET",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(action),
  });
  if (!response.ok) {
    if (response.status === 403) throw new Error("Sign in again to continue.");
    throw new Error("Could not load or update your account. Try again.");
  }
  if (action?.action === "link") {
    const { url } = (await response.json()) as { url: string };
    const target = new URL(url);
    if (
      target.origin !==
      (action.provider === "github"
        ? "https://github.com"
        : "https://accounts.google.com")
    )
      throw new Error("Unexpected sign-in address.");
    window.location.assign(target.href);
    return profile();
  }
  return response.json();
}

// Crop and encode locally. Neither the original image nor its metadata leaves the browser.
async function thumbnail(file: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 5242880
  )
    throw new Error("Choose a PNG, JPEG or WebP under 5 MB.");
  const source = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Image processing unavailable.");
    const edge = Math.min(source.width, source.height);
    ctx.drawImage(
      source,
      (source.width - edge) / 2,
      (source.height - edge) / 2,
      edge,
      edge,
      0,
      0,
      128,
      128,
    );
    return canvas.toDataURL("image/png");
  } finally {
    source.close();
  }
}

function ProfileEditor({
  user,
  busy,
  save,
}: {
  user: Profile["user"];
  busy: boolean;
  save: (action: Action) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(user.name);
  const [photo, changePhoto] = useState<string | null | undefined>();
  const [processing, setProcessing] = useState(false);
  const image = photo === undefined ? user.image : photo;
  return (
    <Card className="overflow-hidden shadow-xs">
      <div className="h-20 border-b bg-linear-to-r from-primary/10 via-muted to-muted" />
      <form
        className="flex flex-col gap-5 px-5 pb-6 sm:px-7"
        onSubmit={(event) => {
          event.preventDefault();
          if (!busy && !processing && name.trim())
            save({ action: "save", name: name.trim(), image: photo });
        }}
      >
        <div className="-mt-10 flex flex-wrap items-end justify-between gap-4">
          <UserAvatar user={{ ...user, name, image }} large />
          <div className="flex items-center gap-2 [&_button]:min-h-9 max-md:[&_button]:min-h-11">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || processing}
              onClick={() => picker.current?.click()}
            >
              <Camera />
              Change photo
            </Button>
            <Input
              ref={picker}
              type="file"
              aria-label="Profile photo"
              className="hidden"
              accept="image/png,image/jpeg,image/webp"
              disabled={busy || processing}
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                setProcessing(true);
                try {
                  changePhoto(await thumbnail(file));
                } catch {
                  toast.error("Choose a valid PNG, JPEG or WebP under 5 MB.");
                } finally {
                  setProcessing(false);
                }
              }}
            />
            {image && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busy || processing}
                onClick={() => changePhoto(null)}
              >
                Remove
              </Button>
            )}
          </div>
        </div>
        <div className="grid gap-1">
          <h2 className="truncate text-xl font-semibold">{user.name}</h2>
          <p className="text-sm text-muted-foreground">
            Member since{" "}
            {new Date(user.joined).toLocaleDateString(undefined, {
              month: "long",
              year: "numeric",
            })}
          </p>
        </div>
        <div className="grid gap-4 border-t pt-5 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="profile-name">Display name</FieldLabel>
            <Input
              id="profile-name"
              className="h-10 text-base sm:text-sm"
              autoComplete="name"
              required
              maxLength={80}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="profile-email">Email</FieldLabel>
            <Input
              id="profile-email"
              readOnly
              value={user.email}
              className="h-10 text-base text-muted-foreground sm:text-sm"
            />
          </Field>
        </div>
        <Button
          className="min-h-9 self-start px-4 text-sm max-md:min-h-11"
          type="submit"
          disabled={
            busy ||
            processing ||
            !name.trim() ||
            (name.trim() === user.name && image === user.image)
          }
        >
          {busy ? "Saving…" : "Save changes"}
        </Button>
      </form>
    </Card>
  );
}
function device(agent: string | null) {
  const value = agent ?? "";
  const browser = /Edg\//.test(value)
    ? "Edge"
    : /Chrome|CriOS/.test(value)
      ? "Chrome"
      : /Firefox|FxiOS/.test(value)
        ? "Firefox"
        : /Safari/.test(value)
          ? "Safari"
          : "Browser";
  const system = /iPhone|iPad/.test(value)
    ? "iOS"
    : /Android/.test(value)
      ? "Android"
      : /Macintosh/.test(value)
        ? "macOS"
        : /Windows/.test(value)
          ? "Windows"
          : /Linux/.test(value)
            ? "Linux"
            : "";
  return system ? browser + " on " + system : browser;
}
function PersonalSettings({
  page,
  userId,
}: {
  page: Exclude<SettingsPage, "mcp">;
  userId: string;
}) {
  const client = useQueryClient();
  const queryKey = ["user-profile", userId] as const;
  const [request, confirm] = useState<Confirmation>();
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => profile(undefined, signal),
    gcTime: 0,
    retry: false,
  });
  const mutation = useMutation({
    mutationFn: (action: Action) => profile(action),
    retry: false,
    onSuccess: (data, action) => {
      if (action.action === "save") {
        window.location.reload();
        return;
      }
      client.setQueryData(queryKey, data);
      if (action.action !== "link") toast.success("Account updated.");
    },
    onError: (error) => toast.error(error.message),
  });
  const busy = mutation.isPending;
  if (query.isPending)
    return (
      <div role="status" aria-label="Loading settings" className="grid gap-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-48" />
      </div>
    );
  if (query.isError)
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2">
        {query.error.message}
        <Button variant="outline" onClick={() => void query.refetch()}>
          Retry
        </Button>
      </div>
    );
  const { user, sessions, methods } = query.data;
  if (page === "profile")
    return <ProfileEditor user={user} busy={busy} save={mutation.mutate} />;
  return (
    <>
      {page === "security" ? (
        <>
          <Panel
            icon={KeyRound}
            title="Sign-in methods"
            description="Keep at least one sign-in method connected."
          >
            {typeof window !== "undefined" &&
              new URLSearchParams(window.location.search).has("linkError") && (
                <p role="alert">
                  Could not connect the account. Check that the email matches
                  your profile.
                </p>
              )}
            {methods.map(({ provider, linked, removable }) => {
              const name = providerNames[provider];
              return (
                <div
                  key={provider}
                  className="flex flex-wrap items-center gap-3 border-t pt-4"
                >
                  <span className="font-medium">{name}</span>
                  {linked && <Badge variant="secondary">Connected</Badge>}
                  {removable ? (
                    <Button
                      className="ml-auto min-h-9 max-md:min-h-11"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        confirm({
                          title: "Disconnect " + name,
                          description:
                            "You will need another connected account to sign in.",
                          destructive: true,
                          action: () =>
                            mutation.mutate({ action: "unlink", provider }),
                        })
                      }
                    >
                      Disconnect
                    </Button>
                  ) : !linked ? (
                    <Button
                      className="ml-auto min-h-9 max-md:min-h-11"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        mutation.mutate({ action: "link", provider })
                      }
                    >
                      Connect {name}
                    </Button>
                  ) : null}
                </div>
              );
            })}
          </Panel>
          <SecondFactorSettings
            onChanged={() => void client.invalidateQueries({ queryKey })}
          />
        </>
      ) : (
        <Panel
          icon={Monitor}
          title="Browser sessions"
          description="Sign out of browsers you no longer use."
          action={
            sessions.some((s) => !s.current) ? (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() =>
                  confirm({
                    title: "Sign out other browsers",
                    description:
                      "This browser will stay signed in. Your CLI and MCP connections will remain active.",
                    destructive: true,
                    action: () => mutation.mutate({ action: "revokeOthers" }),
                  })
                }
              >
                Sign out other browsers
              </Button>
            ) : null
          }
        >
          {sessions.map((session) => (
            <div
              key={session.id}
              className="flex flex-wrap items-center gap-3 border-t pt-4"
            >
              <div className="grid flex-1 gap-1">
                <span className="font-medium">{device(session.agent)}</span>
                <span className="text-xs text-muted-foreground">
                  Signed in {new Date(session.created).toLocaleString()} ·
                  Expires {new Date(session.expires).toLocaleDateString()}
                </span>
              </div>
              {session.current ? (
                <Badge variant="secondary">This browser</Badge>
              ) : (
                <Button
                  disabled={busy}
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    confirm({
                      title: "Sign out this session",
                      description:
                        device(session.agent) + " will need to sign in again.",
                      action: () =>
                        mutation.mutate({ action: "revoke", id: session.id }),
                    })
                  }
                >
                  Sign out
                </Button>
              )}
            </div>
          ))}
        </Panel>
      )}
      <ConfirmAction request={request} close={() => confirm(undefined)} />
    </>
  );
}
export function UserSettings({
  registry,
  page,
  navigate,
  project,
}: {
  registry: Registry;
  page: SettingsPage;
  navigate: (page?: SettingsPage) => void;
  project?: string;
}) {
  return (
    <div className="mx-auto grid w-full min-w-0 max-w-3xl gap-5">
      <Button
        variant="ghost"
        size="sm"
        className="w-fit max-w-full justify-self-start min-h-9 max-md:min-h-11"
        onClick={() => navigate()}
      >
        <ArrowLeft />
        <span className="truncate">Back to {project ?? "projects"}</span>
      </Button>
      <div className="flex items-center gap-2">
        <UserRound className="size-5 text-muted-foreground" />
        <h2 className="text-xl font-semibold tracking-tight">
          Account settings
        </h2>
      </div>
      <Tabs
        value={page}
        className="min-w-0 gap-5"
        onValueChange={(value) => {
          if (isSettingsPage(value)) navigate(value);
        }}
      >
        <div className="overflow-x-auto border-b">
          <TabsList
            variant="line"
            className="h-11"
            aria-label="Account settings"
          >
            {Object.entries(settingsLabels).map(([key, label]) => (
              <TabsTrigger key={key} value={key} className="text-sm sm:px-3">
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <TabsContent
          value={page}
          key={page}
          className="grid min-w-0 gap-4 text-sm"
        >
          {page === "mcp" ? (
            <McpSettings registry={registry} />
          ) : (
            <PersonalSettings page={page} userId={registry.userId} />
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
