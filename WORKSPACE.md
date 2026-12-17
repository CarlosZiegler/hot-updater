# Console workspace

The `zietec` branch combines reviewable changes. Keep `main` aligned with
the original repository. The companion [console host](https://github.com/CarlosZiegler/hot-updater-console/tree/zietec)
owns login, the identity database and project access. The normal single-project
console works without that host.

## Try it locally

Use the repository's Node and pnpm versions. Work from the integration branch.

```sh
pnpm install --frozen-lockfile
pnpm exec nx run-many --target=build --projects=@hot-updater/console --parallel=2
pnpm --filter @hot-updater/console dev
```

Open the local link printed by the dev server. Keep that session link private.
Open Overview to inspect demo builds, switch the time period or platform,
compare two builds and follow a row to its details. The local demo uses a
single project. The switcher and member controls require an authorized
workspace from the host.

- The chart samples the latest 100 builds across all channels. It counts
  submissions by the time the registry recorded them. Older builds can fall
  outside the sample. Store processing and availability require a store check.
- Matching build keys do not prove a cache hit. The [CLI and read-only MCP
  example](experiments/tanstack-mcp/README.md) accept saved cache events and
  metadata validation results. They run separately from the hosted console.
- An organization owner or admin can manage invitations. A member can operate
  all release controls for explicitly granted projects. Do not grant a viewer
  access until read-only permissions are enforced on the server.
- Project changes reload a distinct console origin with its own Worker, database
  and storage. Switching hosts can require another sign-in. Never point two
  projects at the same running console with different per-request bindings.

To test both forks, run `pnpm build:workspace ../hot-updater` from the host
checkout after building this branch. See the [host setup](https://github.com/CarlosZiegler/hot-updater-console/blob/zietec/auth/README.md)
for test bindings and migrations. Nothing in that build publishes an update.

## Review one change at a time

Start a clean branch from current upstream main for each contribution. Port
only the listed feature and its tests, preserve attribution and include a
changeset for package changes. If a change depends on another, wait for that
base or review it as a clearly identified stack. Avoid including integration
merges. Run the upstream checks and attach synthetic examples for UI changes.

| Area | Source commits | Prerequisite |
| --- | --- | --- |
| Project switcher | `0c40262`, `d744d6c` | Optional workspace on the signed-in principal |
| Member management | `d2dd35a`, `c4d2629` | Switcher and compatible host |
| Activity chart | `f01aebf`, `395892f` | Bklit license and the chart dependencies |
| Overview | `3d8d2c8` | Activity chart |
| Build comparison | `527a178`, `41f69ab`, `1459d3f` | Overview |
| Local snapshot server | `a6eab6c` | Use the final experiment directory below |
| Project CLI | `5305a16` | Snapshot server |
| Submission history | `859f017` | Project CLI |
| Fingerprint comparison | `e343a24` | Submission history |
| Cache and OTA summaries | `63657cd` | Snapshot tools |
| Offline ASC check | `81510c8` | Snapshot tools |
| Import reviewed CLI captures | `4d81d0c` | Offline ASC check |

For the snapshot series, apply the directory move from `4a2d1e0` from
the first review onward. Use `experiments/tanstack-mcp` so this offline tool
stays outside the live server conformance harness. Run its own install,
type check and test commands after each change. Regenerate the route tree
when combining console changes.

Host contributions follow a separate sequence in the companion repository.
Persistent D1 sessions (`6c3601b`) precede project access (`98c0b27`) and
invitations (`ce2a010`, `f038aaf`). The joint Worker build (`0a61c14`) belongs to the fork.

## Isolated preview series

Keep these fork features separate from the organization and chart contributions.

| Change | UI or CLI commit | Host commit |
| --- | --- | --- |
| Provisioned sign-in for private trials | `52ecdb0` | `6ea5bef` |
| Build history without downloads or store claims | `25729c8` | `9e56fb1` |
| Import EAS store history and export a summary | `7bf4bed` | None |

Use the [snapshot CLI](experiments/tanstack-mcp/README.md) to prepare one
summary per host. The private snapshot contains real IDs and fingerprints.
The overview projection drops IDs and replaces fingerprints with comparison
groups. It still includes versions, dates and channel names. Use synthetic
projects for public screenshots and never attach a private export to a PR.
