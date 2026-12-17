import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Mail, Plus, Terminal } from "lucide-react";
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
import { cn } from "@/lib/utils";

import {
  type App,
  type AppAction,
  type Registry,
  appsRequest,
  projectSlug,
  roles,
} from "./apps";
import { ProjectAccess } from "./ProjectAccess";

const queryKey = ["project-registry"] as const;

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

function ProjectIdentity({ app }: { app: App }) {
  const command = `hu projects link ${app.slug}`;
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

function projectSearch() {
  return new URLSearchParams(
    typeof window === "undefined" ? "" : window.location.search,
  );
}

export function Projects({
  children,
}: {
  children?: (app: {
    id: string;
    name: string;
    slug: string;
    role: string;
  }) => ReactNode;
}) {
  const client = useQueryClient();
  const [search, setSearch] = useState(projectSearch);
  const [creating, setCreating] = useState(false);
  const [filter, setFilter] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const sync = () => setSearch(projectSearch());
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  const projects = useQuery({
    queryKey,
    queryFn: ({ signal }) => appsRequest(undefined, signal),
    enabled: typeof window !== "undefined",
    retry: false,
    gcTime: 0,
  });
  // Pin the first project so an automatic refresh can never move an action to
  // a different project if the list changes or access is revoked.
  const firstSlug = projects.data?.apps[0]?.slug;
  useEffect(() => {
    if (!firstSlug || search.has("app")) return;
    const pinned = new URLSearchParams(search);
    pinned.set("app", firstSlug);
    setSearch(pinned);
  }, [firstSlug, search]);
  const select = (slug: string) => {
    const url = new URL(window.location.href);
    url.searchParams.delete("invite");
    url.searchParams.set("app", slug);
    window.history.replaceState(window.history.state, "", url);
    setSearch(url.searchParams);
    setFilter("");
    setNotice("");
  };
  const mutation = useMutation({
    mutationFn: (action: AppAction) => appsRequest(action),
    retry: false,
    onSuccess: async (registry, action) => {
      await client.cancelQueries({ queryKey });
      client.setQueryData<Registry>(queryKey, registry);
      if (action.action === "create") {
        setCreating(false);
        select(action.slug);
        setNotice("Project created.");
      } else if (action.action === "accept") {
        const accepted = projects.data?.pending.find(
          (invite) => invite.id === action.invitationId,
        );
        const joined = registry.apps.find((app) => app.id === accepted?.appId);
        if (joined) select(joined.slug);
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

  if (projects.isError) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
        {projects.error instanceof TypeError
          ? "Unable to load projects. Check your connection."
          : projects.error.message}
        <Button
          variant="outline"
          className="max-lg:h-11"
          onClick={() => void projects.refetch()}
        >
          Retry
        </Button>
      </div>
    );
  }
  if (!projects.data)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Loading projects…
      </p>
    );

  const { organization, apps, canCreate, userId, pending } = projects.data;
  const requested = search.get("app");
  const invitation = search.get("invite");
  const selected = requested
    ? (apps.find((app) => app.slug === requested) ??
      apps.find((app) => app.id === requested))
    : apps[0];
  const visible = apps.filter((app) =>
    `${app.name} ${app.slug}`
      .toLowerCase()
      .includes(filter.trim().toLowerCase()),
  );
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
    <div className="mx-auto flex w-full max-w-6xl min-w-0 flex-col gap-5 text-sm">
      <section
        aria-label="Available projects"
        className="flex min-w-0 flex-col gap-3"
      >
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="min-w-0 break-all text-base font-semibold">
            {organization}
          </h2>
          <span className="text-xs text-muted-foreground">
            {apps.length} {apps.length === 1 ? "project" : "projects"}
          </span>
          <div className="ml-auto flex max-w-full flex-wrap gap-2">
            {apps.length > 6 && (
              <Input
                type="search"
                aria-label="Find a project"
                placeholder="Find a project"
                className="sm:w-48"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              />
            )}
            {canCreate && (
              <Button
                disabled={busy}
                className="max-lg:h-11"
                onClick={() => {
                  mutation.reset();
                  setCreating(true);
                }}
              >
                <Plus data-icon="inline-start" />
                New project
              </Button>
            )}
          </div>
        </div>
        {invitation && !linkedInvite && (
          <p role="alert" className="text-muted-foreground">
            This invitation is unavailable. It may have expired or belong to
            another account.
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
            <Mail aria-hidden className="size-4 text-muted-foreground" />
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
                mutation.mutate({ action: "accept", invitationId: item.id })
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
        {notice && (
          <p role="status" className="text-xs text-muted-foreground">
            {notice}
          </p>
        )}
        {apps.length === 0 && pending.length === 0 ? (
          <div className="rounded-xl border border-dashed p-6 text-center">
            <p className="font-medium">No projects yet</p>
            <p className="mt-1 text-muted-foreground">
              {canCreate
                ? "Create your first project to connect an app."
                : "Ask an admin to invite you to a project."}
            </p>
          </div>
        ) : visible.length === 0 && filter ? (
          <p role="status">No matching projects.</p>
        ) : (
          <div className="grid max-h-80 min-w-0 grid-cols-1 gap-2 overflow-y-auto p-0.5 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((app) => (
              <button
                key={app.id}
                type="button"
                aria-pressed={selected?.id === app.id}
                disabled={busy}
                onClick={() => {
                  mutation.reset();
                  select(app.slug);
                }}
                className="flex min-w-0 cursor-pointer items-center gap-3 rounded-xl border bg-card p-3 text-left outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-primary/60 aria-pressed:bg-primary/5"
              >
                <span
                  aria-hidden
                  className="grid size-9 shrink-0 place-items-center rounded-lg border bg-background text-base font-semibold"
                >
                  {Array.from(app.name)[0]?.toUpperCase()}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">{app.name}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {app.slug} · {roles[app.role].label}
                  </span>
                </span>
                {selected?.id === app.id && (
                  <Check aria-hidden className="size-4 shrink-0 text-primary" />
                )}
              </button>
            ))}
          </div>
        )}
      </section>
      {selected ? (
        <section
          key={JSON.stringify([userId, selected.id, selected.role])}
          aria-label="Selected project"
          className="flex min-w-0 flex-col gap-5 border-t pt-5"
        >
          <ProjectIdentity app={selected} />
          {children?.({
            id: selected.id,
            name: selected.name,
            slug: selected.slug,
            role: selected.role,
          })}
          {selected.role === "admin" && (
            <ProjectAccess
              app={selected}
              userId={userId}
              pending={busy}
              error={
                creating || mutation.variables?.action === "accept"
                  ? undefined
                  : error
              }
              save={(action, done) =>
                mutation.mutate(action, { onSuccess: done })
              }
              reset={mutation.reset}
            />
          )}
        </section>
      ) : (
        requested && (
          <p role="alert">
            This project is unavailable. Choose a project you have access to.
          </p>
        )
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
    </div>
  );
}
