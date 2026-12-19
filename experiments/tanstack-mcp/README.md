# Read-only Hot Updater MCP

This standalone experiment uses [TanStack AI's stdio server](https://tanstack.com/ai/latest/docs/mcp/server-stdio). It has two explicit modes.

- [Install hu](hu.md#install-hu) for the [live connection](hu.md#connect-an-mcp-client). Use `hu mcp login` and `hu mcp serve` to read an approved project, organization or all accessible organizations on a managed console. Each call checks the grant. An MCP client never gets the token.
- Offline snapshot uses `node src/index.ts example.json`. The host chooses the file at startup. This mode needs no account and never contacts the console.

Neither mode gives tools access to a shell, a file picker, app store credentials or deployment commands.

## Run locally

Use Node.js 24.22.1 and pnpm 11.6.0. Run these commands in this directory. The private example has its own lockfile so it can run without installing or building the monorepo.

```sh
pnpm install --frozen-lockfile
pnpm test:type
pnpm test
```

The tests start the server as a child process and query it with an MCP client. To use the synthetic fixture in a desktop client, substitute the absolute paths on your machine in its MCP settings.

```json
{
  "mcpServers": {
    "hot-updater-snapshot": {
      "command": "node",
      "args": [
        "/absolute/path/to/tanstack-mcp/src/index.ts",
        "/absolute/path/to/tanstack-mcp/example.json"
      ]
    }
  }
}
```

Try asking which Atlas beta build is newest and whether the snapshot records a submission. Build 19 has no recorded submission. Build 18 was submitted to TestFlight. The server cannot confirm current store processing or tester access.

| Tool                 | Scope                                                               |
| -------------------- | ------------------------------------------------------------------- |
| `list_apps`          | All app names in the file, with native build and OTA release counts |
| `list_native_builds` | One named app's native build records, newest first                  |
| `list_bundles`       | One named app's OTA releases, newest first                          |

The last two take an exact `app` name and optional `platform`, `channel` and `limit` (1–50, default 10). Every reply includes the snapshot time, `asOf`. Counts refer only to records in the snapshot.

## Prepare a snapshot

Use [example.json](./example.json) as the data contract. Supply a UTC capture time and a unique name per project. For each project, keep the fields shown in the fixture from the following CLI outputs.

- `nativeBuilds` contains the non-null `nativeBuild` rows returned by [native-build find --json](<../../docs/content/docs/(latest)/guides/native-build.mdx#find-a-build>). A lookup represents a matching build at capture time. Collect snapshots over time for history.
- `bundles` contains rows from [bundle list --json](<../../docs/content/docs/(latest)/guides/console.mdx>). Each row's `channel_id` is decoded with the Hot Updater protocol. An empty OTA list is valid even when native builds exist.

Only include records the client is allowed to see. App names are supplied by the snapshot author. They do not authenticate users or isolate tenants. Do not copy CLI envelopes, signed links, device details or private release notes into the snapshot. Keep real files outside version control. Refresh the snapshot and restart the process to update the results.

## Query projects from the terminal

Run the CLI in this example directory. Every command uses the same validated snapshot as the MCP server and prints JSON. Select the app on each invocation so a previous command cannot silently change the target.

```sh
pnpm snapshot projects example.json
pnpm snapshot builds example.json --app Atlas --channel beta --limit 1
pnpm snapshot bundles example.json --app Compass --platform android
```

A host can also restrict the server to one project by passing its exact name after the snapshot path, for example `node src/index.ts example.json Atlas`. This limits every tool, including `list_apps`. An unknown name stops startup. Keep the file itself out of reach of untrusted clients.

## Recorded submissions

```sh
pnpm snapshot submissions example.json --app Atlas --platform ios
```

The MCP tool `list_submissions` accepts the same filters as `list_native_builds`. Include the optional `submitted_at_ms` and `submitted_version` from the native build record. This view shows the latest recorded destination per build, sorted by submission time with missing times last. It excludes builds with no recorded submission. A missing record tells you nothing about uploads made by other tools.

## Compare native fingerprints

```sh
pnpm snapshot fingerprints example.json --app Atlas \
  --from 01900000-0000-7000-8000-00000000b001 \
  --to 01900000-0000-7000-8000-00000000b002
```

Include the optional `fingerprint_hash` in each native build. Use `compare_fingerprints` with `app`, `from` and `to` in MCP. Both IDs must identify one build each in that app on the same platform. The result gives `same`, `different` or `unknown` (missing fingerprint), and reports whether the channels match separately. Hash equality by itself cannot predict OTA delivery or cache reuse.

## Cache activity and OTA rollout settings

```sh
pnpm snapshot insights example.json --app Atlas --channel beta
pnpm snapshot insights example.json --app Compass --platform android
```

The `get_insights` MCP tool takes an app and optional channel and platform. Results cover all selected records. The OTA counts summarize configured releases. A partial rollout is an enabled release with 1–999 cohorts out of 1,000. These settings do not measure adoption on devices.

For cache totals add `buildRuns` to an app, one entry per build attempt. From the last line of `native-build ios --json` or `native-build android --json`, retain only `build.platform`, `build.channel`, `cache.hit` and `cache.uncacheable`. Replace non-null reasons with `"skipped"` before saving, as reasons can include local paths. Runs that skip caching are counted separately from misses. Omitting `buildRuns` returns `cache: null`, distinct from a recorded empty list.

## Validate App Store metadata offline

Use a locally installed [App Store Connect CLI](https://github.com/rorkai/App-Store-Connect-CLI) that supports `asc metadata validate` (tested with 5.9.1). Run the following in a terminal against your canonical metadata directory.

```sh
pnpm snapshot metadata-validate ./metadata
pnpm snapshot metadata example.json --app Atlas
```

The first command invokes only offline validation with fixed options. It outputs the number of files, errors and warnings and the overall validity. Invalid metadata exits with status 1. For details, run `asc metadata validate --dir ./metadata` locally. No credentials, uploads or URL checks are needed.

Copy the summary into that project's optional `metadataValidation` field after review. The second command and the MCP tool `get_metadata_validation` read only that saved report. An absent report returns `validation: null`. A successful local check cannot confirm which version is live or whether Apple will approve it.

## Import saved CLI output

To prepare a single-project snapshot automatically, pass reviewed JSON captures for that project in chronological order. Supply the UTC observation time. Use `-` for one capture on standard input.

```sh
pnpm snapshot import --app Atlas --as-of 2026-03-03T00:00:00Z \
  ./build.json ./bundles.json ./validation.json > ./atlas.snapshot.json
pnpm snapshot insights ./atlas.snapshot.json --app Atlas
```

Each input is a `native-build find --json` object, the final JSON line of a native build, a `bundle list --json` array, or an ASC metadata validation report. The importer keeps the last row for each ID, every cache attempt and the last validation summary. Unknown formats fail the command. Version labels allow letters, digits, spaces, periods, underscores, plus signs, parentheses and hyphens. The importer never calls a server.

Raw captures can include signed URLs, paths and device details. Keep them private and outside the repository. The importer retains only the documented snapshot fields and replaces cache skip reasons. Review the resulting project and channel names, version labels and build identifiers before sharing. Only combine captures from the same authorized project.

## Import finished EAS store builds

Run the first command inside the linked app directory. The example uses the
[default install path](hu.md#install-hu). Adjust `CLI` if installed elsewhere. The operator assigns the name
and checks the active EAS project before capture. The parser refuses mixed
projects, duplicate IDs, unfinished builds and non-store archives. A finished
build carries no evidence of submission, review or availability.

```sh
umask 077
set -o pipefail
CLI="$HOME/.local/share/hot-updater-tools/experiments/tanstack-mcp/src/cli.ts"
eas build:list --non-interactive --json --status finished --distribution store --limit 10 |
  node "$CLI" import-eas --as-of "$(date -u +%Y-%m-%dT%H:%M:%SZ)" --app Demo - > demo.json
node "$CLI" projects demo.json
node "$CLI" overview demo.json --app Demo > overview.json
```

The EAS response passes through stdin. Only the projected fields are kept.
An absent update channel is labeled `unassigned`. Empty arrays describe
the capture only. EAS submissions, cache hits and OTA releases are not
queried. The overview export keeps the latest 100 builds and substitutes
local group labels for fingerprints. Groups have meaning only within that
export. Versions, channel names and dates remain visible. Review them before
sharing and keep private snapshots outside source control.

## Apple release commands

Use `overview --app Demo --apple` with a configured Apple project to include
the upload, confirmed internal testing build and App Store selection in the
private console. The local wrapper supplies the snapshot path. The Apple
section includes a check time and omits account IDs, groups and credentials.
The console reads a saved copy. Refresh the export and replace the private
snapshot to show later changes. Keep Apple credentials on the CLI host.

The optional `apple` command runs in the local CLI only. The MCP entry
point has no release tools. Existing commands such as `builds` continue to
read a snapshot. Use `apple builds` to query App Store Connect now.

```sh
node src/cli.ts apple status --app Demo
node src/cli.ts overview demo.json --app Demo --apple > overview.json
node src/cli.ts apple builds --app Demo --limit 5
node src/cli.ts apple uploads --app Demo
node src/cli.ts apple submissions --app Demo
node src/cli.ts apple testflight --app Demo
node src/cli.ts apple metadata validate --app Demo
node src/cli.ts apple metadata plan --app Demo
```

The following actions can trigger builds, upload binaries, invite testers or
change metadata. Run only the specific command you intend to authorize.

```sh
node src/cli.ts apple build --app Demo --submit
node src/cli.ts apple submit --app Demo --build 12 --verify
node src/cli.ts apple distribute --app Demo --build 12 --group "$INTERNAL_GROUP_ID"
node src/cli.ts apple metadata push --app Demo
```

Run these snapshot and Apple commands from this experiment directory.
The workspace CLI has a separate [command reference](hu.md).
Status shows the configured version, expected build, latest Apple build,
upload attempts, review submissions and TestFlight groups. An upload record
can exist before Apple receives an IPA. Inspect pending files before deciding
what to do. Group access does not confirm that a particular tester accepted
an invitation.

### Project adapter

Install a trusted local release adapter and [asc](https://github.com/rorkai/App-Store-Connect-CLI)
(tested with 5.9.1). The adapter runs local code and owns its Apple credentials.
Never put signing material in a snapshot, repository or project mapping.
Create a private `~/.config/hu-workspace-preview/apple.json` array with one
entry per project. These values are illustrative.

```json
[
  {
    "name": "Demo",
    "appId": "123456789",
    "bundleIdentifier": "com.example.demo",
    "root": "/absolute/path/to/reviewed-release",
    "script": "demo",
    "mobile": "/absolute/path/to/mobile",
    "workflow": {
      "repository": "example/demo",
      "file": "ios.yml",
      "branch": "release",
      "revision": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    }
  }
]
```

- The root contains `apps/mobile/zietec-ios.json` with the same app ID,
  bundle identifier, marketing version (`version`) and `buildNumber` as strings.
- The script prefix selects `scripts/demo-store.mjs` with `appleClient()`
  and `assertCorporateApp(client, release)`. It must check the remote identity
  before returning data or changing metadata. The CLI calls the same script
  with pull, validate, plan, push or screenshots. The adapter owns metadata
  review, screenshot approvals and its private workspace.
- `scripts/demo.mjs` exports `plan(args)` and `execute(plan, { download })`.
  It must verify the reviewed artifact, signature and release before any upload.
  The optional mobile directory supplies the Hot Updater binary and its project
  config for downloads. Use `--ipa` to select an existing file instead.
- The optional workflow uses GitHub CLI. The branch head must match the configured
  revision at dispatch time. The workflow accepts `submit=none` or
  `submit=testflight`. A dispatch response only confirms the request.

### Write boundaries

`build`, `submit`, `distribute`, `metadata push` and `metadata screenshots`
preview by default. Append `--confirm` only for the operation you reviewed.
Build dispatch with `--submit` and direct upload both check for existing
builds and upload attempts. Direct upload uses the reviewed IPA.
Distribution only accepts an internal group from the chosen app and a valid
unexpired build of the configured version. Automatic groups require no
assignment. The CLI never submits an app for App Store review or deletes
pending uploads. After an interrupted operation, inspect Apple before retrying.

### Scheduled Apple status

Run `node src/apple-sync.ts` on the machine with the Apple CLI adapter.
It verifies the configured app and follows the newest iOS upload or build,
including version changes. With no arguments it only checks the projection.
Pass `--publish` to update the project's existing dashboard feed in D1.
This process only reads Apple data. It never submits builds or sends
invitations. Keep these files private under `~/.config/hu-workspace-preview/`:

- `apple.json` as described above.
- `sync.json` with `app` (the configured app name), `project` (the host's
  project ID) and `wrangler` (absolute path to the authenticated Wrangler CLI).
- `release-db.json` with the Cloudflare account and just the dedicated
  `RELEASE_DB` D1 binding. Apply the host's release migration first.

Use a per-user scheduler with the same HOME and a PATH containing Node and
asc. For example, on macOS run Node with the absolute path to this script
and `--publish` via a LaunchAgent with RunAtLoad and StartInterval 900.
Do not put credentials in the job. The Mac must be awake with the user
logged in and both CLIs authenticated. A failed refresh leaves the previous
successful summary and its check time visible. Inspect the job's last exit
code and the dashboard timestamp. Only one publisher should target each
project. Keep each organization's release database separate.
