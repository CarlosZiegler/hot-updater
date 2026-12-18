import {
  CircleCheck,
  CircleDashed,
  CircleAlert,
  Upload,
  Send,
  Store,
} from "lucide-react";

import { Alert, AlertTitle } from "@/components/ui/alert";
import type { AppleRelease } from "@/lib/apple-release";

const deliveryLabels = {
  valid: "Processed",
  empty: "Waiting for file",
  pending: "Upload pending",
  processing: "Processing",
  failed: "Upload failed",
  missing: "No upload found",
  expired: "Expired",
  received: "File received",
  unknown: "Check upload",
} satisfies Record<AppleRelease["delivery"], string>;

const selectionLabels = {
  none: "No build selected",
  other: "Another build selected",
  selected: "Build selected",
  unknown: "Selection unknown",
} satisfies Record<AppleRelease["selection"], string>;

function nextStep(release: AppleRelease) {
  switch (release.delivery) {
    case "empty":
      return "Apple has an upload record with no files. Check the original upload before retrying.";
    case "pending":
      return "Check the transfer in App Store Connect before starting another upload.";
    case "processing":
    case "received":
      return "Wait for Apple to finish processing before distributing this build.";
    case "failed":
      return "Review Apple's processing errors before uploading again.";
    case "expired":
      return "This build has expired. Use a newer build for testing.";
    case "missing":
      return "Upload the signed build to make it available for testing.";
    case "unknown":
      return "Check the upload history in App Store Connect.";
    case "valid":
      if (release.activeInternalBuild !== release.build)
        return "Check internal testing access for this build in TestFlight.";
      if (
        release.selection === "none" &&
        release.storeState === "PREPARE_FOR_SUBMISSION"
      )
        return "Internal testing can continue. Select a build in App Store Connect before submitting for review.";
      return null;
  }
}

export function AppleReleaseStatus({ release }: { release: AppleRelease }) {
  const {
    checkedAt,
    version,
    build,
    activeInternalBuild,
    delivery,
    storeState,
    selection,
  } = release;
  const date = new Date(checkedAt).toISOString();
  const stale = Date.now() - checkedAt > 30 * 60_000;
  const advice = stale ? null : nextStep(release);
  const items = [
    {
      label: "Apple upload",
      icon: Upload,
      value: deliveryLabels[delivery],
      detail: "Build " + build,
      tone:
        delivery === "valid"
          ? "ok"
          : ["empty", "expired", "failed", "unknown"].includes(delivery)
            ? "warning"
            : "neutral",
    },
    {
      label: "TestFlight",
      icon: Send,
      value: activeInternalBuild ? "Internal testing" : "Access unconfirmed",
      detail: activeInternalBuild
        ? "Build " + activeInternalBuild
        : "No active build verified",
      tone: activeInternalBuild ? "ok" : "neutral",
    },
    {
      label: "App Store",
      icon: Store,
      value:
        storeState === "PREPARE_FOR_SUBMISSION"
          ? "Draft"
          : storeState
            ? storeState[0] +
              storeState.slice(1).toLowerCase().replaceAll("_", " ")
            : "Status unavailable",
      detail:
        selection === "selected"
          ? "Build " + build + " selected"
          : selectionLabels[selection],
      tone: "neutral",
    },
  ];
  return (
    <section
      aria-label="Apple release"
      className="overflow-hidden rounded-xl border bg-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3 sm:px-6">
        <h3 className="text-sm font-semibold">
          {release.app && release.app + " · "}iOS {version}
        </h3>
        <time
          dateTime={date}
          className="text-xs tabular-nums text-muted-foreground"
        >
          Apple data · {date.slice(0, 10)} {date.slice(11, 16)} UTC
        </time>
      </div>
      {stale && (
        <Alert className="rounded-none border-x-0 border-t-0 bg-muted/40 px-4 py-3 sm:px-6">
          <CircleAlert className="text-warning" />
          <AlertTitle>
            Last checked over 30 minutes ago. Verify the current status in App
            Store Connect.
          </AlertTitle>
        </Alert>
      )}
      <dl className="grid divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {items.map(({ label, icon: Icon, value, detail, tone }) => {
          const State =
            tone === "ok"
              ? CircleCheck
              : tone === "warning"
                ? CircleAlert
                : CircleDashed;
          return (
            <div
              key={label}
              className="flex items-center justify-between gap-2 px-4 py-3 sm:block sm:px-6 sm:py-4"
            >
              <dt className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <Icon aria-hidden className="size-4" />
                {label}
              </dt>
              <dd className="text-right sm:mt-2 sm:text-left">
                <div className="flex items-center justify-end gap-1.5 text-sm font-semibold sm:justify-start">
                  <State
                    aria-hidden
                    className={
                      tone === "ok"
                        ? "size-4 text-success"
                        : tone === "warning"
                          ? "size-4 text-warning"
                          : "size-4 text-muted-foreground"
                    }
                  />
                  {value}
                </div>
                <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                  {detail}
                </p>
              </dd>
            </div>
          );
        })}
      </dl>
      {advice && (
        <p className="border-t bg-muted/30 px-4 py-3 text-xs leading-relaxed sm:px-6">
          {advice}
        </p>
      )}
    </section>
  );
}
