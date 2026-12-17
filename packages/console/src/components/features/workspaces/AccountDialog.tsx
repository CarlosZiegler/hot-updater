import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

import { type Account, type AppAction, projectSlug } from "./apps";

export function AccountDialog({
  account,
  busy,
  error,
  close,
  save,
}: {
  account?: Account;
  busy: boolean;
  error?: string;
  close: () => void;
  save: (action: AppAction) => void;
}) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState<string>();
  const [team, setTeam] = useState(account?.appleTeamId ?? "");
  const identifier = slug ?? projectSlug(name);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>
            {account ? "Apple Developer" : "Create organization"}
          </DialogTitle>
          <DialogDescription>
            {account
              ? `Set the Apple team for ${account.name}. This records the team ID for the organization. Signing credentials and builds stay unchanged.`
              : "Start a separate workspace for this organization's projects. Existing apps stay where they are."}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4 text-sm"
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy)
              save(
                account
                  ? { action: "setAppleTeam", appleTeamId: team || null }
                  : {
                      action: "createAccount",
                      name: name.trim(),
                      slug: identifier,
                      appleTeamId: team || undefined,
                    },
              );
          }}
        >
          {!account && (
            <>
              <Field>
                <FieldLabel htmlFor="organization-name">
                  Organization name
                </FieldLabel>
                <Input
                  id="organization-name"
                  required
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="organization-slug">
                  Organization slug
                </FieldLabel>
                <Input
                  id="organization-slug"
                  required
                  maxLength={48}
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  value={identifier}
                  onChange={(e) => setSlug(e.target.value)}
                />
              </Field>
            </>
          )}
          <Field>
            <FieldLabel htmlFor="apple-team-id">
              Apple Team ID (optional)
            </FieldLabel>
            <Input
              id="apple-team-id"
              value={team}
              pattern="[A-Z0-9]{10}"
              maxLength={10}
              placeholder="10 letters or digits"
              autoComplete="off"
              onChange={(e) => setTeam(e.target.value.trim().toUpperCase())}
            />
          </Field>
          <p className="text-xs text-muted-foreground">
            Find this ID in your Apple Developer membership details. Leave empty
            to keep the organization unlinked.
          </p>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={close}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={busy || (!account && (!name.trim() || !identifier))}
            >
              {account ? "Save changes" : "Create organization"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
