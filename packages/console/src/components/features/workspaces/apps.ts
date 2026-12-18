export const roles = {
  viewer: { label: "Viewer", scope: "View status, builds and activity." },
  developer: {
    label: "Developer",
    scope:
      "View activity and public variables, and start test builds from the CLI.",
  },
  publisher: {
    label: "Publisher",
    scope:
      "All developer permissions, plus submitting builds and publishing updates.",
  },
  admin: {
    label: "Admin",
    scope: "Manage access and settings, run builds and publish updates.",
  },
} as const;

export type Role = keyof typeof roles;
export type AppMember = {
  userId: string;
  name: string;
  email: string;
  role: Role;
  inherited?: boolean;
};

type Invitation = {
  id: string;
  role: Role;
  expiresAt: string;
};

export type DailyCounts = {
  day: number;
  builds: number;
  ios: number;
  android: number;
  operations: number;
  failed: number;
};

export type App = {
  summary?: {
    daily: DailyCounts[];
    icon?: string;
    latestBuild: number | null;
    latestVersion: string | null;
    latestPlatform: string | null;
    latestOperation: number | null;
    latestAction: string | null;
    latestState: string | null;
  };
  id: string;
  name: string;
  slug: string;
  role: Role;
  members: AppMember[];
  invitations: (Invitation & { email: string })[];
};

export type Account = { id: string; name: string; appleTeamId?: string | null };
export type Registry = {
  today?: number;
  accountId?: string;
  accounts?: Account[];
  canCreateAccount?: boolean;
  userId: string;
  organization: string;
  canCreate: boolean;
  apps: App[];
  pending: (Invitation & { appId: string; name: string })[];
};

export type AppAction =
  | {
      action: "createAccount";
      name: string;
      slug: string;
      appleTeamId?: string;
    }
  | { action: "setAppleTeam"; appleTeamId: string | null }
  | { action: "create"; name: string; slug: string }
  | { action: "invite"; appId: string; email: string; role: Role }
  | { action: "role"; appId: string; userId: string; role: Role }
  | { action: "revoke"; appId: string; userId: string }
  | { action: "accept" | "cancel"; invitationId: string };

export function projectSlug(name: string) {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 48)
    .replace(/^-|-$/g, "");
}

export function inviteUrl(id: string, accountId?: string) {
  const url = new URL("/projects", window.location.origin);
  if (accountId) url.searchParams.set("account", accountId);
  url.searchParams.set("invite", id);
  return url.href;
}

function validInvitation(invite: Invitation) {
  return (
    invite &&
    typeof invite.id === "string" &&
    Object.hasOwn(roles, invite.role) &&
    Number.isFinite(Date.parse(invite.expiresAt))
  );
}

function validProject(app: App) {
  return (
    app &&
    typeof app.id === "string" &&
    typeof app.name === "string" &&
    typeof app.slug === "string" &&
    app.slug.length <= 48 &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(app.slug) &&
    Object.hasOwn(roles, app.role) &&
    Array.isArray(app.members) &&
    app.members.every(
      (member) =>
        member &&
        typeof member.userId === "string" &&
        typeof member.name === "string" &&
        typeof member.email === "string" &&
        Object.hasOwn(roles, member.role),
    ) &&
    Array.isArray(app.invitations) &&
    app.invitations.every(
      (invite) => validInvitation(invite) && typeof invite.email === "string",
    )
  );
}

export async function appsRequest(
  action?: AppAction,
  signal?: AbortSignal,
  accountId?: string,
): Promise<Registry> {
  const response = await fetch(
    accountId
      ? "/api/auth/apps?account=" + encodeURIComponent(accountId)
      : "/api/auth/apps",
    {
      cache: "no-store",
      signal,
      ...(action
        ? {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(action),
          }
        : { method: "GET" }),
    },
  );
  if (!response.ok) {
    switch (response.status) {
      case 401:
        throw new Error("Sign in again to view projects.");
      case 403:
        throw new Error(
          "You don't have access. Check that you signed in with the invited email address.",
        );
      case 404:
        throw new Error("Projects are unavailable on this console.");
      case 400:
        throw new Error("Check the details and try again.");
      case 409:
        throw new Error(
          action?.action === "createAccount"
            ? "Organization slug unavailable. Choose a different one."
            : action?.action === "create"
              ? "That project slug is taken. Choose a different one."
              : action?.action === "invite"
                ? "Check whether this person already has access or a pending invitation."
                : "This access has changed. Refresh the list and try again.",
        );
      default:
        throw new Error("The project service is unavailable. Try again later.");
    }
  }
  const state: Registry | null = await response.json().catch(() => null);
  if (
    !state ||
    typeof state.userId !== "string" ||
    typeof state.organization !== "string" ||
    typeof state.canCreate !== "boolean" ||
    (accountId &&
      action?.action !== "createAccount" &&
      state.accountId !== accountId) ||
    (state.accounts !== undefined &&
      (!Array.isArray(state.accounts) ||
        !state.accounts.every(
          (a) =>
            a &&
            typeof a.name === "string" &&
            typeof a.id === "string" &&
            a.id &&
            (a.appleTeamId == null || /^[A-Z0-9]{10}$/.test(a.appleTeamId)),
        ) ||
        !state.accounts.some((a) => a.id === state.accountId))) ||
    !Array.isArray(state.apps) ||
    !Array.isArray(state.pending) ||
    !state.apps.every(validProject) ||
    !state.pending.every(
      (invite) =>
        validInvitation(invite) &&
        typeof invite.appId === "string" &&
        typeof invite.name === "string",
    )
  ) {
    throw new Error(
      "Unable to read project details. Refresh the page and try again.",
    );
  }
  return state;
}
