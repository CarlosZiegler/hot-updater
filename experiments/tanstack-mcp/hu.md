# hu workspace CLI

Run `node ~/.local/share/hu-workspace-preview/src/hu.ts --help` with the
experiment's dependencies installed. On a supported Node version, the
following shell function provides the short command from any working tree.

```sh
hu() { node "$HOME/.local/share/hu-workspace-preview/src/hu.ts" "$@"; }
```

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
    "ota": {
      "directory": "/absolute/path/to/atlas/apps/mobile",
      "platform": "ios",
      "channel": "preview"
    }
  }
]
```

Both adapters are optional. The Apple name, numeric Apple ID and root must
match your approved `~/.config/hu-workspace-preview/apple.json` entry. The
existing Apple adapter checks the release identity and workflow revision.
Only approve trusted working trees and reviewed scripts, including for
previews. The update executable must be installed at
`<directory>/node_modules/.bin/hot-updater` inside the approved working tree.

```sh
hu build ios
hu build ios --submit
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
