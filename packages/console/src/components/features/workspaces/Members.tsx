import { useMutation, useQuery } from "@tanstack/react-query";
import { Link2, UserPlus, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogHeader,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SidebarTrigger } from "@/components/ui/sidebar";

import type { ConsoleProject } from "../../../index";
import {
  changeOrganization,
  inviteLink,
  loadOrganization,
} from "./organization";
import { WorkspaceSkeleton } from "./WorkspaceUI";

export function Members({ project }: { project: ConsoleProject }) {
  const { organizationId } = project;
  const [email, setEmail] = useState("");
  const [remove, setRemove] = useState<{ email: string; id: string } | null>(
    null,
  );
  const group = useQuery({
    queryKey: ["organization", organizationId, project.id],
    queryFn: () => loadOrganization(organizationId, project.id),
    retry: false,
  });
  const change = useMutation({
    mutationFn: changeOrganization,
    retry: false,
    onSuccess: async (_, variables) => {
      if (variables.action === "invite-member") {
        setEmail("");
        toast.success("Invitation created. Copy the link to share it.");
      }
      await group.refetch();
    },
    onError: () =>
      toast.error(
        "Could not save this change. Check your access and try again.",
      ),
  });
  const copy = async (id: string) => {
    try {
      await navigator.clipboard.writeText(inviteLink(id));
      toast.success("Invitation link copied.");
    } catch {
      toast.error(
        "Clipboard unavailable. Allow clipboard access and try again.",
      );
    }
  };
  return (
    <div className="flex h-svh flex-col">
      <header className="flex min-h-12 shrink-0 items-center gap-2 border-b bg-card/70 px-4">
        <SidebarTrigger className="-ml-1 size-11 lg:size-7" />
        <Users aria-hidden className="size-4 text-muted-foreground" />
        <h1 className="text-sm font-medium">Members</h1>
      </header>
      <main className="overflow-auto p-4 sm:p-6">
        <div className="mx-auto flex max-w-3xl flex-col gap-6">
          <section className="rounded-xl border bg-card p-4">
            <h2 className="text-sm font-medium">
              Invite someone to {project.name}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Members can manage releases and settings for this project. Share
              the link privately with the invited person.
            </p>
            <form
              className="mt-4 flex flex-wrap gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                change.mutate({
                  action: "invite-member",
                  data: { organizationId, email: email.trim(), role: "member" },
                });
              }}
            >
              <Input
                required
                type="email"
                placeholder="name@example.com"
                aria-label="Email address"
                className="min-w-40 flex-1"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Button
                type="submit"
                className="max-md:h-11"
                disabled={change.isPending || !group.isSuccess || !email.trim()}
              >
                <UserPlus data-icon="inline-start" />
                Create invitation
              </Button>
            </form>
          </section>
          {group.isError ? (
            <div role="alert">
              Could not load members.{" "}
              <Button variant="outline" onClick={() => void group.refetch()}>
                Retry
              </Button>
            </div>
          ) : group.isPending ? (
            <WorkspaceSkeleton label="Loading members…" />
          ) : (
            <>
              {group.data.invitations.length > 0 ? (
                <section>
                  <h2 className="mb-2 text-sm font-medium">
                    Pending invitations
                  </h2>
                  <ul className="divide-y rounded-xl border bg-card">
                    {group.data.invitations.map((invite) => (
                      <li
                        key={invite.id}
                        className="flex flex-wrap items-center gap-2 p-3 text-xs"
                      >
                        <span className="min-w-0 flex-1 break-all">
                          {invite.email}
                        </span>
                        <Button
                          variant="outline"
                          className="max-md:h-11"
                          onClick={() => void copy(invite.id)}
                        >
                          <Link2 data-icon="inline-start" />
                          Copy link
                        </Button>
                        <Button
                          variant="ghost"
                          className="max-md:h-11"
                          disabled={change.isPending}
                          onClick={() =>
                            change.mutate({
                              action: "cancel-invitation",
                              data: { invitationId: invite.id },
                            })
                          }
                        >
                          Cancel
                        </Button>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              <section>
                <h2 className="mb-2 text-sm font-medium">
                  {project.organizationName} · Organization members (
                  {group.data.total})
                </h2>
                <ul className="divide-y rounded-xl border bg-card">
                  {group.data.members.map((member) => (
                    <li
                      key={member.id}
                      className="flex items-center gap-3 p-3 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">
                          {member.user.name}
                        </p>
                        <p className="truncate text-muted-foreground">
                          {member.user.email}
                        </p>
                      </div>
                      <span className="capitalize text-muted-foreground">
                        {member.role}
                      </span>
                      {member.role === "member" ? (
                        <Button
                          variant="outline"
                          className="max-md:h-11"
                          disabled={change.isPending}
                          onClick={() =>
                            setRemove({
                              id: member.id,
                              email: member.user.email,
                            })
                          }
                        >
                          Remove
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
                {group.data.total > group.data.members.length ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Showing the first {group.data.members.length} members.
                  </p>
                ) : null}
              </section>
            </>
          )}
        </div>
      </main>
      <AlertDialog
        open={remove !== null}
        onOpenChange={(open) => {
          if (!open) setRemove(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Remove from {project.organizationName}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {remove?.email} will lose access to every project in this
              organization.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (remove)
                  change.mutate({
                    action: "remove-member",
                    data: { organizationId, memberIdOrEmail: remove.id },
                  });
              }}
            >
              Remove member
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
