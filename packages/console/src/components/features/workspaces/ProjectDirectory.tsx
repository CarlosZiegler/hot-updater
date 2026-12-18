import {
  Activity,
  CalendarDays,
  ChevronRight,
  Boxes,
  FolderOpen,
  LayoutGrid,
  List,
  Pin,
  Plus,
  Search,
} from "lucide-react";
import { useState } from "react";

import { ActivityChart } from "@/components/features/overview/ActivityChart";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

import type { App, Registry } from "./apps";
import { ProjectMark } from "./ProjectMark";
import { Metric } from "./WorkspaceUI";

const day = 86400000;
const dateFormat = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function lastEvent(app: App) {
  return Math.max(
    app.summary?.latestBuild ?? 0,
    app.summary?.latestOperation ?? 0,
  );
}

function totals(app: App, start: number) {
  const result = { builds: 0, ios: 0, android: 0, operations: 0, failed: 0 };
  for (const item of app.summary?.daily ?? []) {
    if (item.day < start) continue;
    result.builds += item.builds;
    result.ios += item.ios;
    result.android += item.android;
    result.operations += item.operations;
    result.failed += item.failed;
  }
  return result;
}

function Overview({
  apps,
  today,
  period,
}: {
  apps: App[];
  today: number;
  period: number;
}) {
  const start = today - period + 1;
  const days = Array.from({ length: period }, (_, i) => ({
    date: new Date((start + i) * day),
    builds: 0,
    submissions: 0,
  }));
  let active = 0,
    ios = 0,
    android = 0,
    builds = 0,
    operations = 0,
    failed = 0;
  for (const app of apps) {
    const sum = totals(app, start);
    if (sum.builds + sum.operations > 0) active++;
    ios += sum.ios;
    android += sum.android;
    builds += sum.builds;
    operations += sum.operations;
    failed += sum.failed;
    for (const count of app.summary?.daily ?? []) {
      const row = days[count.day - start];
      if (row) row.builds += count.builds;
    }
  }
  return (
    <section aria-label="Workspace activity" className="grid min-w-0 gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Metric
          icon={FolderOpen}
          label="Active projects"
          value={active + " / " + apps.length}
        >
          With builds or operations
        </Metric>
        <Metric icon={Boxes} label="Builds" value={builds}>
          {ios} iOS · {android} Android
          {builds > ios + android
            ? " · " + (builds - ios - android) + " other"
            : ""}
        </Metric>
        <Metric icon={Activity} label="Operations" value={operations}>
          {failed ? (
            <span className="font-medium text-destructive">
              {failed} failed
            </span>
          ) : operations ? (
            "No failures recorded"
          ) : (
            "No operations recorded"
          )}
        </Metric>
      </div>
      {builds > 0 && (
        <Card className="min-w-0 p-4 shadow-xs [&_[role=slider]]:h-36">
          <ActivityChart key={period} data={days} buildsOnly />
        </Card>
      )}
    </section>
  );
}

function latest(app: App) {
  const info = app.summary;
  if (!info || !lastEvent(app)) return "No activity yet";
  if ((info.latestOperation ?? 0) > (info.latestBuild ?? 0))
    return [info.latestAction, info.latestState].filter(Boolean).join(" · ");
  const platform = info.latestPlatform;
  return [
    platform === "ios" ? "iOS" : platform === "android" ? "Android" : platform,
    info.latestVersion,
  ]
    .filter(Boolean)
    .join(" ");
}

type Props = {
  registry: Registry;
  pinned?: string;
  pin: (id: string) => void;
  select: (app: App) => void;
  create: () => void;
  busy: boolean;
};
export function ProjectDirectory({
  registry,
  pinned,
  pin,
  select,
  create,
  busy,
}: Props) {
  const { organization, canCreate, apps, pending, today } = registry;
  const preference = JSON.stringify([
    "hu.project.view",
    registry.userId,
    registry.accountId,
  ]);
  const [grid, setGrid] = useState(() => {
    try {
      return localStorage.getItem(preference) === "grid";
    } catch {
      return false;
    }
  });
  const [query, setQuery] = useState("");
  const [period, setPeriod] = useState("30");
  const [order, setOrder] = useState("recent");
  const hasSummary =
    today !== undefined && apps.length > 0 && apps.every((a) => a.summary);
  const visible = apps
    .filter((app) =>
      (app.name + " " + app.slug)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(b.id === pinned) - Number(a.id === pinned) ||
        (order === "recent" ? lastEvent(b) - lastEvent(a) : 0) ||
        a.name.localeCompare(b.name),
    );
  return (
    <section aria-label="Available projects" className="grid min-w-0 gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto min-w-0 truncate text-xl font-semibold tracking-tight">
          {organization}
        </h2>
        {hasSummary && (
          <Select
            value={period}
            onValueChange={(v) => {
              if (v) setPeriod(v);
            }}
            items={{
              "7": "Last 7 days",
              "30": "Last 30 days",
              "90": "Last 90 days",
            }}
          >
            <SelectTrigger aria-label="Activity period" className="h-9 bg-card">
              <CalendarDays />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {["7", "30", "90"].map((n) => (
                  <SelectItem key={n} value={n}>
                    Last {n} days
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        )}
        {canCreate && (
          <Button className="h-9" disabled={busy} onClick={create}>
            <Plus />
            New project
          </Button>
        )}
      </div>
      {hasSummary && (
        <Overview apps={apps} today={today} period={Number(period)} />
      )}
      {apps.length > 0 ? (
        <div className="grid min-w-0 gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="mr-auto flex items-center gap-2 text-base font-semibold">
              Projects <Badge variant="muted">{apps.length}</Badge>
            </h3>
            <InputGroup className="h-9 bg-card max-md:order-last md:w-60">
              <InputGroupInput
                type="search"
                aria-label="Filter projects"
                placeholder="Find a project…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <InputGroupAddon>
                <Search />
              </InputGroupAddon>
            </InputGroup>
            {hasSummary && (
              <Select
                value={order}
                onValueChange={(v) => {
                  if (v) setOrder(v);
                }}
                items={{ recent: "Recent activity", name: "Name" }}
              >
                <SelectTrigger
                  aria-label="Sort projects"
                  className="h-9 bg-card"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="recent">Recent activity</SelectItem>
                    <SelectItem value="name">Name</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            )}
            <ToggleGroup
              aria-label="Project layout"
              value={[grid ? "grid" : "list"]}
              spacing={0}
              variant="outline"
              className="bg-card"
              onValueChange={([next]) => {
                if (!next) return;
                setGrid(next === "grid");
                try {
                  localStorage.setItem(preference, next);
                } catch {
                  /* The view still works without storage. */
                }
              }}
            >
              <ToggleGroupItem
                value="list"
                aria-label="List view"
                title="List view"
                className="size-9 aria-pressed:bg-accent aria-pressed:text-primary"
              >
                <List />
              </ToggleGroupItem>
              <ToggleGroupItem
                value="grid"
                aria-label="Grid view"
                title="Grid view"
                className="size-9 aria-pressed:bg-accent aria-pressed:text-primary"
              >
                <LayoutGrid />
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
          {!visible.length ? (
            <Card
              role="status"
              className="p-6 text-center text-muted-foreground"
            >
              No matching projects.
            </Card>
          ) : (
            <ul
              aria-label="Projects"
              className={cn(
                "min-w-0",
                grid
                  ? "grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
                  : "divide-y overflow-hidden rounded-xl border bg-card shadow-xs",
              )}
            >
              {visible.map((app) => {
                const time = lastEvent(app);
                const counts = totals(app, (today ?? 0) - Number(period) + 1);
                return (
                  <li
                    key={app.id}
                    className={cn(
                      "group relative min-w-0 transition-colors hover:bg-muted/60 focus-within:bg-muted/60",
                      grid && "rounded-xl border bg-card shadow-xs",
                    )}
                  >
                    <Button
                      variant="ghost"
                      type="button"
                      disabled={busy}
                      aria-label={"Open " + app.name}
                      onClick={() => select(app)}
                      className={cn(
                        "h-auto w-full min-w-0 justify-start gap-3 rounded-none p-4 pr-14 text-left font-normal hover:bg-transparent focus-visible:ring-inset",
                        grid
                          ? "grid grid-cols-[auto_minmax(0,1fr)] rounded-xl"
                          : "flex",
                      )}
                    >
                      <ProjectMark app={app} large />
                      <span className="grid min-w-0 flex-1 gap-1">
                        <span className="truncate text-sm font-semibold">
                          {app.name}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">
                          {hasSummary
                            ? counts.builds +
                              " " +
                              (counts.builds === 1 ? "build" : "builds") +
                              " · " +
                              counts.operations +
                              " " +
                              (counts.operations === 1
                                ? "operation"
                                : "operations")
                            : app.slug}
                        </span>
                      </span>
                      {hasSummary && (
                        <span
                          className={cn(
                            "grid min-w-0 gap-1 text-xs",
                            grid
                              ? "col-span-2 mt-1 border-t pt-3"
                              : "max-w-[44%] text-right",
                          )}
                        >
                          <span className="truncate font-medium first-letter:uppercase">
                            {latest(app)}
                          </span>
                          {time > 0 && (
                            <time
                              className="truncate text-muted-foreground"
                              dateTime={new Date(time).toISOString()}
                            >
                              {dateFormat.format(time)}
                            </time>
                          )}
                        </span>
                      )}
                      {!grid && (
                        <ChevronRight
                          className="text-muted-foreground max-sm:hidden"
                          aria-hidden
                        />
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className={cn(
                        "absolute right-2 size-9",
                        grid ? "top-3" : "top-1/2 -translate-y-1/2",
                        app.id === pinned
                          ? "text-primary"
                          : "text-muted-foreground",
                      )}
                      aria-pressed={pinned === app.id}
                      title={
                        pinned === app.id ? "Unpin project" : "Pin project"
                      }
                      aria-label={
                        (app.id === pinned ? "Unpin " : "Pin ") + app.name
                      }
                      onClick={() => pin(app.id)}
                    >
                      <Pin
                        className={cn(app.id === pinned && "fill-current")}
                      />
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : (
        pending.length === 0 && (
          <Card className="p-6 text-center text-muted-foreground">
            {canCreate
              ? "Create your first project to connect an app."
              : "Ask an admin to invite you to a project."}
          </Card>
        )
      )}
    </section>
  );
}
