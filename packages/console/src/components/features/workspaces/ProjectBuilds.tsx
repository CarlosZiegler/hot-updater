import {
  Boxes,
  Database,
  History,
  Layers,
  Smartphone,
  TrendingUp,
} from "lucide-react";

import { ActivityChart } from "@/components/features/overview/ActivityChart";
import { Badge } from "@/components/ui/badge";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
} from "@/components/ui/empty";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import { Metric, Panel } from "./WorkspaceUI";

export type Build = {
  platform: string;
  version: string;
  source: string;
  created: number;
  cache: string | null;
  channel: string;
};
const day = 86400000;
export function buildDays(builds: Build[]) {
  if (!builds.length) return [];
  const end = Math.floor(builds[0].created / day);
  const start = Math.max(
    end - 13,
    Math.floor(builds[builds.length - 1].created / day),
  );
  const rows = Array.from({ length: end - start + 1 }, (_, i) => ({
    date: new Date((start + i) * day),
    builds: 0,
    submissions: 0,
  }));
  for (const build of builds) {
    const row = rows[Math.floor(build.created / day) - start];
    if (row) row.builds++;
  }
  return rows;
}

export function ProjectBuilds({ builds }: { builds: Build[] }) {
  if (!builds.length)
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyTitle>No builds recorded for this project.</EmptyTitle>
          <EmptyDescription>
            Link your project from CLI to start reporting builds.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  const ios = builds.filter((b) => b.platform.toLowerCase() === "ios").length;
  const android = builds.filter(
    (b) => b.platform.toLowerCase() === "android",
  ).length;
  const hits = builds.filter((b) => b.cache?.toLowerCase() === "hit").length;
  const reported =
    hits + builds.filter((b) => b.cache?.toLowerCase() === "miss").length;
  const days = buildDays(builds);
  const channels = Array.from(new Set(builds.map((b) => b.channel)));
  return (
    <>
      <div className="grid gap-2 sm:grid-cols-3 sm:gap-4">
        <Metric label="Recent builds" icon={Boxes} value={builds.length}>
          <Layers className="size-3.5" aria-hidden />
          {channels.length} {channels.length === 1 ? "channel" : "channels"}
        </Metric>
        <Metric label="Platforms" icon={Smartphone} value={ios + " iOS"}>
          <Progress
            value={(100 * ios) / builds.length}
            aria-label="iOS share"
          />
          {android} Android
          {builds.length > ios + android
            ? " · " + (builds.length - ios - android) + " other"
            : ""}
        </Metric>
        <Metric
          label="Cache hit rate"
          icon={Database}
          value={reported ? Math.round((100 * hits) / reported) + "%" : "—"}
        >
          {reported ? (
            <>
              <Progress
                value={(100 * hits) / reported}
                aria-label="Cache hit rate"
              />
              {hits} hits in {reported} reported builds
            </>
          ) : (
            "No cache data reported"
          )}
        </Metric>
      </div>
      {days.length > 1 && (
        <Panel
          icon={TrendingUp}
          title="Build activity"
          description="Daily counts from the recent builds below, up to 14 days ending with the latest build."
        >
          <ActivityChart data={days} buildsOnly />
        </Panel>
      )}
      <Panel
        title="Build history"
        icon={History}
        action={<Badge variant="outline">{builds.length} most recent</Badge>}
      >
        <Table
          aria-label="Build history"
          className="whitespace-nowrap text-sm tabular-nums"
        >
          <TableHeader>
            <TableRow>
              {[
                "Version",
                "Platform",
                "Channel",
                "Source",
                "Cache",
                "Created",
              ].map((v) => (
                <TableHead key={v}>{v}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {builds.map((b, i) => (
              <TableRow key={b.created + "-" + i}>
                <TableCell className="py-3 font-medium">{b.version}</TableCell>
                <TableCell>
                  {b.platform === "ios"
                    ? "iOS"
                    : b.platform === "android"
                      ? "Android"
                      : b.platform}
                </TableCell>
                <TableCell>
                  <Badge
                    variant={b.channel === "production" ? "success" : "muted"}
                  >
                    {b.channel}
                  </Badge>
                </TableCell>
                <TableCell>{b.source}</TableCell>
                <TableCell>
                  {b.cache ? (
                    <Badge
                      variant={
                        b.cache.toLowerCase() === "hit" ? "success" : "muted"
                      }
                    >
                      {b.cache}
                    </Badge>
                  ) : (
                    <span className="text-muted-foreground">Not reported</span>
                  )}
                </TableCell>
                <TableCell>
                  <time dateTime={new Date(b.created).toISOString()}>
                    {new Date(b.created).toLocaleString()}
                  </time>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Panel>
    </>
  );
}
