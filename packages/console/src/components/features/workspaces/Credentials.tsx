import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BellRing,
  Building2,
  KeyRound,
  Plus,
  Smartphone,
  TabletSmartphone,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import type { Registry } from "./apps";
import { ProjectMark } from "./ProjectMark";
import {
  ConfirmAction,
  type Confirmation,
  CopyField,
  Panel,
  WorkspaceError,
  WorkspaceSkeleton,
} from "./WorkspaceUI";

const labels = {
  appleTeam: "Apple Developer team",
  appStore: "App Store Connect",
  certificate: "iOS signing certificate",
  profile: "Provisioning profile",
  keystore: "Android keystore",
  googlePlay: "Google Play",
  apns: "Apple Push Notifications (APNs)",
  firebase: "Firebase Cloud Messaging (FCM)",
};
type Kind = keyof typeof labels;
const groups = [
  {
    name: "Apple",
    icon: Smartphone,
    kinds: ["appleTeam", "appStore", "certificate", "profile"],
  },
  {
    name: "Android",
    icon: TabletSmartphone,
    kinds: ["keystore", "googlePlay"],
  },
  { name: "Push notifications", icon: BellRing, kinds: ["apns", "firebase"] },
] as const;
const needsTeam = (kind: Kind) =>
  ["appStore", "certificate", "profile", "apns"].includes(kind);

type Entry = {
  id: string;
  kind: Kind;
  label: string;
  reference: string;
  team: string | null;
};
type Directory = {
  entries: Entry[];
  links: { appId: string; id: string; kind: Kind }[];
};
type Change =
  | ({ action: "add" } & Omit<Entry, "id">)
  | { action: "remove"; id: string }
  | {
      action: "assign";
      appId: string;
      kind: Kind;
      id: string | null;
      previous: string | null;
    };

async function load(
  account: string,
  body: Change | { action: "list" },
  signal?: AbortSignal,
): Promise<Directory> {
  const response = await fetch(
    "/api/auth/credentials?account=" + encodeURIComponent(account),
    {
      method: "POST",
      cache: "no-store",
      credentials: "same-origin",
      signal,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
  );
  if (!response.ok) {
    if (response.status === 409)
      throw new Error(
        "Check for a duplicate reference or a changed assignment, then try again.",
      );
    if (response.status === 400)
      throw new Error("Check the name, team and reference format.");
    throw new Error("Credentials unavailable. Check your organization access.");
  }
  return response.json();
}

function Choice({
  label,
  value,
  items,
  choose,
  disabled,
}: {
  label: string;
  value: string;
  items: Record<string, string>;
  choose: (id: string) => void;
  disabled?: boolean;
}) {
  return (
    <Select
      disabled={disabled}
      items={items}
      value={value}
      onValueChange={(id) => {
        if (id) choose(id);
      }}
    >
      <SelectTrigger
        aria-label={label}
        className="w-full min-w-0 data-[size=default]:h-10 text-sm max-md:data-[size=default]:h-11"
      >
        <SelectValue className="truncate" />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {Object.entries(items).map(([id, name]) => (
            <SelectItem key={id} value={id}>
              {name}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

function AddReference({
  initial,
  entries,
  selectedTeam,
  organizationTeam,
  save,
  close,
  busy,
  error,
}: {
  initial: Kind;
  entries: Entry[];
  selectedTeam?: string;
  organizationTeam?: string | null;
  save: (change: Change) => void;
  close: () => void;
  busy: boolean;
  error?: string;
}) {
  const [kind, setKind] = useState(initial);
  const teams = entries.filter((item) => item.kind === "appleTeam");
  const [team, setTeam] = useState(selectedTeam ?? teams[0]?.id);
  const teamId = kind === "appleTeam";
  const missing = needsTeam(kind) && !team;
  const example = teamId ? "AB12CD34EF" : "local://release-key";
  const suggested =
    organizationTeam &&
    !teams.some((item) => item.reference === organizationTeam)
      ? organizationTeam
      : "";
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent
        showCloseButton={!busy}
        className="max-h-[90dvh] overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle>Add reference</DialogTitle>
          <DialogDescription>
            Save a public team ID or the location of a credential. Never paste
            passwords, keys or file contents here.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid min-w-0 gap-4"
          autoComplete="off"
          onSubmit={(event) => {
            event.preventDefault();
            if (busy || missing) return;
            const values = new FormData(event.currentTarget);
            const reference = String(values.get("reference")).trim();
            save({
              action: "add",
              kind,
              label: String(values.get("label")).trim(),
              reference: teamId ? reference.toUpperCase() : reference,
              team: needsTeam(kind) ? (team ?? null) : null,
            });
          }}
        >
          <Field>
            <FieldLabel>Type</FieldLabel>
            <Choice
              label="Type"
              value={kind}
              items={labels}
              choose={(id) => setKind(id as Kind)}
              disabled={busy}
            />
          </Field>
          {needsTeam(kind) &&
            (team ? (
              <Field>
                <FieldLabel>Apple team</FieldLabel>
                <Choice
                  label="Apple team"
                  items={Object.fromEntries(
                    teams.map((entry) => [
                      entry.id,
                      entry.label + " · " + entry.reference,
                    ]),
                  )}
                  value={team}
                  choose={setTeam}
                  disabled={busy}
                />
              </Field>
            ) : (
              <div className="rounded-lg border bg-muted/40 p-3 text-sm">
                Add an Apple team before saving an Apple reference.{" "}
                <Button
                  type="button"
                  variant="link"
                  onClick={() => setKind("appleTeam")}
                >
                  Add team
                </Button>
              </div>
            ))}
          <Field>
            <FieldLabel htmlFor="reference-name">Display name</FieldLabel>
            <Input
              id="reference-name"
              name="label"
              placeholder={teamId ? "Studio" : "Production signing"}
              required
              maxLength={64}
              disabled={busy}
              className="h-10"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="reference-location">
              {teamId ? "Apple Team ID" : "Credential location"}
            </FieldLabel>
            <Input
              className="h-10 font-mono"
              id="reference-location"
              name="reference"
              key={kind}
              defaultValue={teamId ? suggested : ""}
              placeholder={example}
              maxLength={teamId ? 10 : 180}
              required
              disabled={busy}
              pattern={teamId ? "[a-zA-Z0-9]{10}" : "(local://|op://).+"}
              aria-describedby="reference-help"
            />
            <p
              id="reference-help"
              className="text-xs leading-5 text-muted-foreground"
            >
              {teamId
                ? "Use the 10-character ID from your Apple Developer membership."
                : "Use a build host alias like local://release-key or a 1Password path like op://Builds/Release. Organization admins can see this location."}
            </p>
          </Field>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={close}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy || missing}>
              {busy ? "Saving…" : "Save reference"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Credentials({
  registry,
  editTeam,
  projectId,
}: {
  projectId?: string;
  registry: Registry;
  editTeam: () => void;
}) {
  const account = registry.accountId;
  if (!registry.canCreate || !account)
    return (
      <p role="alert">
        Only organization administrators can manage credentials.
      </p>
    );
  return (
    <DirectoryPage
      key={JSON.stringify([account, registry.userId, projectId])}
      projectId={projectId}
      account={account}
      registry={registry}
      editTeam={editTeam}
    />
  );
}

function DirectoryPage({
  account,
  registry,
  editTeam,
  projectId,
}: {
  projectId?: string;
  account: string;
  registry: Registry;
  editTeam: () => void;
}) {
  const [project, setProject] = useState(projectId ?? registry.apps[0]?.id);
  const [adding, setAdding] = useState<Kind>();
  const [request, confirm] = useState<Confirmation>();
  const [tab, setTab] = useState("assignments");
  const client = useQueryClient();
  const queryKey = ["credentials", account, registry.userId];
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => load(account, { action: "list" }, signal),
    gcTime: 0,
    retry: false,
  });
  const change = useMutation({
    mutationFn: (edit: Change) => load(account, edit),
    retry: false,
    onSuccess: async (directory, edit) => {
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, directory);
      setAdding(undefined);
      toast.success(
        edit.action === "add"
          ? "Reference saved. Choose it in Project assignments."
          : edit.action === "remove"
            ? "Reference removed."
            : "Project assignments updated.",
      );
    },
    onError: () => void query.refetch(),
  });
  const busy = change.isPending;
  const active =
    registry.apps.find((app) => app.id === project) ?? registry.apps[0];
  const organizationTeam = registry.accounts?.find(
    (a) => a.id === account,
  )?.appleTeamId;
  if (query.isError)
    return (
      <WorkspaceError
        message="Unable to load credentials."
        retry={() => void query.refetch()}
      />
    );
  if (!query.data) return <WorkspaceSkeleton label="Loading credentials…" />;
  const { entries, links } = query.data;
  const selections = links.filter((link) => link.appId === active?.id);
  const selectedTeam = selections.find((link) => link.kind === "appleTeam")?.id;
  const find = (id: string) => entries.find((entry) => entry.id === id);
  const add = (kind: Kind) => {
    change.reset();
    setAdding(kind);
  };
  function assign(kind: Kind, previous: string | null, id: string | null) {
    if (!active || previous === id) return;
    const update = () =>
      change.mutate({ action: "assign", appId: active.id, kind, previous, id });
    if (!previous) {
      update();
      return;
    }
    confirm({
      title: id ? "Replace assignment" : "Remove assignment",
      description: id
        ? "Use " +
          find(id)?.label +
          " for " +
          active.name +
          " instead of " +
          find(previous)?.label +
          "?"
        : "Unlink " +
          find(previous)?.label +
          " from " +
          active.name +
          "? The reference will stay in the library.",
      action: update,
      destructive: !id,
    });
  }
  return (
    <div className="grid min-w-0 gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-xl font-semibold tracking-tight">Credentials</h2>
          <p className="mt-1 text-sm leading-5 text-muted-foreground">
            Track where each project keeps its credentials. Signing, store
            access and push delivery stay configured separately.
          </p>
        </div>
        <Button
          disabled={busy}
          className="h-9"
          onClick={() => add("appleTeam")}
        >
          <Plus />
          Add reference
        </Button>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-3 rounded-xl border bg-card p-4 shadow-xs">
        <Building2 className="size-5 text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{registry.organization}</p>
          <p className="text-xs leading-5 text-muted-foreground">
            Organization Apple Team ID · {organizationTeam ?? "Not set"}
          </p>
        </div>
        <Button
          variant="outline"
          className="h-9"
          onClick={editTeam}
          disabled={busy}
        >
          {organizationTeam ? "Edit team ID" : "Set team ID"}
        </Button>
      </div>
      {adding && (
        <AddReference
          initial={adding}
          entries={entries}
          selectedTeam={selectedTeam}
          organizationTeam={organizationTeam}
          save={change.mutate}
          close={() => {
            change.reset();
            setAdding(undefined);
          }}
          busy={busy}
          error={change.error?.message}
        />
      )}
      <ConfirmAction request={request} close={() => confirm(undefined)} />
      {!adding && change.error && (
        <p role="alert" className="text-sm text-destructive">
          {change.error.message}
        </p>
      )}
      <Tabs
        value={tab}
        onValueChange={(value) => setTab(String(value))}
        className="min-w-0 gap-4"
      >
        <TabsList
          aria-label="Credentials"
          className="group-data-horizontal/tabs:h-10"
        >
          <TabsTrigger value="assignments" className="px-3">
            Project assignments
          </TabsTrigger>
          <TabsTrigger value="library" className="px-3">
            Library <Badge variant="outline">{entries.length}</Badge>
          </TabsTrigger>
        </TabsList>
        <TabsContent value="assignments" className="grid min-w-0 gap-4 text-sm">
          {active ? (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <ProjectMark app={active} />
                <div className="w-72 max-w-[80%] min-w-0">
                  <Choice
                    label="Choose a project"
                    value={active.id}
                    items={Object.fromEntries(
                      registry.apps.map((app) => [app.id, app.name]),
                    )}
                    choose={setProject}
                    disabled={busy}
                  />
                </div>
                <span className="ml-auto text-xs text-muted-foreground">
                  {selections.length} of {Object.keys(labels).length} assigned
                </span>
              </div>
              {groups.map((group) => (
                <Panel key={group.name} icon={group.icon} title={group.name}>
                  {group.kinds.map((kind) => {
                    const gated = needsTeam(kind) && !selectedTeam;
                    const locked =
                      kind === "appleTeam" &&
                      selections.some((link) => needsTeam(link.kind));
                    const candidates = entries.filter(
                      (entry) =>
                        entry.kind === kind &&
                        (!needsTeam(kind) || entry.team === selectedTeam),
                    );
                    const value = selections.find(
                      (link) => link.kind === kind,
                    )?.id;
                    return (
                      <div
                        className="grid min-w-0 items-center gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]"
                        key={kind}
                      >
                        <div>
                          <p className="font-medium">{labels[kind]}</p>
                          {locked && (
                            <p className="text-xs text-muted-foreground">
                              Unlink this team's references before changing
                              teams.
                            </p>
                          )}
                        </div>
                        <div className="flex min-w-0 items-center gap-2">
                          <Choice
                            label={labels[kind]}
                            value={value ?? "none"}
                            disabled={
                              busy || locked || gated || !candidates.length
                            }
                            items={{
                              none: gated
                                ? "Choose an Apple team first"
                                : candidates.length
                                  ? "Not assigned"
                                  : "No references yet",
                              ...Object.fromEntries(
                                candidates.map((entry) => [
                                  entry.id,
                                  entry.label + " · " + entry.reference,
                                ]),
                              ),
                            }}
                            choose={(id) =>
                              assign(
                                kind,
                                value ?? null,
                                id === "none" ? null : id,
                              )
                            }
                          />
                          <Button
                            aria-label={"Add " + labels[kind]}
                            title={"Add " + labels[kind]}
                            variant="outline"
                            size="icon"
                            className="size-10"
                            disabled={busy || gated}
                            onClick={() => add(kind)}
                          >
                            <Plus />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </Panel>
              ))}
            </>
          ) : (
            <p>Create a project to assign references.</p>
          )}
        </TabsContent>
        <TabsContent value="library" className="min-w-0 text-sm">
          <Panel
            title="Organization library"
            icon={KeyRound}
            description="Admins can reuse these references across projects."
          >
            {!entries.length && <p>No references saved yet.</p>}
            {entries.map((entry) => {
              const usage = links.filter((link) => link.id === entry.id);
              const child = entries.some((item) => item.team === entry.id);
              const reason = usage.length
                ? "Unlink projects first"
                : child
                  ? "Remove this team's references first"
                  : undefined;
              return (
                <div
                  key={entry.id}
                  className="grid min-w-0 items-center gap-3 border-b pb-4 last:border-b-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto]"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{entry.label}</p>
                    <p className="text-xs leading-5 text-muted-foreground">
                      {labels[entry.kind]}
                      {entry.team && " · " + find(entry.team)?.label}
                    </p>
                    <p className="text-xs leading-5 text-muted-foreground">
                      {usage.length
                        ? usage
                            .map(
                              (link) =>
                                registry.apps.find(
                                  (app) => app.id === link.appId,
                                )?.name,
                            )
                            .join(", ")
                        : child
                          ? reason
                          : "No projects assigned"}
                    </p>
                  </div>
                  <CopyField
                    label={entry.kind === "appleTeam" ? "Team ID" : "Location"}
                    copyLabel={"Copy " + entry.label}
                    value={entry.reference}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-10 sm:self-end"
                    title={reason ?? "Remove reference"}
                    aria-label={"Remove " + entry.label}
                    disabled={busy || !!reason}
                    onClick={() =>
                      confirm({
                        title: "Remove reference",
                        description:
                          "Remove " +
                          entry.label +
                          " from this library? The external credential stays unchanged.",
                        destructive: true,
                        action: () =>
                          change.mutate({ action: "remove", id: entry.id }),
                      })
                    }
                  >
                    <Trash2 />
                  </Button>
                </div>
              );
            })}
          </Panel>
        </TabsContent>
      </Tabs>
    </div>
  );
}
