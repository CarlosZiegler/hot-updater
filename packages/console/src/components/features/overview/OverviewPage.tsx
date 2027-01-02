import { Link } from "@tanstack/react-router";
import {
  ChevronRight,
  HardDrive,
  LayoutDashboard,
  RefreshCw,
  Send,
} from "lucide-react";

import { ChannelBadge } from "@/components/ChannelBadge";
import { SandboxBadge } from "@/components/features/native-builds/SandboxBadge";
import { storeTrackLabels } from "@/components/features/native-builds/StoreSubmission";
import { WorkspaceSkeleton } from "@/components/features/workspaces/WorkspaceUI";
import { PlatformLabel } from "@/components/PlatformIcon";
import { RelativeTime } from "@/components/RelativeTime";
import { Button } from "@/components/ui/button";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useBuildOverviewQuery } from "@/lib/api";
import {
  buildActivity,
  OVERVIEW_BUILD_LIMIT,
  type OverviewBuild,
  type OverviewPeriod,
  overviewPeriods,
  type OverviewPlatform,
  overviewTruncated,
} from "@/lib/build-overview";
import { formatByteSize } from "@/lib/native-builds";

import { ActivityChart } from "./ActivityChart";
import { AppleReleaseStatus } from "./AppleReleaseStatus";
import { BuildComparison } from "./BuildComparison";

const periods = Object.keys(overviewPeriods) as OverviewPeriod[];
const platforms = [
  { value: "all", label: "All" },
  { value: "ios", label: "iOS" },
  { value: "android", label: "Android" },
] as const satisfies readonly {
  readonly value: OverviewPlatform;
  readonly label: string;
}[];

function History({
  rows,
  imported = false,
  submitted = false,
}: {
  rows: OverviewBuild[];
  imported?: boolean;
  submitted?: boolean;
}) {
  if (rows.length === 0)
    return (
      <p className="p-6 text-center text-muted-foreground">
        {submitted ? "No submissions recorded" : "No builds recorded"} in this
        period.
      </p>
    );
  return (
    <ul className="divide-y">
      {rows.map((row) => (
        <li key={row.id}>
          {imported ? (
            <div className="grid min-h-14 grid-cols-2 items-center gap-2 px-4 py-3 sm:grid-cols-5">
              <PlatformLabel platform={row.platform} />
              <span className="font-mono font-medium">{row.version}</span>
              <ChannelBadge
                channel={row.channel}
                className="max-w-full justify-self-start truncate"
              />
              <span>{row.artifact}</span>
              <time
                className="text-muted-foreground"
                dateTime={new Date(row.createdAtMs).toISOString()}
              >
                {new Date(row.createdAtMs).toISOString().slice(0, 10)}
              </time>
            </div>
          ) : (
            <Link
              className="grid min-h-14 grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-muted/50 sm:grid-cols-[100px_1fr_1fr_1fr_1fr_auto]"
              to="/native-builds/$buildId"
              params={{ buildId: row.id }}
              search={{}}
            >
              <PlatformLabel platform={row.platform} />
              <span className="truncate font-mono font-medium max-sm:text-right">
                {row.version ?? row.artifact}
              </span>
              <span className="flex min-w-0 items-center gap-1.5 justify-self-start">
                <ChannelBadge
                  channel={row.channel}
                  className="block max-w-full truncate"
                />
                <SandboxBadge build={{ is_sandbox: row.isSandbox }} />
              </span>
              <span className="truncate max-sm:text-right">
                {submitted && row.submittedTo
                  ? storeTrackLabels[row.submittedTo]
                  : row.artifact + " · " + formatByteSize(row.byteSize)}
              </span>
              <span className="text-muted-foreground sm:text-right">
                <RelativeTime
                  ms={
                    submitted
                      ? (row.submittedAtMs ?? row.createdAtMs)
                      : row.createdAtMs
                  }
                />
              </span>
              <ChevronRight
                className="size-3.5 justify-self-end text-muted-foreground"
                aria-hidden
              />
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

export function OverviewPage({
  onPeriodChange,
  onPlatformChange,
  period,
  platform,
}: {
  readonly period: OverviewPeriod;
  readonly platform: OverviewPlatform;
  readonly onPeriodChange: (period: OverviewPeriod) => void;
  readonly onPlatformChange: (platform: OverviewPlatform) => void;
}) {
  const query = useBuildOverviewQuery();
  const data = query.data;
  const { daily, builds, submissions } = buildActivity(data?.builds ?? [], {
    period,
    platform,
    nowMs: data?.nowMs ?? 0,
  });
  const ios = builds.filter((row) => row.platform === "ios").length;
  const flight = submissions.filter(
    (row) => row.submittedTo === "testflight",
  ).length;
  return (
    <div className="flex h-svh min-w-0 flex-col">
      <header className="flex min-h-12 shrink-0 items-center gap-2 border-b bg-card/70 px-4">
        <SidebarTrigger className="-ml-1 size-11 lg:size-7" />
        <LayoutDashboard aria-hidden className="size-4 text-muted-foreground" />
        <h1 className="text-sm font-medium">Overview</h1>
        <Button
          aria-label="Refresh overview"
          className="ml-auto size-11 sm:size-7"
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
          variant="ghost"
          size="icon-sm"
        >
          <RefreshCw />
        </Button>
      </header>
      <main className="flex-1 overflow-auto bg-muted/5">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 p-3 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold tracking-tight">
              Build activity
            </h2>
            <div className="flex flex-wrap gap-2">
              <div
                role="group"
                aria-label="Platform"
                className="flex rounded-lg border bg-card p-0.5"
              >
                {platforms.map(({ value, label }) => (
                  <Button
                    key={value}
                    variant={platform === value ? "secondary" : "ghost"}
                    className="max-md:h-11"
                    aria-pressed={platform === value}
                    onClick={() => onPlatformChange(value)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
              <div
                role="group"
                aria-label="Period"
                className="flex rounded-lg border bg-card p-0.5"
              >
                {periods.map((value) => (
                  <Button
                    key={value}
                    variant={period === value ? "secondary" : "ghost"}
                    className="max-md:h-11"
                    aria-label={overviewPeriods[value].name}
                    aria-pressed={period === value}
                    onClick={() => onPeriodChange(value)}
                  >
                    {value}
                  </Button>
                ))}
              </div>
            </div>
          </div>
          {query.isError ? (
            <div role="alert" className="rounded-xl border p-6 text-sm">
              Could not load build activity.{" "}
              <Button variant="outline" onClick={() => void query.refetch()}>
                Retry
              </Button>
            </div>
          ) : !data ? (
            <WorkspaceSkeleton summary label="Loading activity…" />
          ) : (
            <>
              {data.apple && platform !== "android" && (
                <AppleReleaseStatus release={data.apple} />
              )}
              {data.source && (
                <p className="rounded-lg border bg-muted/40 px-4 py-3 text-sm">
                  {data.source} snapshot ·{" "}
                  {new Date(data.nowMs).toISOString().slice(0, 10)} UTC ·{" "}
                  {data.builds.length} builds across all periods. Downloads and
                  submissions are disabled in this preview.
                </p>
              )}
              <section className="overflow-hidden rounded-xl border bg-card">
                <div
                  className={
                    data.source
                      ? "border-b"
                      : "grid grid-cols-2 divide-x border-b"
                  }
                >
                  <div className="p-4 sm:px-6">
                    <h3 className="flex items-center gap-2 text-xs text-muted-foreground">
                      <HardDrive className="size-4" />
                      Native builds
                    </h3>
                    <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 max-md:flex-col">
                      <strong className="text-2xl font-semibold tabular-nums">
                        {builds.length}
                      </strong>
                      <span className="text-xs text-muted-foreground">
                        {ios} iOS · {builds.length - ios} Android
                      </span>
                    </div>
                  </div>
                  {!data.source && (
                    <div className="p-4 sm:px-6">
                      <h3 className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Send className="size-4" />
                        Submissions
                      </h3>
                      <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1 max-md:flex-col">
                        <strong className="text-2xl font-semibold tabular-nums">
                          {submissions.length}
                        </strong>
                        <span className="text-xs text-muted-foreground">
                          {flight} TestFlight · {submissions.length - flight}{" "}
                          Play
                        </span>
                      </div>
                    </div>
                  )}
                </div>
                <div className="p-4 sm:px-6">
                  {builds.length + submissions.length ? (
                    <ActivityChart data={daily} buildsOnly={!!data.source} />
                  ) : (
                    <p className="py-12 text-center text-sm text-muted-foreground">
                      No activity for these filters.
                    </p>
                  )}
                  <p className="mt-3 text-xs text-muted-foreground">
                    {data.source ? (
                      "UTC · Period ends on the snapshot date."
                    ) : (
                      <>
                        UTC ·{" "}
                        {overviewTruncated(data, period, data.nowMs)
                          ? `Limited to the latest ${OVERVIEW_BUILD_LIMIT} builds across all platforms.`
                          : "All channels."}{" "}
                        Submissions use the recorded submission date.
                      </>
                    )}
                  </p>
                </div>
              </section>
              <Tabs
                defaultValue="builds"
                className="gap-0 rounded-xl border bg-card"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
                  <TabsList
                    variant="line"
                    className="max-sm:w-full max-md:min-h-11"
                    aria-label="History"
                  >
                    <TabsTrigger value="builds" className="max-md:min-h-11">
                      Builds ({builds.length})
                    </TabsTrigger>
                    {!data.source && (
                      <TabsTrigger
                        value="submitted"
                        className="max-md:min-h-11"
                      >
                        Submissions ({submissions.length})
                      </TabsTrigger>
                    )}
                    <TabsTrigger value="compare" className="max-md:min-h-11">
                      Compare
                    </TabsTrigger>
                  </TabsList>
                  {!data.source && (
                    <Link
                      to="/native-builds"
                      search={{}}
                      className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground max-sm:hidden max-md:min-h-11"
                    >
                      Native builds
                      <ChevronRight className="size-3.5" />
                    </Link>
                  )}
                </div>
                <TabsContent value="compare">
                  <BuildComparison
                    builds={builds}
                    hasAnyBuilds={data.builds.length > 0}
                  />
                </TabsContent>
                <TabsContent value="builds">
                  <History rows={builds} imported={!!data.source} />
                </TabsContent>
                <TabsContent value="submitted">
                  <p className="border-b px-4 py-3 text-muted-foreground">
                    A submission records an upload. Check the store for review
                    and tester availability.
                  </p>
                  <History rows={submissions} submitted />
                </TabsContent>
              </Tabs>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
