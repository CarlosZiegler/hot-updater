type Member = {
  id: string;
  role: string;
  user: { name: string; email: string };
};
type Invitation = {
  id: string;
  email: string;
  status: string;
  expiresAt: string;
  projectId: string;
};

export async function loadOrganization(
  organizationId: string,
  projectId: string,
) {
  const query = new URLSearchParams({ organizationId });
  const read = async <T>(endpoint: string): Promise<T> => {
    const response = await fetch(
      `/api/auth/organization/${endpoint}?${query}`,
      { cache: "no-store" },
    );
    if (!response.ok) throw new Error("Cannot load this organization.");
    return response.json();
  };
  const [group, invitations] = await Promise.all([
    read<{ members: Member[]; total: number }>("list-members"),
    read<Invitation[]>("list-invitations"),
  ]);
  return {
    ...group,
    invitations: invitations.filter(
      (invite) =>
        invite.projectId === projectId &&
        invite.status === "pending" &&
        Date.parse(invite.expiresAt) > Date.now(),
    ),
  };
}

type Change =
  | {
      action: "invite-member";
      data: { organizationId: string; email: string; role: "member" };
    }
  | {
      action: "cancel-invitation" | "accept-invitation";
      data: { invitationId: string };
    }
  | {
      action: "remove-member";
      data: { organizationId: string; memberIdOrEmail: string };
    };

export async function changeOrganization({ action, data }: Change) {
  const response = await fetch(`/api/auth/organization/${action}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error("The organization could not be updated.");
}

export function inviteLink(id: string) {
  const link = new URL("/", window.location.origin);
  link.searchParams.set("invitationId", id);
  return link.href;
}
