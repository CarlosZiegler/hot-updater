import { Avatar } from "@base-ui/react/avatar";
import {
  ChevronsUpDown,
  UserRound,
  Monitor,
  ShieldCheck,
  Plug,
  Moon,
  Sun,
  LogOut,
} from "lucide-react";

import { useTheme } from "@/components/ThemeProvider";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import type { ConsolePrincipal } from "@/index";
import { cn } from "@/lib/utils";

export const settingsLabels = {
  profile: "Profile",
  security: "Security",
  sessions: "Sessions",
  mcp: "MCP",
} as const;
export type SettingsPage = keyof typeof settingsLabels;
export function isSettingsPage(value: unknown): value is SettingsPage {
  return typeof value === "string" && Object.hasOwn(settingsLabels, value);
}
const icons = {
  profile: UserRound,
  security: ShieldCheck,
  sessions: Monitor,
  mcp: Plug,
};

export function UserAvatar({
  user,
  large = false,
}: {
  user: ConsolePrincipal;
  large?: boolean;
}) {
  const initials = (user.name?.trim() || user.email)
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join("")
    .toUpperCase();
  const image = user.image;
  const allowed =
    image &&
    /^(https:\/\/(avatars\.githubusercontent\.com|lh\d+\.googleusercontent\.com)\/|data:image\/png;base64,)/.test(
      image,
    );
  return (
    <Avatar.Root
      className={cn(
        "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/10 font-semibold text-primary ring-1 ring-border",
        large ? "size-20 bg-card text-xl ring-4 ring-card" : "size-8 text-xs",
      )}
    >
      {allowed && (
        <Avatar.Image
          src={image}
          alt=""
          referrerPolicy="no-referrer"
          className="size-full object-cover"
        />
      )}
      <Avatar.Fallback>{initials}</Avatar.Fallback>
    </Avatar.Root>
  );
}

export function ProfileMenu({
  principal,
  openSettings,
  signOut,
  signingOut,
}: {
  principal: ConsolePrincipal;
  openSettings: (page: SettingsPage) => void;
  signOut: () => void;
  signingOut: boolean;
}) {
  const { theme, setTheme } = useTheme();
  const { setOpenMobile } = useSidebar();
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="lg"
                aria-label="Account settings"
                className="gap-2.5"
              />
            }
          >
            <UserAvatar user={principal} />
            <span className="grid min-w-0 flex-1 text-left group-data-[collapsible=icon]:hidden">
              <span className="truncate text-sm font-medium">
                {principal.name || principal.email}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {principal.email}
              </span>
            </span>
            <ChevronsUpDown className="ml-auto text-muted-foreground group-data-[collapsible=icon]:hidden" />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" className="min-w-52">
            {Object.entries(settingsLabels).map(([key, label]) => {
              if (!isSettingsPage(key)) return null;
              const Icon = icons[key];
              return (
                <DropdownMenuItem
                  key={key}
                  onClick={() => {
                    setOpenMobile(false);
                    openSettings(key);
                  }}
                >
                  <Icon />
                  {key === "mcp" ? "MCP connections" : label}
                </DropdownMenuItem>
              );
            })}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            >
              {theme === "dark" ? <Sun /> : <Moon />}
              {theme === "dark" ? "Light mode" : "Dark mode"}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={signingOut} onClick={signOut}>
              <LogOut />
              {signingOut ? "Signing out…" : "Sign out"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
