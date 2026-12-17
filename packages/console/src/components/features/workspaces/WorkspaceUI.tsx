import { Check, Copy, type LucideIcon } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsMobile } from "@/hooks/use-mobile";

export function CopyField({
  label,
  value,
  secret,
  multiline,
  copyLabel,
}: {
  label: string;
  value: string;
  secret?: boolean;
  multiline?: boolean;
  copyLabel?: string;
}) {
  const id = useId();
  const mobile = useIsMobile();
  const wrap = !secret && mobile && value.length > 22;
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timeout = window.setTimeout(() => setCopied(false), 1800);
    return () => window.clearTimeout(timeout);
  }, [copied]);
  const name = copyLabel ?? "Copy " + label;
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(label + " copied.");
    } catch {
      const field = document.getElementById(id);
      if (
        field instanceof HTMLInputElement ||
        field instanceof HTMLTextAreaElement
      ) {
        field.focus();
        field.select();
      }
      toast.error("Clipboard unavailable. Copy the selected text manually.");
    }
  }
  const props = {
    id,
    readOnly: true,
    value,
    autoComplete: "off",
    spellCheck: false,
    onFocus: (
      event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => event.target.select(),
  };
  return (
    <Field className="min-w-0 gap-2">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <InputGroup
        className={multiline || wrap ? "items-start" : "h-10 max-sm:h-12"}
      >
        {multiline || wrap ? (
          <InputGroupTextarea
            {...props}
            className={
              multiline
                ? "min-h-28 resize-y font-mono text-xs leading-5"
                : "min-h-12 font-mono max-md:text-sm leading-5 [overflow-wrap:anywhere]"
            }
            rows={
              multiline
                ? value.split("\n").length
                : Math.max(2, Math.ceil(value.length / 26))
            }
          />
        ) : (
          <InputGroupInput
            {...props}
            className="font-mono text-xs max-md:text-sm"
            type={secret ? "password" : "text"}
          />
        )}
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            type="button"
            aria-label={name}
            title={copied ? "Copied" : name}
            size="icon-sm"
            className="max-sm:size-11"
            onClick={() => void copy()}
          >
            {copied ? <Check /> : <Copy />}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </Field>
  );
}

export type Confirmation = {
  title: string;
  description: string;
  action: () => void;
  destructive?: boolean;
};
export function ConfirmAction({
  request,
  close,
}: {
  request?: Confirmation;
  close: () => void;
}) {
  return (
    <AlertDialog
      open={!!request}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{request?.title}</AlertDialogTitle>
          <AlertDialogDescription>
            {request?.description}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant={request?.destructive ? "destructive" : "default"}
            onClick={() => {
              close();
              request?.action();
            }}
          >
            {request?.title}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function Panel({
  title,
  icon: Icon,
  description,
  action,
  children,
}: {
  title: string;
  icon: LucideIcon;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="min-w-0 shadow-xs">
      <CardHeader className="flex-row flex-wrap items-center gap-3 p-4 sm:p-5">
        <span
          className="grid size-9 shrink-0 place-items-center rounded-lg border bg-muted"
          aria-hidden
        >
          <Icon className="size-4" />
        </span>
        <div className="grid min-w-0 flex-1 gap-1">
          <CardTitle>
            <h2 className="leading-5">{title}</h2>
          </CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
        {action}
      </CardHeader>
      <CardContent className="flex min-w-0 flex-col gap-4 px-4 pb-4 sm:px-5 sm:pb-5">
        {children}
      </CardContent>
    </Card>
  );
}

export function WorkspaceSkeleton({
  label,
  summary = false,
  split = false,
}: {
  label: string;
  summary?: boolean;
  split?: boolean;
}) {
  return (
    <div role="status" className="grid gap-4">
      <span className="sr-only">{label}</span>
      {summary && (
        <div className="grid gap-2 sm:grid-cols-3 sm:gap-4">
          {["first", "second", "third"].map((k) => (
            <Card key={k} className="shadow-xs">
              <CardContent className="grid gap-4 p-5 max-sm:grid-cols-2 max-sm:p-3">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-7 w-20" />
                <Skeleton className="h-2 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      <div
        className={
          split ? "grid grid-cols-1 gap-4 xl:grid-cols-2" : "grid grid-cols-1"
        }
      >
        {(split ? ["left", "right"] : ["full"]).map((id) => (
          <Card key={id} className="shadow-xs">
            <CardHeader className="p-5">
              <Skeleton className="h-5 w-36" />
            </CardHeader>
            <CardContent className="grid gap-5 p-5 pt-0">
              {["w-1/2", "w-2/3", "w-1/3", "w-2/5"].map((size) => (
                <div key={size} className="flex items-center gap-3">
                  <Skeleton className="size-8" />
                  <Skeleton className={"h-4 " + size} />
                  <Skeleton className="ml-auto h-6 w-20" />
                </div>
              ))}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function WorkspaceError({
  message,
  retry,
}: {
  message: string;
  retry: () => void;
}) {
  return (
    <Alert variant="destructive">
      <AlertTitle>{message}</AlertTitle>
      <AlertDescription>
        <Button variant="outline" onClick={retry}>
          Retry
        </Button>
      </AlertDescription>
    </Alert>
  );
}

export function Metric({
  icon: Icon,
  label,
  value,
  children,
}: {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="flex min-w-0 flex-col shadow-xs max-sm:grid max-sm:grid-cols-[1fr_auto] max-sm:items-center max-sm:p-3">
      <CardHeader className="flex-row items-center gap-2 p-4 pb-0 max-sm:p-0">
        <span
          className="grid size-8 shrink-0 place-items-center rounded-lg border bg-muted"
          aria-hidden
        >
          <Icon className="size-4" />
        </span>
        <CardTitle className="leading-5">{label}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col justify-between gap-2 p-4 pt-3 max-sm:contents">
        <div className="text-2xl max-sm:text-lg font-semibold tracking-tight tabular-nums">
          {value}
        </div>
        <div className="flex flex-wrap items-center gap-2 max-sm:col-span-2 max-sm:mt-1 max-sm:pl-10 text-xs leading-5 text-muted-foreground">
          {children}
        </div>
      </CardContent>
    </Card>
  );
}
