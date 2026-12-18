import { Layers } from "lucide-react";
import { useState } from "react";

import { cn } from "@/lib/utils";

import type { App } from "./apps";

const tones = [
  "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200",
  "bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200",
  "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  "bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200",
];

export function ProjectMark({
  app,
  large = false,
}: {
  app?: App;
  large?: boolean;
}) {
  const [failed, setFailed] = useState<string>();
  const icon = app?.summary?.icon;
  const image =
    icon &&
    icon !== failed &&
    icon.length <= 24576 &&
    /^iVBORw0KGgo[a-zA-Z0-9+/]+=*$/.test(icon);
  const tone =
    app?.slug.split("").reduce((n, c) => n + c.charCodeAt(0), 0) ?? 0;
  return (
    <span
      aria-hidden
      className={cn(
        "relative grid shrink-0 place-items-center overflow-hidden font-semibold ring-1 ring-foreground/10 ring-inset",
        large ? "size-11 rounded-xl text-lg" : "size-6 rounded-md text-xs",
        !app || image ? "bg-background" : tones[tone % tones.length],
      )}
    >
      {image ? (
        <img
          className="size-full object-cover"
          alt=""
          src={"data:image/png;base64," + icon}
          onError={() => setFailed(icon)}
        />
      ) : app ? (
        Array.from(app.name)[0]?.toUpperCase()
      ) : (
        <Layers className="size-4" />
      )}
    </span>
  );
}
