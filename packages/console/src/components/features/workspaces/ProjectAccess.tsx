import { Link2, UserPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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

import {
  type App,
  type AppAction,
  type AppMember,
  type Role,
  inviteUrl,
  roles,
} from "./apps";

type Edit =
  | { kind: "invite" }
  | { kind: "role" | "revoke"; member: AppMember }
  | { kind: "cancel"; invitation: App["invitations"][number] };

const titles = {
  invite: "Invite someone",
  role: "Change role",
  revoke: "Remove access",
  cancel: "Cancel invitation",
};

function EditAccess({
  app,
  edit,
  close,
  save,
  pending,
  error,
}: {
  app: App;
  edit: Edit;
  close: () => void;
  save: (action: AppAction, done: () => void) => void;
  pending: boolean;
  error?: string;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>(
    edit.kind === "role" ? edit.member.role : "viewer",
  );
  const submit = () => {
    switch (edit.kind) {
      case "invite":
        return save(
          { action: "invite", appId: app.id, email: email.trim(), role },
          close,
        );
      case "role":
        return save(
          { action: "role", appId: app.id, userId: edit.member.userId, role },
          close,
        );
      case "revoke":
        return save(
          { action: "revoke", appId: app.id, userId: edit.member.userId },
          close,
        );
      case "cancel":
        return save(
          { action: "cancel", invitationId: edit.invitation.id },
          close,
        );
    }
  };
  const destructive = edit.kind === "revoke" || edit.kind === "cancel";
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) close();
      }}
    >
      <DialogContent showCloseButton={!pending}>
        <DialogHeader>
          <DialogTitle>{titles[edit.kind]}</DialogTitle>
          <DialogDescription className="break-words">
            {edit.kind === "invite"
              ? `Create a private link to share with one person. They must sign in with this email to join ${app.name}.`
              : edit.kind === "cancel"
                ? `The invitation link for ${edit.invitation.email} will stop working for ${app.name}.`
                : edit.kind === "revoke"
                  ? `${edit.member.email} will lose access to ${app.name}. Their other projects won't change.`
                  : `Update permissions for ${edit.member.email} in ${app.name} only.`}
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!pending) submit();
          }}
        >
          {edit.kind === "invite" && (
            <Field>
              <FieldLabel htmlFor="invite-email">Email address</FieldLabel>
              <Input
                id="invite-email"
                type="email"
                placeholder="name@example.com"
                autoComplete="off"
                required
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
          )}
          {!destructive && (
            <Field>
              <FieldLabel htmlFor="project-role">Project role</FieldLabel>
              <Select
                value={role}
                onValueChange={(value) => {
                  if (value) setRole(value);
                }}
              >
                <SelectTrigger
                  id="project-role"
                  aria-label="Project role"
                  className="w-full max-lg:data-[size=default]:h-11"
                >
                  <SelectValue>{roles[role].label}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {Object.entries(roles).map(([key, item]) => (
                      <SelectItem
                        className="max-lg:min-h-11"
                        key={key}
                        value={key}
                      >
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <p className="text-muted-foreground" aria-live="polite">
                {roles[role].scope}
              </p>
            </Field>
          )}
          {(edit.kind === "role" || edit.kind === "revoke") &&
            edit.member.role === "admin" &&
            (edit.kind === "revoke" || role !== "admin") && (
              <p role="status">
                This will also cancel pending invitations sent by this admin for{" "}
                {app.name}.
              </p>
            )}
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
              Go back
            </Button>
            <Button
              type="submit"
              variant={destructive ? "destructive" : "default"}
              disabled={
                pending ||
                (edit.kind === "invite" && !email.trim()) ||
                (edit.kind === "role" && role === edit.member.role)
              }
            >
              {pending
                ? "Saving…"
                : edit.kind === "invite"
                  ? "Create invitation"
                  : titles[edit.kind]}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ProjectAccess({
  accountId,
  app,
  userId,
  pending,
  save,
  error,
  reset,
}: {
  app: App;
  accountId?: string;
  userId: string;
  pending: boolean;
  save: (action: AppAction, done: () => void) => void;
  error?: string;
  reset: () => void;
}) {
  const [edit, setEdit] = useState<Edit | null>(null);
  const [manualLink, setManualLink] = useState<string>();
  const close = () => {
    setEdit(null);
    reset();
  };
  const copy = async (id: string) => {
    try {
      await navigator.clipboard.writeText(inviteUrl(id, accountId));
      setManualLink(undefined);
      toast.success("Invitation link copied. Share it privately.");
    } catch {
      setManualLink(id);
      toast.error("Clipboard unavailable. Select the link below to copy it.");
    }
  };

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 p-4 sm:p-6">
        <h3 className="text-sm font-semibold">Project access</h3>
        <Button
          className="max-lg:h-11"
          disabled={pending}
          variant="outline"
          onClick={() => setEdit({ kind: "invite" })}
        >
          <UserPlus data-icon="inline-start" /> Invite member
        </Button>
      </CardHeader>
      <CardContent className="px-4 pb-4 sm:px-6 sm:pb-6">
        {app.invitations.length > 0 && (
          <section className="mb-4 border-b pb-3">
            <h4 className="text-xs font-medium text-muted-foreground">
              Pending invitations
            </h4>
            <ul className="divide-y">
              {app.invitations.map((invite) => (
                <li
                  key={invite.id}
                  className="flex flex-wrap items-center gap-2 py-3"
                >
                  <div className="min-w-0 flex-1 basis-48">
                    <p
                      id={`email-${invite.id}`}
                      className="break-all font-medium"
                    >
                      {invite.email}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {roles[invite.role].label} · Expires{" "}
                      {new Date(invite.expiresAt).toLocaleDateString("en", {
                        dateStyle: "medium",
                      })}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    className="max-lg:h-11"
                    disabled={pending}
                    aria-describedby={`email-${invite.id}`}
                    onClick={() => void copy(invite.id)}
                  >
                    <Link2 data-icon="inline-start" /> Copy link
                  </Button>
                  <Button
                    variant="ghost"
                    className="max-lg:h-11"
                    disabled={pending}
                    aria-describedby={`email-${invite.id}`}
                    onClick={() =>
                      setEdit({ kind: "cancel", invitation: invite })
                    }
                  >
                    Cancel invitation
                  </Button>
                  {manualLink === invite.id && (
                    <Input
                      className="basis-full font-mono"
                      aria-label={`Invitation link for ${invite.email}`}
                      readOnly
                      value={inviteUrl(invite.id, accountId)}
                      onFocus={(event) => event.target.select()}
                    />
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        <h4 className="text-xs font-medium text-muted-foreground">
          Members ({app.members.length})
        </h4>
        <ul className="divide-y">
          {app.members.map((member) => (
            <li
              key={member.userId}
              className="flex flex-wrap items-center gap-2 py-3 last:pb-0"
            >
              <div
                id={`member-${member.userId}`}
                className="min-w-0 flex-1 basis-48"
              >
                <p className="break-words font-medium">
                  {member.name || member.email}
                  {member.userId === userId && " (you)"}
                </p>
                {member.name && (
                  <p className="break-all text-xs text-muted-foreground">
                    {member.email}
                  </p>
                )}
              </div>
              <span className="text-xs text-muted-foreground">
                {member.inherited
                  ? "Organization admin"
                  : roles[member.role].label}
              </span>
              {member.userId !== userId && !member.inherited && (
                <div className="flex flex-wrap gap-1">
                  <Button
                    variant="outline"
                    className="max-lg:h-11"
                    disabled={pending}
                    aria-describedby={`member-${member.userId}`}
                    onClick={() => setEdit({ kind: "role", member })}
                  >
                    Change role
                  </Button>
                  <Button
                    variant="ghost"
                    className="max-lg:h-11"
                    disabled={pending}
                    aria-describedby={`member-${member.userId}`}
                    onClick={() => setEdit({ kind: "revoke", member })}
                  >
                    Remove
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </CardContent>
      {edit && (
        <EditAccess
          app={app}
          edit={edit}
          close={close}
          pending={pending}
          error={error}
          save={save}
        />
      )}
    </Card>
  );
}
