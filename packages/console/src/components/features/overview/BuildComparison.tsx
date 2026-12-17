import { useState } from "react";

import { HashValueDisplay } from "@/components/HashValueDisplay";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { OverviewBuild } from "@/lib/build-overview";
import { platformLabel } from "@/lib/native-builds";

function ComparisonHash({ hash }: { hash: string | null }) {
  return hash ? (
    <HashValueDisplay value={hash} />
  ) : (
    <span className="text-muted-foreground">Not recorded</span>
  );
}

function BuildPicker({
  label,
  rows,
  value,
  onChange,
}: {
  label: string;
  rows: OverviewBuild[];
  value: string;
  onChange: (id: string) => void;
}) {
  const items = rows.map((row) => ({
    value: row.id,
    label: `${platformLabel(row.platform)} · ${row.version ?? row.artifact} · ${row.channel}`,
  }));
  return (
    <Select
      items={items}
      value={value}
      onValueChange={(next) => {
        if (next) onChange(next);
      }}
    >
      <SelectTrigger
        aria-label={label}
        className="w-full min-w-0 max-md:data-[size=default]:h-11"
      >
        <SelectValue className="truncate" />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

export function BuildComparison({ rows }: { rows: OverviewBuild[] }) {
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const candidates = rows.filter((row) =>
    rows.some(
      (other) => other.id !== row.id && other.platform === row.platform,
    ),
  );
  const a = candidates.find((row) => row.id === first) ?? candidates[0];
  const others = candidates.filter(
    (row) => row.platform === a?.platform && row.id !== a?.id,
  );
  const b = others.find((row) => row.id === second) ?? others[0];
  if (!a || !b)
    return (
      <p className="p-6 text-center text-muted-foreground">
        Select a period with at least two builds on the same platform.
      </p>
    );
  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <BuildPicker
          label="First build"
          rows={candidates}
          value={a.id}
          onChange={setFirst}
        />
        <BuildPicker
          label="Second build"
          rows={others}
          value={b.id}
          onChange={setSecond}
        />
      </div>
      {(["fingerprint", "key"] as const).map((field) => (
        <div key={field} className="flex flex-col gap-2">
          <p className="font-medium">
            {field === "key" ? "Build key" : "Fingerprint"} ·{" "}
            {!a[field] || !b[field]
              ? "Unknown"
              : a[field] === b[field]
                ? "Match"
                : "Different"}
          </p>
          <div className="grid grid-cols-2 gap-3">
            {[a, b].map((row) => (
              <div key={row.id} className="min-w-0">
                <ComparisonHash hash={row[field]} />
              </div>
            ))}
          </div>
        </div>
      ))}
      <p className="leading-relaxed text-muted-foreground">
        Fingerprints describe native compatibility. Build keys identify build
        inputs. Matching keys alone cannot confirm a cache hit.
      </p>
    </div>
  );
}
