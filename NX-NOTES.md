# Nx notes — `nx-demo`

Reference for this workspace. Nx **23.1.0**, package-based install (devDependency), npm workspaces
(`packages/*` = libs, `apps/*` = apps). Invoke as `npx nx …` or `npm run …`.

---

## 1. Current state

### Projects

| Project | Path | Kind | Depends on |
|---|---|---|---|
| `@nx-demo/design` | `packages/design` | lib (tsc → `dist`) | — |
| `@nx-demo/scripts` | `packages/scripts` | lib + CLI (tsc → `dist`) | — |
| `@nx-demo/fleming` | `apps/fleming` | app (Vite, :4200) | design, scripts |
| `@nx-demo/florey` | `apps/florey` | app (Vite, :4201) | design, scripts |
| `nx-demo` | `.` | workspace root | — (no targets, see `includedScripts`) |

Dependency edges are `"type": "static"` — Nx derives them by **parsing imports**, not from
`package.json` `dependencies`. The manifests can drift; the graph stays correct.

Targets come from npm scripts via the `nx:run-script` executor. No `project.json` files, no plugins.

### `nx.json`

```json
{
  "defaultBase": "master",
  "namedInputs": {
    "default": ["{projectRoot}/**/*", "sharedGlobals"],
    "production": ["default", "!{projectRoot}/**/*.md"],
    "sharedGlobals": ["{workspaceRoot}/tsconfig.base.json"]
  },
  "targetDefaults": {
    "build":     { "dependsOn": ["^build"], "inputs": ["production", "^production"],
                   "outputs": ["{projectRoot}/dist"], "cache": true },
    "typecheck": { "dependsOn": ["^build"], "inputs": ["default", "^production"], "cache": true },
    "test":      { "cache": true },
    "dev":       { "cache": false, "continuous": true },
    "preview":   { "cache": false, "continuous": true }
  },
  "analytics": true
}
```

Root `package.json` has `"nx": { "includedScripts": [] }` so the root's own scripts do **not**
become Nx targets (otherwise `nx run-many -t build` would run `nx run-many -t build` recursively).

### Verified behaviour

| Scenario | Result |
|---|---|
| `nx build @nx-demo/fleming`, cold | 3.5s, 3 tasks ("and 2 tasks it depends on") |
| same, warm | 80ms, `3/3 cache hit (100%)` |
| `nx run-many -t build` | 4 tasks (root excluded) |
| add `packages/design/README.md` | `4/4 cache hit` — nothing rebuilt (`production` excludes `*.md`) |
| edit `packages/design/src/Button.tsx` | `1/4 cache hit` — design + both apps rebuilt, scripts untouched |
| without `dependsOn: ["^build"]` | `nx build @nx-demo/fleming` **fails** — `design/dist` missing |

---

## 2. Command reference

### Run

```bash
npx nx <target> <project>                 # nx build @nx-demo/fleming
npx nx run <project>:<target>             # long form
npx nx run <project>:<target>:<config>    # with a named configuration

npx nx run-many -t build                  # every project with a build target
npx nx run-many -t build typecheck        # several targets
npx nx run-many -t build -p '@nx-demo/*'  # glob project filter
npx nx run-many -t build --exclude=@nx-demo/florey
npx nx run-many -t build --parallel=5     # default 3
npx nx run-many -t build --nxBail         # stop on first failure
npx nx run-many -t build --output-style=stream|static|dynamic|stream-without-prefixes
npx nx run-many -t build --graph=plan.json  # print the task graph instead of running

npx nx exec -- <any command>              # graph-aware wrapper for arbitrary commands
npx nx watch --all -- nx build \$NX_PROJECT_NAME
```

### Affected

```bash
npx nx affected -t build                       # uses defaultBase (master)
npx nx affected -t build --base=master --head=HEAD
npx nx affected -t build --base=origin/master  # what CI should use
npx nx affected -t build --uncommitted         # working tree only
npx nx affected -t build --untracked
npx nx affected -t build --files=a.ts,b.ts     # explicit; works with zero commits
npx nx show projects --affected                # just list them, don't run
npx nx graph --affected                        # visualise
```

`--base`/`--head` need at least one commit. `--files` and `--uncommitted` do not.
Env vars `NX_BASE` / `NX_HEAD` override the flags (this is how CI actions inject SHAs).

### Inspect

```bash
npx nx show projects                      # --affected --projects=<pat> --withTarget=build --json
npx nx show project @nx-demo/design       # --json  --web
npx nx graph                              # --focus=<proj> --file=g.html|g.json --print --watch --groupByFolder
npx nx report                             # versions + plugins; paste into bug reports
npx nx list                               # installed + available plugins
npx nx list @nx/vite                      # that plugin's generators & executors
```

### Cache

```bash
npx nx build <proj> --skip-nx-cache       # recompute, still write to cache
npx nx reset                              # clear cache + kill daemon
npx nx reset --onlyCache | --onlyDaemon | --onlyWorkspaceData
```

Local cache lives in `.nx/cache` (override with `cacheDirectory` in `nx.json`).
Nx does **not** cache failed tasks.

### Maintain

```bash
npx nx add @nx/vite                       # install plugin + run its init generator
npx nx g <plugin>:<generator> --dry-run   # -d previews; always do this first
npx nx migrate latest                     # writes migrations.json, bumps versions — applies nothing
npx nx migrate --run-migrations           # then apply
npx nx migrate latest --from=nx@22 --to=nx@23 --interactive
npx nx repair                             # fix config drift after a manual version bump
npx nx sync                               # apply sync generators (e.g. TS project references)
npx nx sync:check                         # read-only, for CI
npx nx connect                            # attach Nx Cloud
npx nx g nx:set-up-ai-agents --agents=claude   # regenerate CLAUDE.md / MCP config
```

---

## 3. Config option reference

### `nx.json` top-level keys (23.1.0, from the schema)

`implicitDependencies`, `affected`, `extends`, `defaultBase`, `tasksRunnerOptions`, `namedInputs`,
`targetDefaults`, `workspaceLayout`, `cli`, `generators`, `plugins`, `tui`, `defaultProject`,
`nxCloudAccessToken`, `nxCloudUrl`, `nxCloudEncryptionKey`, `neverConnectToCloud`, `parallel`,
`cacheDirectory`, `useDaemonProcess`, `useInferencePlugins`, `analytics`, `release`, `sync`,
`migrate`, `conformance`, `owners`.

### Target configuration properties

`executor`, `options`, `outputs`, `defaultConfiguration`, `configurations`, `inputs`, `dependsOn`,
`command`, `cache`, `continuous`, `parallelism`, `metadata`, `syncGenerators`.

| Property | Values / notes |
|---|---|
| `dependsOn` | `["^build"]` deps' build · `["build"]` same project · `["^build","codegen"]` · `[{ "projects": "tag:type:lib", "target": "build" }]` · `[{ "dependencies": true, "target": "build" }]` |
| `inputs` | named inputs · globs `{projectRoot}/src/**/*` · `"^default"` · `{ "env": "API_URL" }` · `{ "runtime": "node --version" }` · `{ "externalDependencies": ["vite"] }` · `{ "dependentTasksOutputFiles": "**/*.d.ts" }` |
| `outputs` | `["{projectRoot}/dist"]` · globs · `{workspaceRoot}`-anchored · multiple. **Wrong outputs = cache hits that restore nothing** |
| `cache` | `true` / `false`. `false` for anything non-deterministic or side-effecting |
| `continuous` | `true` for tasks that never exit (dev servers). Property is `continuous`, **not** `persistent` |
| `parallelism` | `false` forces the task to run alone — e.g. it binds a fixed port |
| `syncGenerators` | generators Nx runs before the task to keep config in sync |

### Per-project `nx` key (in `package.json`)

```json
"nx": {
  "name": "custom-name",
  "tags": ["type:lib", "scope:design"],
  "implicitDependencies": ["some-project"],
  "includedScripts": ["build", "test"],
  "targets": { "build": { "cache": false } },
  "release": { }
}
```

Alternative: a `project.json` file next to `package.json` — same fields, higher precedence,
required for projects that aren't npm packages at all.

---

## 4. Layers not yet adopted

### 4.1 Inference plugins

```bash
npx nx add @nx/vite      # infers build/preview/test from vite.config.ts
npx nx add @nx/js        # tsc/swc library targets
npx nx add @nx/eslint    # lint targets + module boundary rules
npx nx add @nx/react     # React generators
```

Plugins read your tool configs and **derive** targets with correct `inputs`/`outputs`
automatically — most of `targetDefaults` and most npm scripts become unnecessary.

- **Gain:** far less config, correct cache keys for free, generators.
- **Cost:** targets become invisible in the filesystem; you inspect them with
  `nx show project <p> --json`. Debugging "where did this target come from" is harder.
- Registered under `plugins` in `nx.json`; each entry takes an `options` object mapping
  inferred target names, e.g. `{ "plugin": "@nx/vite/plugin", "options": { "buildTargetName": "build" } }`.
- Kill switch: `"useInferencePlugins": false` in `nx.json`.

The current explicit setup is the opposite end of that spectrum — more verbose, more legible.

### 4.2 Remote caching

```bash
npx nx connect
```

Shares the cache across machines and CI. Options:

| Option | Notes |
|---|---|
| Nx Cloud | Free tier exists. Sets `nxCloudId` in `nx.json`. Also unlocks CI distribution + run history UI |
| Self-hosted | `@nx/s3-cache`, `@nx/gcs-cache`, `@nx/azure-cache`, `@nx/shared-fs-cache` — these are **paid** (Nx Powerpack) |
| Nothing | Local-only cache, which is what you have. Set `"neverConnectToCloud": true` to stop the prompts and the CLI's "share your cache" nag |

Auth in CI is via `NX_CLOUD_ACCESS_TOKEN`. Use a **read-only** token for fork PRs.

### 4.3 Tags + module boundaries

Fastest thing to feel with four projects. Tag each package:

```json
// packages/design/package.json
"nx": { "tags": ["type:lib", "scope:design"] }
// apps/fleming/package.json
"nx": { "tags": ["type:app", "scope:fleming"] }
```

Then with `@nx/eslint-plugin`:

```jsonc
"@nx/enforce-module-boundaries": ["error", {
  "depConstraints": [
    { "sourceTag": "type:app", "onlyDependOnLibsWithTags": ["type:lib"] },
    { "sourceTag": "type:lib", "onlyDependOnLibsWithTags": ["type:lib"] },
    { "sourceTag": "scope:fleming", "onlyDependOnLibsWithTags": ["scope:fleming", "scope:design"] }
  ]
}]
```

An app importing another app, or a lib importing an app, becomes a **lint error** instead of a
code review comment. Other constraint keys: `notDependOnLibsWithTags`,
`allowedExternalImports`, `bannedExternalImports`, `banTransitiveDependencies`.
`"*"` matches any tag.

### 4.4 `nx release`

```bash
npx nx release                 # version + changelog + publish, interactive
npx nx release --dry-run       # always start here
npx nx release version         # just bump
npx nx release changelog       # just changelog
npx nx release publish         # just publish
npx nx release plan            # create a version-plan file (changeset style)
npx nx release plan:check      # CI: fail if a PR has no version plan
```

`release.projectsRelationship` (schema enum: `"fixed" | "independent"`):

| Value | Behaviour |
|---|---|
| `"fixed"` (default) | All projects move to one shared version. One changelog, one git tag (`v1.2.0`). Angular-style |
| `"independent"` | Each project versions on its own. Per-project tags (`@nx-demo/design@1.2.0`). Usually pair with `changelog.projectChangelogs: true` |

Sibling keys under `release`: `projects` (which projects release at all — you'd want to exclude
the two apps), `groups` (per-group strategies, e.g. libs independent + apps fixed),
`changelog`, `conventionalCommits`, `git`, `version`, `versionPlans`, `releaseTag`, `docker`.

Note: all four packages are currently `"private": true`, so nothing would publish until that
changes — fine if you only want versioning + changelogs.

### 4.5 TypeScript project references + `nx sync`

Currently each `tsconfig.json` extends `tsconfig.base.json` with no `references`, so tsc
doesn't know about the cross-package relationships (Nx and Vite handle it instead). Switching to
TS project references gives faster incremental builds and real editor go-to-definition into
`packages/design/src` rather than `dist/*.d.ts`. `@nx/js` ships a sync generator that writes
the `references` arrays for you; `nx sync:check` fails CI when they drift.

Config: `"sync": { "applyChanges": true }` in `nx.json` to auto-apply instead of prompting.

### 4.6 Local generators

Right now adding a fifth package means hand-writing ~6 files. Instead:

```bash
npx nx add @nx/plugin
npx nx g @nx/plugin:plugin tools/nx-demo-plugin
npx nx g @nx/plugin:generator lib --project=nx-demo-plugin
npx nx g @nx-demo/plugin:lib my-new-lib --dry-run
```

Also settable: `generators` in `nx.json` for default options, e.g.
`{ "@nx/react:library": { "style": "css", "unitTestRunner": "vitest" } }`.

### 4.7 CI

Minimum viable pipeline:

```yaml
- uses: actions/checkout@v4
  with: { fetch-depth: 0 }        # affected needs history
- uses: nrwl/nx-set-shas@v4       # sets NX_BASE / NX_HEAD (check for a newer major)
- run: npm ci
- run: npx nx affected -t typecheck build --parallel=3
```

Without `nx-set-shas`, do it manually: `--base=origin/master --head=HEAD`.

With Nx Cloud you can add distribution across machines:

```yaml
- run: npx nx-cloud start-ci-run --distribute-on="3 linux-medium-js"
- run: npx nx affected -t build
```

Nx Agents (`--distribute-on`) is an Nx Cloud paid feature above the free tier.
`nx-cloud record -- <cmd>` streams non-Nx command logs into the run view.

### 4.8 Enterprise-gated keys

`conformance` and `owners` appear in the `nx.json` schema but require Nx Enterprise /
Powerpack. `conformance` runs custom workspace rules (naming, structure); `owners` generates
`CODEOWNERS` from project metadata. Listed here only so the keys aren't a mystery.

---

## 5. Gotchas found in this repo

1. **`nx affected` needs a first commit.** `defaultBase` is set to `master`, but the branch has
   no commits, so `--base`/`--head` fail until you commit. `--files=` works regardless.
2. **Root project double-building.** Before `includedScripts: []`, `nx run-many -t build` ran
   5 tasks, one of which was `npm run build --workspaces` — the whole build again, uncached.
3. **`npm run build --workspaces` isn't topologically ordered.** It follows the declaration
   order of the `workspaces` array. It only worked because `packages/*` precedes `apps/*`.
   Nx's `dependsOn: ["^build"]` is what actually makes ordering correct.
4. **The `nx-demo-stamp` bin symlink needs a second `npm install`.** On a fresh clone,
   `dist/cli.js` doesn't exist during the first install, so npm skips the link. Order:
   `npm install && npm run build && npm install`.
5. **Libs ship built `dist/`**, so apps can't build until libs are built. That's the whole
   reason `dependsOn` matters here. Pointing lib `main` at `src/index.ts` would remove the
   constraint but make the packages bundler-only.
6. **`dist` is gitignored, which is load-bearing.** Nx excludes gitignored files from hashing,
   so generated output doesn't pollute cache keys. Un-ignoring `dist` would break that.
7. **`analytics: true`** is set in `nx.json` (you opted in at `nx init`). Set to `false` to
   opt out — there's no `NX_*ANALYTICS*` env var in `node_modules/nx/src`.
8. **`.nx/installation/` and `.nx/nxw.js`** are orphans from the first `nx init` attempt
   (standalone mode). Safe to `rm -rf`.

---

## 6. Suggested next steps

1. `git add -A && git commit -m "initial commit"` — unlocks `nx affected`.
2. Tags + `enforce-module-boundaries` (§4.3) — cheapest thing with visible payoff.
3. `nx release` with `projectsRelationship` (§4.4) — the versioning decision.
4. `npx nx add @nx/vite` (§4.1) — only if you want to see inference replace the explicit config.
