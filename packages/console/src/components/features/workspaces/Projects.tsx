import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Pin, Copy, Mail, Plus, Terminal } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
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
import { Input } from "@/components/ui/input";
import { SidebarInset, SidebarTrigger } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

import { AccountDialog } from "./AccountDialog";
import {
  type App,
  type AppAction,
  type Registry,
  appsRequest,
  projectSlug,
  roles,
} from "./apps";
import { ProjectAccess } from "./ProjectAccess";
import {
  ProjectNavigation,
  projectSection,
  type Section,
} from "./ProjectNavigation";
import { CliPairing } from "./ProjectOperations";

export type ProjectSearch = {
  account?: string;
  app?: string;
  tab?: string;
  invite?: string;
  pair?: string;
};

function NewProject({
  organization,
  close,
  pending,
  create,
  error,
}: {
  organization: string;
  close: () => void;
  pending: boolean;
  create: (name: string, slug: string) => void;
  error?: string;
}) {
  const [name, setName] = useState("");
  const [customSlug, setCustomSlug] = useState<string>();
  const slug = customSlug ?? projectSlug(name);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) close();
      }}
    >
      <DialogContent showCloseButton={!pending}>
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>
            Create a project in {organization}. Organization admins have access
            by default.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!pending && name.trim() && slug) create(name.trim(), slug);
          }}
        >
          <label
            htmlFor="project-name"
            className="flex flex-col gap-2 font-medium"
          >
            Project name
            <Input
              id="project-name"
              required
              maxLength={80}
              autoComplete="off"
              placeholder="Atlas Mobile"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="project-slug"
              className="flex flex-col gap-2 font-medium"
            >
              Project slug
              <Input
                id="project-slug"
                required
                maxLength={48}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                className="font-mono"
                placeholder="atlas-mobile"
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                title="Use lowercase letters, numbers and single hyphens."
                value={slug}
                onChange={(e) => setCustomSlug(e.target.value)}
              />
            </label>
            <p className="text-muted-foreground">
              Used in links and CLI commands. Use lowercase letters, numbers and
              single hyphens.
            </p>
          </div>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={close}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={pending || !name.trim() || !slug}>
              {pending ? "Creating…" : "Create project"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ProjectIdentity({ app, accountId }: { app: App; accountId?: string }) {
  const command = `hu projects link ${app.slug}${accountId && /^[a-zA-Z0-9_-]+$/.test(accountId) ? " --account " + accountId : ""}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      toast.success("Project command copied.");
    } catch {
      toast.error("Clipboard unavailable. Select the command to copy it.");
    }
  };
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 flex-1 basis-64">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="break-all text-lg font-semibold tracking-tight">
            {app.name}
          </h2>
          <Badge variant="outline" className="font-medium">
            {roles[app.role].label}
          </Badge>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {roles[app.role].scope}
        </p>
      </div>
      <div className="flex min-w-0 max-w-full items-center gap-2 rounded-md border bg-muted/40 py-1 pr-1 pl-3">
        <Terminal
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground"
        />
        <code className="min-w-0 break-all text-xs select-all">{command}</code>
        <Button
          size="icon"
          variant="ghost"
          aria-label="Copy CLI command"
          className="shrink-0 max-lg:size-11"
          onClick={() => void copy()}
        >
          <Copy />
        </Button>
      </div>
    </header>
  );
}

export function Projects({
  children,
  shared,
  search,
  go,
}: {
  children: (app: App, view: Section) => ReactNode;
  shared: boolean;
  search: ProjectSearch;
  go: (next: ProjectSearch, replace?: boolean) => void;
}) {
  const client = useQueryClient();
  const queryKey = ["project-registry", search.account] as const;
  const [creating, setCreating] = useState(false);
  const [dialog, setDialog] = useState<"organization" | "team">();
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState("");
  const projects = useQuery({
    queryKey,
    queryFn: ({ signal }) => appsRequest(undefined, signal, search.account),
    enabled: typeof window !== "undefined",
    retry: false,
    gcTime: 0,
  });
  const registry = projects.isError ? undefined : projects.data;
  const accountId = registry?.accountId;
  const [pinned, setPinned] = useState<string>();
  const pinKey = registry
    ? JSON.stringify(["hu.project.pin", registry.userId, registry.accountId])
    : undefined;
  useEffect(() => {
    try {
      setPinned(
        pinKey ? (localStorage.getItem(pinKey) ?? undefined) : undefined,
      );
    } catch {
      setPinned(undefined);
    }
  }, [pinKey]);
  function pin(id: string) {
    if (!pinKey) return;
    const value = pinned === id ? undefined : id;
    try {
      if (value) localStorage.setItem(pinKey, value);
      else localStorage.removeItem(pinKey);
      setPinned(value);
    } catch {
      toast.error("Could not save your pinned project.");
    }
  }
  const requested = search.app;
  const selected = requested
    ? (registry?.apps.find((app) => app.slug === requested) ??
      registry?.apps.find((app) => app.id === requested))
    : undefined;
  const section = selected ? projectSection(selected, search.tab) : undefined;
  useEffect(() => {
    if (accountId && !search.account && !search.invite && !search.pair)
      go({ ...search, account: accountId }, true);
  }, [accountId, search, go]);
  function reset() {
    mutation.reset();
    setNotice("");
    setCreating(false);
    setDialog(undefined);
    setFilter("");
  }
  function select(app: App, tab?: Section) {
    reset();
    const view = projectSection(app, tab).id;
    go({
      account: accountId,
      app: app.slug,
      ...(view === "builds" ? {} : { tab: view }),
    });
  }
  const mutation = useMutation({
    mutationFn: (action: AppAction) =>
      appsRequest(action, undefined, accountId),
    retry: false,
    onSuccess: async (registry, action) => {
      await client.cancelQueries({ queryKey });
      if (action.action === "createAccount") {
        client.setQueryData(["project-registry", registry.accountId], registry);
        setDialog(undefined);
        go({ account: registry.accountId });
        toast.success("Organization created.");
        return;
      }
      client.setQueryData<Registry>(queryKey, registry);
      if (action.action === "setAppleTeam") {
        setDialog(undefined);
        toast.success("Apple team updated.");
        return;
      }
      if (action.action === "create") {
        setCreating(false);
        go({ account: registry.accountId, app: action.slug });
        setNotice("Project created.");
      } else if (action.action === "accept") {
        const accepted = projects.data?.pending.find(
          (invite) => invite.id === action.invitationId,
        );
        const joined = registry.apps.find((app) => app.id === accepted?.appId);
        if (joined) select(joined);
        setNotice("Invitation accepted.");
      } else {
        toast.success(
          action.action === "invite"
            ? "Invitation created. Copy the link to share it privately."
            : "Project access updated.",
        );
      }
    },
    onError: () => {
      void projects.refetch();
    },
  });

  const {
    organization = "",
    apps = [],
    canCreate = false,
    userId = "",
    pending = [],
  } = registry ?? {};
  const invitation = search.invite;
  const visible = apps
    .filter((app) =>
      (app.name + " " + app.slug)
        .toLowerCase()
        .includes(filter.trim().toLowerCase()),
    )
    .sort((a, b) => Number(b.id === pinned) - Number(a.id === pinned));
  const activeAccount = registry?.accounts?.find((a) => a.id === accountId);
  const linkedInvite = pending.find((item) => item.id === invitation);
  const invitations = linkedInvite
    ? [linkedInvite, ...pending.filter((item) => item !== linkedInvite)]
    : pending;
  const busy = mutation.isPending;
  const error =
    mutation.error instanceof TypeError
      ? "Unable to save. Check your connection and try again."
      : mutation.error?.message;

  return (
    <>
      <ProjectNavigation
        pinned={pinned}
        registry={registry}
        selected={selected}
        section={section?.id}
        shared={shared}
        busy={busy}
        select={select}
        create={() => {
          reset();
          setCreating(true);
        }}
        directory={() => {
          reset();
          go({ account: accountId });
        }}
        account={(id) => {
          reset();
          go({ account: id });
        }}
        createAccount={() => {
          reset();
          setDialog("organization");
        }}
        appleTeam={() => {
          reset();
          setDialog("team");
        }}
      />
      <SidebarInset className="min-w-0 min-h-0 overflow-hidden">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b px-4 text-sm">
          <SidebarTrigger />
          <span className="min-w-0 truncate text-muted-foreground">
            {selected?.name ?? organization}
          </span>
          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
          <h1 className="shrink-0 font-semibold">
            {section?.label ?? "All projects"}
          </h1>
          {selected && (
            <>
              <Button
                variant="ghost"
                size="icon"
                className="ml-auto"
                aria-pressed={pinned === selected.id}
                aria-label={
                  pinned === selected.id ? "Unpin project" : "Pin project"
                }
                title={pinned === selected.id ? "Unpin project" : "Pin project"}
                onClick={() => pin(selected.id)}
              >
                <Pin
                  className={
                    pinned === selected.id
                      ? "fill-current text-primary"
                      : "text-muted-foreground"
                  }
                />
              </Button>
              <Badge variant="outline" className="max-sm:hidden">
                {roles[selected.role].label}
              </Badge>
            </>
          )}
        </header>
        <div
          key={JSON.stringify([accountId, selected?.id, section?.id])}
          className="min-h-0 flex-1 overflow-y-auto"
        >
          <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-5 p-4 text-sm md:p-8">
            {projects.isError && (
              <div role="alert" className="flex flex-wrap items-center gap-3">
                {projects.error instanceof TypeError
                  ? "Unable to load projects. Check your connection."
                  : projects.error.message}
                <Button
                  variant="outline"
                  onClick={() => void projects.refetch()}
                >
                  Retry
                </Button>
                {search.account && (
                  <Button variant="outline" onClick={() => go({})}>
                    Your organizations
                  </Button>
                )}
              </div>
            )}
            {projects.isPending && <p role="status">Loading projects…</p>}
            {registry && (
              <>
                {search.pair && <CliPairing />}
                {(!selected || invitation) && (
                  <>
                    {invitation && !linkedInvite && (
                      <p role="alert" className="text-muted-foreground">
                        This invitation is unavailable. It may have expired or
                        belong to another account.
                      </p>
                    )}
                    {invitations.map((item) => (
                      <div
                        key={item.id}
                        className={cn(
                          "flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4",
                          item.id === invitation && "border-primary/60",
                        )}
                      >
                        <Mail
                          aria-hidden
                          className="size-4 text-muted-foreground"
                        />
                        <div className="min-w-0 flex-1 basis-48">
                          <p
                            id={`invitation-${item.id}`}
                            className="break-words font-medium"
                          >
                            Join {item.name} as {roles[item.role].label}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {roles[item.role].scope} Expires{" "}
                            {new Date(item.expiresAt).toLocaleDateString("en", {
                              dateStyle: "medium",
                            })}
                            .
                          </p>
                        </div>
                        <Button
                          className="max-lg:h-11"
                          disabled={busy}
                          aria-describedby={`invitation-${item.id}`}
                          onClick={() =>
                            mutation.mutate({
                              action: "accept",
                              invitationId: item.id,
                            })
                          }
                        >
                          Accept invitation
                        </Button>
                      </div>
                    ))}
                    {mutation.variables?.action === "accept" && error && (
                      <p role="alert" className="text-destructive">
                        {error}
                      </p>
                    )}
                  </>
                )}
                {notice && <p role="status">{notice}</p>}
                {requested !== undefined && !selected && (
                  <p role="alert">
                    This project is unavailable. Choose a project you have
                    access to.
                  </p>
                )}
                {!selected && (
                  <section
                    aria-label="Available projects"
                    className="grid min-w-0 gap-4"
                  >
                    <div className="flex items-center gap-3">
                      <h2 className="min-w-0 flex-1 truncate text-xl font-semibold">
                        {organization}
                      </h2>
                      {canCreate && (
                        <Button
                          disabled={busy}
                          onClick={() => {
                            reset();
                            setCreating(true);
                          }}
                        >
                          <Plus />
                          New project
                        </Button>
                      )}
                    </div>
                    {apps.length > 0 ? (
                      <>
                        {apps.length > 6 && (
                          <Input
                            type="search"
                            aria-label="Filter projects"
                            placeholder="Filter projects…"
                            value={filter}
                            onChange={(e) => setFilter(e.target.value)}
                          />
                        )}
                        {!visible.length ? (
                          <p role="status">No matching projects.</p>
                        ) : (
                          <div className="divide-y overflow-hidden rounded-xl border bg-card">
                            {visible.map((app) => (
                              <button
                                key={app.id}
                                type="button"
                                className="flex w-full min-w-0 items-center gap-3 p-4 text-left hover:bg-accent"
                                disabled={busy}
                                onClick={() => select(app)}
                              >
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate font-medium">
                                    {app.name}
                                  </span>
                                  <span className="block truncate text-xs text-muted-foreground">
                                    {app.slug}
                                  </span>
                                </span>
                                {app.id === pinned && (
                                  <Pin
                                    aria-label="Pinned"
                                    className="size-4 text-muted-foreground"
                                  />
                                )}
                                <Badge variant="outline">
                                  {roles[app.role].label}
                                </Badge>
                                <ChevronRight className="size-4 text-muted-foreground" />
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    ) : (
                      !pending.length && (
                        <p className="text-muted-foreground">
                          {canCreate
                            ? "Create your first project to connect an app."
                            : "Ask an admin to invite you to a project."}
                        </p>
                      )
                    )}
                  </section>
                )}
                {selected && section && (
                  <section
                    key={JSON.stringify([
                      userId,
                      selected.id,
                      selected.role,
                      section.id,
                    ])}
                    aria-label="Selected project"
                    className="flex min-w-0 flex-col gap-5"
                  >
                    {section.id === "cli" ? (
                      <>
                        <ProjectIdentity app={selected} accountId={accountId} />
                        {!search.pair && <CliPairing />}
                      </>
                    ) : section.id === "members" &&
                      selected.role === "admin" ? (
                      <ProjectAccess
                        accountId={accountId}
                        app={selected}
                        userId={userId}
                        pending={busy}
                        error={creating || dialog ? undefined : error}
                        save={(action, done) =>
                          mutation.mutate(action, { onSuccess: done })
                        }
                        reset={mutation.reset}
                      />
                    ) : (
                      children(selected, section.id)
                    )}
                  </section>
                )}
                {dialog &&
                  ((dialog === "organization" && registry.canCreateAccount) ||
                    (dialog === "team" && activeAccount && canCreate)) && (
                    <AccountDialog
                      account={dialog === "team" ? activeAccount : undefined}
                      busy={busy}
                      error={error}
                      close={reset}
                      save={(action) => mutation.mutate(action)}
                    />
                  )}
                {creating && canCreate && (
                  <NewProject
                    key={userId}
                    organization={organization}
                    close={() => {
                      setCreating(false);
                      mutation.reset();
                    }}
                    pending={busy}
                    error={error}
                    create={(name, slug) =>
                      mutation.mutate({ action: "create", name, slug })
                    }
                  />
                )}
              </>
            )}
          </div>
        </div>
      </SidebarInset>
    </>
  );
}
