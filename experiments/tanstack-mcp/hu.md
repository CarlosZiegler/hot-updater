# hu workspace CLI

Run `node ~/.local/share/hu-workspace-preview/src/hu.ts --help` with the
experiment's dependencies installed. On a supported Node version, the
following shell function provides the short command from any working tree.

```sh
hu() { node "$HOME/.local/share/hu-workspace-preview/src/hu.ts" "$@"; }
```

## Connect an MCP client

The live bridge uses a separate login from the workspace CLI. Use a managed
console with the MCP endpoint and migrations through `0012_mcp_scopes`. Run
`hu mcp login` in a trusted terminal. Open the printed HTTPS address,
sign in and complete two-factor verification if enabled. Choose a scope,
paste your terminal code within three minutes and review the access request.
Approve only a code from a login you started. Check the project with
`hu mcp status`.

Project is the default for new logins. Existing grants remain unchanged.
Organization includes every project you can access in the selected organization.
Global includes all organizations you can access on this host. Both scopes
follow your current permissions, including new access during the connection.
The browser requires confirmation before granting any of these scopes.

Configure the client to start the local stdio process. Use an executable
path if `hu` is a shell function or is missing from the client's PATH.
For example, use the absolute path to Node as the command and prepend
the absolute path to `src/hu.ts` to the arguments.

```json
{
  "mcpServers": {
    "hot-updater": { "command": "hu", "args": ["mcp", "serve"] }
  }
}
```

The token is stored in `~/.config/hu/mcp-default.json` with mode 0600.
Keep this file out of source control and client configuration. To connect
another project, use a distinct profile such as `hu mcp login atlas` and
`hu mcp serve atlas`. The same profile argument works for status and logout.

Each connection expires after eight hours. Run `hu mcp logout` or revoke
the connection in account settings to stop access earlier. After remote
revocation, use logout to clear the local profile before pairing again.
Restart the client after logging in again. A running process stays bound
to its original connection.

The live tools are `list_apps`, `list_native_builds`, `list_activity`,
`list_submissions` and `get_insights`. Call `list_apps` to see accessible projects.
Directory queries can supply the `organization` slug alone or together with
a `project` slug, for example `{"organization":"studio","project":"atlas"}`.
Omit both to query the entire approved scope. Rows identify both slugs so
projects with the same name stay distinct. Filters apply before selecting
the latest 100 builds and latest 100 operations across the selected scope. Submissions
come from recorded submit commands. Check the store for approval status.
Variables, credentials and membership details stay out of these results.
The client receives an error if the grant expires or no accessible project matches.
To use the separate snapshot tools, follow the [offline setup](README.md#run-locally).

## Pair and choose a project

```sh
hu login
hu organizations list
hu projects list
hu projects create atlas --name "Atlas"
hu projects link atlas
hu builds
hu submissions
hu logs
hu credentials
hu env pull --environment preview
```

Open the printed HTTPS URL, enter the eight characters shown by
the terminal into the browser and approve only your request. The URL contains the SHA-256
digest. The random token stays out of the URL and terminal. Approval expires
locally after three minutes. The CLI saves an approved session in
`~/.config/hu/session.json` with mode 0600. The host limits sessions to
eight hours and replaces the previous pairing on approval. Use `hu logout`
to request revocation and remove the local session.

The default console is `https://updates-console.zietec.dev`. A different
trusted host requires `~/.config/hu/config.json` containing
`{"origin":"https://console.example.com"}`. Use a bare HTTPS origin. A
project cannot override it. Both organization owners and admins can create
projects. To work with another organization, copy its account ID from
`hu organizations list` and use the same ID for each command.

```sh
hu projects list --account org-two
hu projects create atlas --name "Atlas" --account org-two
hu projects link atlas --account org-two
```

Omitting `--account` selects the console default. Linking creates
`.hu-project.json` in the current directory with the project ID, slug,
origin and account ID when the host supplies one. Each linked command
rechecks that account and the exact project, even when two organizations
use the same slug. Older links continue to check the default account.
An explicit account selection requires a host that confirms the account ID.
The account ID identifies the console organization. Apple release credentials
remain in the local adapter.
Builds, submissions and logs show the history the host has recorded. An
activity entry can confirm a request without confirming completion at Apple.
Credential output contains labels only. Pull writes only public
`EXPO_PUBLIC_*` entries to `.env.<environment>.local`. Development is the
default. Pull rejects duplicate keys, multiline values and unsafe quoting or
expansion characters. Neither link nor pull overwrites a file.

## Approve local release adapters

The project link grants no local execution rights by itself. Configure the
following array in `~/.config/hu/adapters.json` with an entry per approved
managed app ID. Keep configuration files under your account's control.
Specify `origin` on each entry for a non-default host.

```json
[
  {
    "appId": "example-managed-id",
    "root": "/absolute/path/to/atlas",
    "apple": { "name": "Atlas", "appId": "12345" },
    "android": {
      "directory": "/absolute/path/to/atlas/apps/mobile",
      "scheme": "release",
      "channel": "production"
    },
    "ota": {
      "directory": "/absolute/path/to/atlas/apps/mobile",
      "platform": "ios",
      "channel": "preview"
    }
  }
]
```

All adapters are optional. The Apple name, numeric Apple ID and root must
match your approved `~/.config/hu-workspace-preview/apple.json` entry. The
existing Apple adapter checks the release identity and workflow revision.
Only approve trusted working trees and reviewed scripts, including for
previews. The update executable must be installed at
`<directory>/node_modules/.bin/hot-updater` inside the approved working tree.

```sh
hu build ios
hu build ios --submit
hu build android
hu build android --submit
hu submit ios --build 12
hu update
```

Each command previews its target. Add `--confirm` only after review. The
host checks the role before an action starts. Store builds, uploads and OTA
updates require publisher or admin access. A developer can request a test
build only with `"testOnly": true` inside an Apple mapping pinned to a
test-only workflow. That mapping refuses submissions. The CLI submits a
reviewed build to Apple without requesting App Store review.

The CLI reports whether the local action succeeded. A successful workflow
dispatch means the workflow was requested. Check the console and the
provider before retrying an interrupted operation.

## Reconcile activity and store reports

The Android adapter runs the local Hot Updater binary with the configured
scheme and channel. Use a scheme that produces an Android App Bundle with
Google Play credentials configured on the release host. Only the internal
track is available through the combined build and submit command. A preview
does not run Gradle or contact the store. A combined attempt produces one
`build-submit` entry. A failed attempt can fail before the upload starts.

`list_submissions` returns the latest authorized Apple snapshots separately
from submission attempts. Compare the upload build with activeInternalBuild.
A snapshot older than 30 minutes is marked stale. An empty attempt list is
not evidence of an empty TestFlight account. `get_insights` measures the
latest 100 builds and operations. Zero cache reports means unknown reuse.
Workflow time is elapsed time, not billed minutes or a monetary cost.
