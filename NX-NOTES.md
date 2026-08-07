# Nx notes — `nx-demo`

Reference for this workspace. Nx **23.1.0**, package-based install (devDependency), npm workspaces
(`packages/*` = libs, `apps/*` = apps). Invoke as `npx nx …` or `npm run …`.

---

## 0. Concepts

### Project, target, task

- **Project** — a unit Nx knows about. Here, every npm workspace package, plus the root.
- **Target** — a named runnable thing on a project. `build`, `serve`, `typecheck`.
- **Task** — a target on a specific project: `@nx-demo/fleming:build`. What actually gets
  scheduled, hashed, and cached.

A target is an npm script plus the metadata Nx needs to be smart:

| Property               | Question it answers                                 |
|------------------------|-----------------------------------------------------|
| `executor` / `command` | how do I run this?                                  |
| `inputs`               | which files, if changed, make the result different? |
| `outputs`              | which files does it produce?                        |
| `dependsOn`            | what must run before it?                            |
| `cache`                | may I skip it and replay a previous result?         |

Strip that metadata and you're back to npm scripts — which is exactly why
`npm run build --workspaces` can neither order nor cache anything.

Three places targets come from (all three exist in this repo's history):

1. **npm scripts** → `nx:run-script` executor. The two libs use this.
2. **Inferred by a plugin** → `@nx/vite/plugin` reads `vite.config.ts`. The two apps use this.
3. **Hand-written** → `"nx": { "targets": {...} }` in `package.json`, or a `project.json`.
   Unused here.

### `inputs` vs `dependsOn` — different jobs

- `dependsOn` controls **order**. `["^build"]` = build my dependencies first.
- `inputs` controls the **cache key**. Nothing else does.

They are not interchangeable. With `dependsOn` but no `^production` in `inputs`, Nx would build
`design` before `fleming`, then **cache-hit `fleming:build` and ship a stale bundle**.

### Named inputs and the `^` prefix

A **named input** is an alias for a list of globs, declared once in `nx.json.namedInputs`:

```json
"default":    ["{projectRoot}/**/*", "sharedGlobals"],
"production": ["default", "!{projectRoot}/**/*.md", "!...spec...", ...],
"sharedGlobals": ["{workspaceRoot}/tsconfig.base.json"]
```

`production` = "all my files except ones that can't affect a build".

The **`^` prefix means "of my dependencies, not me"**. It works on any named input.
So `inputs: ["production", "^production"]` = *my production files + every dependency's
production files*.

Why the two targets differ:

```json
"build":     { "inputs": ["production", "^production"] }
"typecheck": { "inputs": ["default",    "^production"] }
```

A README can't change a bundle, so `build` uses `production` (which excludes `*.md`).
Typecheck *does* need to check spec files, so it uses `default` for its own files — but still
only cares about dependencies' shipped code, hence `^production` on that side.

### How `targetDefaults` resolves

`targetDefaults` is a **fallback layer keyed by target name**, applied to every project.
A property only takes effect where nothing more specific already set it. Rough precedence,
lowest to highest: `targetDefaults` → plugin-inferred config → `project.json` /
`package.json` `"nx".targets` → CLI flags.

So an entry is worth keeping only if some target has a gap it fills:

| Entry | Verdict | Why |
|---|---|---|
| `build` | **keep** | The two libs' `build` is a bare `tsc` npm script with no metadata at all. Also supplies `inputs` to the apps — the vite plugin sets `cache` and `outputs` but **not** `inputs` |
| `typecheck` | **keep** | Same reason |
| `dev`, `preview` | **deleted** | Only the apps have these, and the plugin already sets `continuous: true`. Verified: `serve` is continuous despite never being named in `targetDefaults` |

### Plugin target-name options

Every `*TargetName` option has a default equal to the plain name:

```js
// @nx/vite/dist/src/plugins/plugin.js:339-344
buildTargetName ??= 'build';   serveTargetName ??= 'serve';
devTargetName   ??= 'dev';     previewTargetName ??= 'preview';
serveStaticTargetName ??= 'serve-static';   typecheckTargetName ??= 'typecheck';
// @nx/js/dist/src/plugins/typescript/util.js:28,32
buildDepsTargetName ?? 'build-deps';   watchDepsTargetName ?? 'watch-deps';
```

They rename the target the plugin creates — `buildTargetName: "bundle"` makes it
`nx bundle <project>`. Set them **only** to resolve a collision or express a preference;
otherwise use the string shorthand:

```json
"plugins": ["@nx/vite/plugin"]
```

### `nx.json` is a global input

Editing `nx.json` invalidates **every** cached task in the workspace. A `0/4 cache hit`
immediately after a config change is expected, not a bug.

### 0.6 Keeping npm scripts alongside inferred targets

Having npm scripts is fine. The thing that breaks is letting Nx turn a script into a **second
target with the same name as an inferred one** — that's what produced the `vite:build` mess.
`includedScripts` is the decoupler:

```jsonc
// apps/fleming/package.json
"scripts": {                   // for humans; each one delegates into Nx
  "dev": "nx serve",
  "build": "nx build",
  "preview": "nx preview",
  "typecheck": "nx typecheck"
},
"nx": { "includedScripts": [] }   // ...and Nx ignores them, so no duplicate targets
```

`nx build` with **no project argument** resolves the project from cwd, so the same script works
in every package. It also honours `dependsOn`, which is why delegating beats duplicating:

```
$ cd apps/fleming && npx nx build
NX  Successfully ran target build for project @nx-demo/fleming and 2 tasks it depends on
```

**Delegate (`"build": "nx build"`) vs duplicate (`"build": "vite build"`):**

| | Delegate | Duplicate |
|---|---|---|
| Caching | ✅ | ❌ |
| Builds dependencies first | ✅ | ❌ fails if libs unbuilt |
| Single source of truth | ✅ | ❌ drifts from the inferred target |
| Works without Nx | ❌ | ✅ |

Delegating is the right default here. `nx` is a devDependency, so it's always present.

Verified end state — same 8 targets, no duplicates, and **one** Nx banner per run
(nesting would show two):

```
$ npm run build --workspace @nx-demo/fleming      # → nx build → vite build
$ npm start --workspace @nx-demo/scripts          # → nx start → builds, then runs CLI
$ npm run build                                   # root → nx run-many -t build → 4 projects
```

`npm run build --workspaces` still works but spawns **4 serial Nx processes** — use the root
`npm run build` (`nx run-many -t build`) instead, which parallelises.

#### Hand-written targets run from the workspace root

`@nx-demo/scripts`'s `start` is the one hand-written target in the repo — the third source of
targets from §0. It needs an explicit `cwd`, unlike an npm script:

```json
"nx": {
  "includedScripts": [],
  "targets": {
    "start": {
      "executor": "nx:run-commands",
      "options": { "command": "node dist/cli.js", "cwd": "{projectRoot}" },
      "dependsOn": ["build"],
      "cache": false
    }
  }
}
```

Without `"cwd": "{projectRoot}"` it fails, because `nx:run-commands` defaults to the workspace
root:

```
Error: Cannot find module '/Users/…/nx-demo/dist/cli.js'
```

The `dependsOn: ["build"]` (no `^`) means *this project's own build* — so `npm start` on a clean
checkout builds first instead of failing. Note `{ "command": "…" }` as a bare target property is
shorthand that gives you no place to put `cwd`; use the explicit `executor` + `options` form when
you need one.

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

**All four projects** get their targets *inferred* by `@nx/vite/plugin` from their own
`vite.config.ts`. No `project.json` files anywhere.

| Project | Tags | Targets | Source |
|---|---|---|---|
| `@nx-demo/design` | `type:lib`, `scope:shared` | `build`, `serve`, `dev`, `preview`, `serve-static`, `typecheck`, `build-deps`, `watch-deps`, `lint` | inferred by `@nx/vite/plugin` + `@nx/eslint/plugin` |
| `@nx-demo/scripts` | `type:lib`, `scope:shared` | same 9, plus `start` | inferred, plus one hand-written target |
| `@nx-demo/fleming` | `type:app`, `scope:fleming` | same 9 | inferred |
| `@nx-demo/florey` | `type:app`, `scope:florey` | same 9 | inferred |

(Nx also auto-adds an `npm:private` tag to each, from `"private": true`.)

Every project **also has npm scripts** that delegate into Nx, so `npm run build` /
`npm start` work for anyone who doesn't know Nx — see §0.6.

Uniform across all four:

```
build      → vite build                        (vite v8.1.5)
typecheck  → tsc --noEmit -p tsconfig.json
lint       → eslint .                          (eslint 9.39.5)
```

The libs build in **Vite library mode**; `vite-plugin-dts` emits the `.d.ts` files that the apps
typecheck against. Note the libs also pick up meaningless `serve`/`dev`/`preview`/`serve-static`
targets — the plugin creates those unconditionally. Harmless; scope the plugin with
`include`/`exclude` globs on its registration entry if the noise ever matters.

### `nx.json`

```json
{
  "defaultBase": "master",
  "namedInputs": {
    "default": ["{projectRoot}/**/*", "sharedGlobals"],
    "production": ["default", "!{projectRoot}/**/*.md",
                   "!{projectRoot}/**/?(*.)+(spec|test).[jt]s?(x)?(.snap)",
                   "!{projectRoot}/tsconfig.spec.json", "!{projectRoot}/src/test-setup.[jt]s",
                   "!{projectRoot}/.eslintrc.json", "!{projectRoot}/eslint.config.mjs"],
    "sharedGlobals": ["{workspaceRoot}/tsconfig.base.json"]
  },
  "targetDefaults": {
    "build":     { "inputs": ["production", "^production"] },
    "typecheck": { "dependsOn": ["^build"], "inputs": ["default", "^production"] },
    "test":      { "cache": true }
  },
  "analytics": true,
  "plugins": ["@nx/vite/plugin", "@nx/eslint/plugin"]
}
```

(The two `production` exclusions for eslint configs were added by `nx add @nx/eslint`.)

`nx add @nx/eslint` originally wrote the eslint plugin in object form with
`"options": { "targetName": "lint" }`. That was redundant — `plugin.js:329` reads
`options?.targetName ?? 'lint'`, so `lint` is already the default. Removing it produced a
byte-identical `lint` target. Same lesson as the `*TargetName` block `nx add @nx/vite` wrote
(§4.1): **generators write their defaults out explicitly; check before believing an option is
load-bearing.** Use the object form only to override — a name collision, or `include`/`exclude`
globs to scope which projects a plugin applies to.

`targetDefaults` is down to exactly what the plugins do **not** provide. Measured, not
guessed — with the entries removed, `nx show project` reports:

| Property | `build` (@nx/vite) | `typecheck` (@nx/vite) | `lint` (@nx/eslint) |
|---|---|---|---|
| `cache` | ✅ `true` | ✅ `true` | ✅ `true` |
| `outputs` | ✅ `["{projectRoot}/dist"]` | n/a | ✅ `["{options.outputFile}"]` |
| `dependsOn` | ✅ `["^build"]` | ❌ **nothing** | n/a |
| `inputs` | ❌ **nothing** | ❌ **nothing** | ✅ **sets its own** |

Note the contrast: `@nx/eslint/plugin` **does** supply `inputs` — including
`{workspaceRoot}/eslint.config.mjs`, `{workspaceRoot}/tools/eslint-rules/**/*` and
`{ "externalDependencies": ["eslint"] }` — so `lint` needs no `targetDefaults` entry at all.
Editing the root ESLint config or bumping the `eslint` package correctly invalidates every
project's lint cache.

So `inputs` on both, and `dependsOn` on `typecheck` only. Dropping
`typecheck.dependsOn` breaks the build — verified:

```
$ rm -rf packages/*/dist && npx nx typecheck @nx-demo/fleming
src/App.tsx(1,24): error TS2307: Cannot find module '@nx-demo/design' or its
                                 corresponding type declarations.
```

Because the apps typecheck against the libs' **emitted `.d.ts`**, the libs must be built first.
`dev`/`preview` defaults were deleted earlier — the plugin sets `continuous: true` itself.
See §0 for how `targetDefaults` resolution works.

Root `package.json` has `"nx": { "includedScripts": [] }` so the root's own scripts do **not**
become Nx targets (otherwise `nx run-many -t build` would run `nx run-many -t build` recursively).

### Verified behaviour

| Scenario | Result |
|---|---|
| `nx run-many -t build`, cold | **1.6s** for 4 projects |
| same, warm | **48ms**, `4/4 cache hit (100%)` |
| `nx build @nx-demo/fleming` | "and 2 tasks it depends on" — lib builds ordered first |
| wipe all `dist/`, rebuild fleming | `3/3 cache hit` **and `dist/` restored from cache** — outputs are declared correctly |
| `nx run-many -t typecheck` | "4 projects and 2 tasks they depend on" (`^build` pulls in lib builds) |
| add `packages/design/README.md` | `4/4 cache hit` — nothing rebuilt (`production` excludes `*.md`) |
| edit `packages/design/src/Button.tsx` | `1/4 cache hit` — design + both apps rebuilt, scripts untouched |
| `nx show projects --affected --files=packages/design/src/Button.tsx` | `["@nx-demo/design","@nx-demo/fleming","@nx-demo/florey"]` |
| without `dependsOn: ["^build"]` | `nx build @nx-demo/fleming` **fails** — `design/dist` missing |

Cold-build history, same 4 projects, as a record of what each change bought:

| Setup | Cold | Notes |
|---|---|---|
| npm scripts only, no `dependsOn` | — | `nx build @nx-demo/fleming` **failed** |
| npm scripts + `targetDefaults` | 3.5s | working baseline, tsc for libs |
| `@nx/vite` added, scripts left in place | **7.1s** | double layer, nested Nx processes |
| `@nx/vite` on apps, scripts deleted | **1.6s** | npm-script spawn layer gone |
| `@nx/vite` on all four (libs in lib mode) | **1.4–4.1s** | current; cold timings vary a lot run-to-run once `vite-plugin-dts` is in play |

Warm is **67–203ms / 4-of-4 hit** regardless — the cold number only matters on a cache miss.
Cold numbers here are single unrepeated runs on one machine; treat them as rough, not benchmarks.

---

## 2. Command reference

### Run

```bash
npx nx <target> <project>                 # nx build @nx-demo/fleming
npx nx run <project>:<target>             # long form
npx nx run <project>:<target>:<config>    # with a named configuration

npx nx run-many -t build                  # every project with a build target
npx nx run-many -t build typecheck lint   # several targets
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

### 4.1 Inference plugins — ✅ adopted for the apps

```bash
npx nx add @nx/vite      # DONE — infers build/serve/preview/typecheck from vite.config.ts
npx nx add @nx/js        # not yet — would cover the two tsc libs
npx nx add @nx/eslint    # not yet — lint targets + module boundary rules
npx nx add @nx/react     # not yet — React generators
```

Plugins read your tool configs and **derive** targets with correct `inputs`/`outputs`
automatically. Registered under `plugins` in `nx.json`; each entry's `options` object renames
the inferred targets. Kill switch: `"useInferencePlugins": false`.

- **Gain:** less config, correct cache keys for free, and it skips the `npm run` spawn layer
  (3.5s → 1.6s cold here).
- **Cost:** targets are invisible in the filesystem. `nx show project <p> --json` is the only
  way to see them. "Where did this target come from?" gets harder.

#### ⚠️ The adoption trap (hit this once, cost an hour)

`nx add @nx/vite` **will not delete your existing npm scripts**, and it refuses to shadow them.
Because the apps had scripts named `build`/`dev`/`preview`/`typecheck`, the init generator:

1. renamed its own inferred targets out of the way → `vite:build`, `vite:dev`, `vite:preview`,
   `vite:typecheck`
2. rewrote the npm scripts to delegate into them → `"build": "nx vite:build"`

Result: **12 targets per app** in two parallel layers, and `nx build` spawning a *nested Nx
process* (two banners, two cache reports, one build). Cold build went 3.5s → **7.1s**.

It also installed `vite@^8` at the root while the apps still pinned `^7`, leaving two Vite
majors resolvable depending on cwd, plus `@nx/web` (for `serve-static`) and `jiti` (to load
`vite.config.ts`).

**Fix / how to do it right next time:** delete the npm scripts from the package's
`package.json` *first*, then run `nx add`. No collision → no prefixes → no delegation layer.
To repair after the fact: remove the scripts, rename the plugin's target options back to plain
names, align the tool version, and delete any `targetDefaults` entries the plugin now covers.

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

### 4.3 Tags + module boundaries — ✅ adopted

```bash
npx nx add @nx/eslint                              # plugin + eslint 9, registers the lint target
npm i -D @nx/eslint-plugin typescript-eslint       # the RULE lives in @nx/eslint-plugin
```

`nx add @nx/eslint` gives you `lint` targets but **not** the boundary rule — that ships in the
separate `@nx/eslint-plugin` package, and it wrote no ESLint config at all. Both were added by
hand. It also wrote a redundant `"options": { "targetName": "lint" }` on the plugin entry, since
removed — see §1.

#### The tag scheme

Two orthogonal axes. `type:` is the layer, `scope:` is the owner.

| Project | Tags |
|---|---|
| `@nx-demo/design` | `type:lib`, `scope:shared` |
| `@nx-demo/scripts` | `type:lib`, `scope:shared` |
| `@nx-demo/fleming` | `type:app`, `scope:fleming` |
| `@nx-demo/florey` | `type:app`, `scope:florey` |

Set via `"nx": { "tags": [...] }` in each `package.json` (or `project.json`).

#### The rule — root `eslint.config.mjs`

```js
import nx from '@nx/eslint-plugin';

export default [
  ...nx.configs['flat/base'],
  ...nx.configs['flat/typescript'],
  ...nx.configs['flat/javascript'],
  { ignores: ['**/dist', '**/out-tsc', '**/node_modules', '**/.nx'] },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx', '**/*.mjs'],
    rules: {
      '@nx/enforce-module-boundaries': ['error', {
        enforceBuildableLibDependency: true,
        allow: [],
        depConstraints: [
          { sourceTag: 'type:app',      onlyDependOnLibsWithTags: ['type:lib'] },
          { sourceTag: 'type:lib',      onlyDependOnLibsWithTags: ['type:lib'] },
          { sourceTag: 'scope:fleming', onlyDependOnLibsWithTags: ['scope:fleming', 'scope:shared'] },
          { sourceTag: 'scope:florey',  onlyDependOnLibsWithTags: ['scope:florey', 'scope:shared'] },
          { sourceTag: 'scope:shared',  onlyDependOnLibsWithTags: ['scope:shared'] },
        ],
      }],
    },
  },
];
```

**Rules AND together.** `fleming` matches both `type:app` and `scope:fleming`, so an import must
satisfy *both* rules. A project with **no matching sourceTag is unconstrained** — that's why
forgetting to tag a new project silently exempts it.

Available flat presets from `@nx/eslint-plugin`: `flat/base`, `flat/typescript`,
`flat/javascript`, `flat/react`, `flat/react-base`, `flat/react-typescript`, `flat/react-jsx`,
`flat/angular`, `flat/angular-template`.

Other constraint keys: `notDependOnLibsWithTags`, `allowedExternalImports`,
`bannedExternalImports`, `banTransitiveDependencies`. `"*"` matches any tag.

#### ⚠️ What it actually catches — tested, not assumed

| Violation | Caught? | Message |
|---|---|---|
| tag violation via package import (`fleming` → `@nx-demo/design` when disallowed) | ✅ | *A project tagged with "scope:fleming" can only depend on libs tagged with…* |
| app → app via **relative** path (`../../florey/src/App`) | ✅ | *Projects cannot be imported by a relative or absolute path, and must begin with a npm scope* |
| lib → app via **relative** path | ✅ | same |
| app → app via **package name** (`import '@nx-demo/florey'`) | ❌ | **silently passes** |
| deep import into lib internals (`@nx-demo/design/src/Button`) | ❌ | silently passes |

**Why the two misses:** the rule can only police an import it can map back to a project. The
apps have no `main`/`exports`/`types` in their `package.json` — they aren't importable packages —
so `@nx-demo/florey` looks like an unresolvable external specifier and gets skipped. Same for a
subpath that the lib's `exports` map doesn't expose.

In practice this is acceptable coverage: an app→app dependency can only be *written* as a
relative path (there's no entry point to import by name), and that form **is** caught. But do not
assume a green lint proves the graph is clean — confirm with `nx graph`.

Diagnosing "the rule isn't firing": `npx eslint --print-config <file>` shows whether
`@nx/enforce-module-boundaries` is in effect and with which `depConstraints`. If it's present and
still silent, the import isn't resolving to a project — not a config problem.

### 4.4 `nx release` — ✅ adopted for `design` only

#### The resolution rule that makes divergent versions work

**npm links the workspace copy if and only if the local version satisfies the declared range.
Otherwise it fetches from the registry.** That single rule is the whole mechanism:

| Local `design` | App's range | Resolves to |
|---|---|---|
| `2.1.0` | `^2.0.0` | **disk** — root symlink → `packages/design` |
| `2.1.0` | `^1.0.0` | **registry** — real directory at `apps/<app>/node_modules/@nx-demo/design` |

So a **breaking** bump is what pushes a pinned app onto the registry (its `^1` range stops
matching), and a **non-breaking** bump keeps it on disk (the range still matches, and it silently
picks up the new version). It is not the other way round.

#### Option A — implemented and verified end to end

Setup that was required:

```bash
npm i -D @nx/js@23.1.0        # NOT `nx add` — that runs an init generator that registers
                              # @nx/js/typescript and breaks typecheck (§5.11)
# remove "private": true from packages/design/package.json  → nx-release-publish target appears
npx nx g @nx/js:setup-verdaccio    # creates .verdaccio/config.yml + root project.json
```

`.npmrc` at the repo root points the scope at the local registry:

```
@nx-demo:registry=http://localhost:4873
//localhost:4873/:_authToken=local
```

The generated `.verdaccio/config.yml` sets `publish: $all`, so no real auth is needed.

**Start the registry — do NOT use the Nx target:**

```bash
# BROKEN with verdaccio 6: Package subpath './bin/verdaccio' is not defined by "exports"
#   npx nx local-registry
# use this instead:
node node_modules/verdaccio/bin/verdaccio --config .verdaccio/config.yml --listen 4873
```

The `@nx/js:verdaccio` executor also shells out to `yarn`, which fails if yarn isn't installed.

Release loop:

```bash
npx nx release version --specifier=major --stage-changes=false --git-commit=false --git-tag=false
npx nx build @nx-demo/design
npx nx release publish
```

(The three `--*=false` flags keep `nx release version` out of your git index and tags. Without
them it stages the changes; `nx release` proper also commits and tags.)

**Verified across three releases.** Registry holds `1.0.0, 2.0.0, 2.1.0, 3.0.0`;
fleming declares `^1.0.0`, florey declares `^2.0.0`, and **neither manifest was ever rewritten by
a release**:

| Local design | fleming `^1.0.0` | florey `^2.0.0` |
|---|---|---|
| `2.0.0` | registry 1.0.0 | **disk** 2.0.0 |
| `2.1.0` (minor) | registry 1.0.0 | **disk** 2.1.0 — picks it up automatically |
| `3.0.0` (breaking) | registry 1.0.0 | **registry 2.1.0** — falls back, stays on 2.x |

`nx run-many -t build typecheck lint` green across all four in every state.

Note florey lands on **2.1.0, not 2.0.0** — `^2.0.0` means "any 2.x" and 2.1.0 is the highest
published match. Use `~2.0.0` (2.0.x only) or exact `2.0.0` to pin harder.

#### Why a workspace link is not "locked" to a version

A natural assumption is that `package-lock.json` pins florey to whatever design version it first
resolved, so a minor bump shouldn't reach it without Nx rewriting something. That is true for a
**registry** dependency and false for a **workspace link** — they are different kinds of entry:

```
▸ apps/fleming/node_modules/@nx-demo/design      ← registry dep
    version : 1.0.0
    resolved: http://localhost:4873/.../design-1.0.0.tgz
    link    : false
      → genuinely pinned; npm won't move off 1.0.0 unless the range stops
        matching or you run `npm update`.

▸ node_modules/@nx-demo/design                   ← workspace link
    version : (none)         ←←← no version recorded at all
    resolved: packages/design
    link    : true
      → a pointer to a directory. Nothing to be locked to; it always
        follows whatever is on disk.
```

So while florey's range matched the local copy it had **no recorded version**, which is why it
tracked `2.0.0 → 2.1.0` with no lockfile update and no manifest change. (`nx release version` does
print `Updating npm lock file` after bumping, so real entries get refreshed too.)

#### What `preserveMatchingDependencyRanges` is actually for

It operates on a different layer than resolution:

| Layer | Meaning | Controlled by |
|---|---|---|
| `package.json` range | *policy* — what versions am I compatible with | `preserveMatchingDependencyRanges` |
| `package-lock.json` | *resolution* — what did I actually install | npm |

The option only rewrites the **declared range**, never the resolution. Its real use case is a
**published** package depending on another published package. `@acme/ui` declares
`@acme/core: ^1.2.0`; core releases `1.3.0` containing a function ui now calls:

- **`true`** (default) — ui keeps `^1.2.0`. Minimal churn, but the range now *lies*: a consumer
  who already has core 1.2.0 installs ui and gets a broken tree.
- **`false`** — ui's manifest becomes `^1.3.0`, honestly advertising the floor it was built
  against. More churn, correct metadata.

The trade is **churn vs. honest floors in what you publish**. It is irrelevant to local
disk-vs-registry resolution, and irrelevant here because the apps aren't in `release.projects` at
all.

#### Building before publish — two guards, both needed

`nx-release-publish` is inferred with `dependsOn: ["^nx-release-publish"]` — **not** `build`. Publish
without a fresh build and it ships whatever is on disk, or nothing at all. Proven: with `dist`
deleted, `nx release publish` succeeded and produced a **2-file tarball**:

```
21B   README.md
677B  package.json          ← no dist. Silently broken publish.
```

Guard 1 — `nx.json`, covers `nx release` and `nx release version`:

```json
"version": {
  "currentVersionResolver": "disk",
  "preVersionCommand": "npx nx build @nx-demo/design"
}
```

*"A command to run after validation of nx release configuration, but before versioning begins.
Useful for preparing build artifacts. If --dry-run is passed, the command is still executed, but
with the NX_DRY_RUN environment variable set to 'true'."*

Guard 2 — `packages/design/package.json`, covers **standalone `nx release publish`**, which
`preVersionCommand` does not touch:

```json
"nx": {
  "targets": {
    "nx-release-publish": {
      "executor": "@nx/js:release-publish",
      "dependsOn": ["build", "^nx-release-publish"]
    }
  }
}
```

**The `executor` line is mandatory — see §5.12.** Omitting it silently breaks publishing entirely.
Keep `^nx-release-publish` too; that entry is what publishes dependencies before dependents.

With both in place the tarball is correct (verified with `npm pack --dry-run`):

```
21B   README.md
170B  dist/Button.d.ts
86B   dist/index.d.ts
413B  dist/index.js
823B  package.json          ← 5 files
```

The double build costs nothing — the second is a cache hit.

#### Release loop

```bash
npx nx release --dry-run --first-release   # interactive; --first-release needed until a tag exists
npx nx release --yes                       # version → changelog → commit → tag → PUBLISH
rm -rf apps/*/node_modules && npm install
```

⚠️ **`nx release` does not publish unless you say yes.** From its help: *"Create a version and
release for the workspace, generate a changelog, and **optionally publish** the packages."*
Versioning, changelog, commit and tag all happen unconditionally; publish sits behind a
confirmation prompt. Answer it, pass `-y` / `--yes`, or run `nx release publish` afterwards.
`--skip-publish` answers no for you.

The failure mode is quiet: you end up with a git tag and a bumped `package.json` for a version
that was never published. Check with:

```bash
git tag -l | tail -3
curl -s http://localhost:4873/@nx-demo%2fdesign \
  | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{const j=JSON.parse(d);console.log(Object.keys(j.versions).join(', '))})"
```

If a tag exists with no matching registry version, that release didn't publish. You cannot
re-publish it once `package.json` has moved on — `git checkout <tag>` and publish from there, or
accept the gap (harmless).

Granular, keeping git untouched:

```bash
npx nx release version --specifier=minor --stage-changes=false --git-commit=false --git-tag=false
npx nx release publish
```

⚠️ **`npm` does not reliably prune stale nested `node_modules`.** After changing florey's range
from `^1.0.0` to `^2.0.0`, a phantom `apps/florey/node_modules/@nx-demo/design@1.0.0` survived
`npm install` even though the lockfile had no entry for it — making it look like the range change
had no effect. Always `rm -rf apps/*/node_modules` before re-resolving, or trust the lockfile over
the directory listing.

#### ✅ Nx's graph IS version-aware (corrected)

> An earlier revision of this file claimed the opposite — that the graph ignores the pin and
> `affected` always over-selects. **That was wrong**, measured with a stale graph cache. Always
> `npx nx reset` before trusting a graph observation.

Nx resolves each import through the **actual `node_modules` tree**. When
`import '@nx-demo/design'` lands on a registry tarball it becomes an *external* node and **no
internal edge is created**; when it lands on the workspace symlink, the edge exists. Measured
after `nx reset`, with local design at `5.0.0`:

```
fleming  ^1.0.0 → REGISTRY 1.0.0 (nested real dir)   →  edges: ["@nx-demo/scripts"]
florey   ^5.0.0 → DISK 5.0.0 (workspace symlink)     →  edges: ["@nx-demo/design","@nx-demo/scripts"]

$ npx nx show projects --affected --files=packages/design/src/Button.tsx
["@nx-demo/design","@nx-demo/florey"]        ← fleming correctly absent
```

**The graph follows resolution, so changing the version changes the graph.** Writing `6.0.0` into
`packages/design/package.json` and re-running `npm install` pushes florey onto the registry and the
edge disappears:

| local design | florey resolves | design→florey edge | `affected` |
|---|---|---|---|
| `5.0.0` | DISK 5.0.0 | present | `[design, florey]` |
| `6.0.0` | REGISTRY 5.0.0 | **gone** | **`[design]`** |

This is the lever for CI selection — see *CI with pinned dependents* below.

#### ⚠️ `.npmrc` makes the repo depend on a running registry

With `@nx-demo:registry=http://localhost:4873` committed and any app pinned to a published
version, **`npm install` fails unless verdaccio is running.** That breaks CI and any fresh clone.
For anything beyond a local experiment, point the scope at a real registry (npm, GitHub Packages)
instead of localhost.

#### CI with pinned dependents

**The problem.** A PR makes a breaking change to `design` (`fix(design)!: …`). The version bump
only happens on trunk at release time, so *inside the PR* design's manifest still says `5.0.0`.
florey declares `^5.0.0`, which still matches, so florey links to the **local, already-broken**
source and its build fails — even though after release florey will pin to a 5.x tarball and be
fine. The PR's tree represents a state that will never exist.

**The fix — apply the bump before installing.** Don't try to feed anything into `nx affected`;
make the tree coherent and the graph follows (§4.4).

```bash
# 1. capture the PR's real changed files BEFORE mutating anything
FILES=$(git diff --name-only origin/master...HEAD | paste -sd, -)

# 2. apply the version bump that merging will apply
npx nx release version --stage-changes=false --git-commit=false --git-tag=false

# 3. re-resolve — pinned dependents fall back to their registry tarballs
npm install

# 4. affected against the PR's files, on the post-bump graph
npx nx affected -t lint typecheck build --files="$FILES"
```

Prerequisites:

- **`specifierSource` must not be `prompt`** — that's the default and it *hangs a CI job*. Now set
  to `"conventional-commits"` so the bump is derived from `feat:` / `fix:` / `!` commits.
  ⚠️ It **forces `currentVersionResolver: "git-tag"`**:
  ```
  NX  Invalid currentVersionResolver "disk" ... Must be "git-tag" when
      "specifierSource" is "conventional-commits"
  ```
  Inherent — the bump is computed relative to the last release, so the current version has to come
  from the tag. Consequence: `releaseTag.pattern` becomes **load-bearing**, since version
  resolution now parses `@nx-demo/design@5.0.0` with it. Changing the pattern orphans every
  existing tag. `fallbackCurrentVersionResolver: "disk"` is set so a project with no tag yet reads
  its manifest instead of erroring.
  Verified non-interactive:
  ```
  @nx-demo/design 🏷️  Resolved the current version as 5.0.0 from git tag "@nx-demo/design@5.0.0"
  @nx-demo/design 🚫 No changes were detected using git history and the conventional commits standard
  ```
  Also note: **a release with no `feat`/`fix`/breaking commits is a silent no-op**, not an error.
  Customise which types bump what via `release.conventionalCommits.types` / `useCommitScope`.
- `fetch-depth: 0`, and the registry must be reachable (§4.4 `.npmrc` warning).

⚠️ **Why step 4 uses `--files` and not `--base`/`--head`.** Step 3 rewrites `package-lock.json`,
and a lockfile change makes **every** project affected:

```
$ npx nx show projects --affected --files=package-lock.json
["nx-demo","@nx-demo/scripts","@nx-demo/fleming","@nx-demo/florey","@nx-demo/design"]
```

Driving `affected` off a git range after step 3 would therefore re-select everything and defeat the
whole exercise. Capture the file list first, use it explicitly.

⚠️ **npm lockfile stickiness is asymmetric.** Once a registry resolution is written into the lock,
`npm install` keeps it even after the workspace copy would satisfy the range again. Restoring
design `6.0.0 → 5.0.0` left florey on registry `5.0.0` instead of relinking to disk. npm
re-resolves when the current resolution becomes *invalid*, but does not optimise back. Delete the
lock entry (or `rm -rf apps/*/node_modules && rm package-lock.json`) if you need the link back.
Note `npm ci` is not a substitute in step 3 — it refuses to run when `package.json` and the lock
disagree, which is exactly the state step 2 creates.

#### Does skipping the pinned app hide real breakage?

No — it defers it to the right place. A pinned app builds against its **old** tarball, so a
breaking change upstream genuinely cannot affect it. The incompatibility surfaces when somebody
moves that app's range, and *that* is a change to the app, so `affected` selects it and CI checks
it then.

This repo is the worked example. History:

```
ed9efbe feat(design): add new component          ← added ButtonText, published 4.2.0
3f2bf78 fix(design)!: remove the ButtonText…     ← breaking, published 5.0.0
```

`apps/florey/src/App.tsx` still does `import { Button, ButtonText } from '@nx-demo/design'`, and
only `4.2.0` ever exported `ButtonText`:

```
4.1.0   no ButtonText
4.2.0   HAS ButtonText
5.0.0   no ButtonText
```

florey's committed range is `^5.0.0`, so it now fails with
`error TS2305: Module '"@nx-demo/design"' has no exported member 'ButtonText'`. That is CI working
correctly: the range was moved to a major that dropped the API florey uses. Fix is either
`^4.0.0` (resolves 4.2.0, keeps working) or drop the `ButtonText` import from florey.

#### 🔎 Is this approach right? — findings from researching it (Aug 2026)

Researched whether Nx has a first-class solution, or whether there's an established practice.
Short answer: **Nx has no documented answer for this pattern, and the mainstream answer to the
underlying problem is a different technique entirely.**

**1. Nx's own decision doc doesn't cover it.**
[Dependency Management Strategies](https://nx.dev/docs/concepts/decisions/dependency-management)
documents exactly two strategies — *independently maintained dependencies* (per-project
`package.json`) and *single version policy* (root `package.json` as source of truth). It says Nx
supports both and that single version policy "typically [results] in less total work" long-term.
It does **not** discuss apps in the same repo consuming different *published* versions of an
internal library. That scenario is absent from the docs.

**2. The `workspace:` protocol shows the intended design.** Nx's convention for internal deps is
`workspace:*`, which literally means *"this project is in the same repository and not an npm
package."* Only **pnpm and bun** swap it for a real version at publish time; npm can't, which is
why this repo hand-writes concrete ranges instead. There's an open request to *restore*
`workspace:`/`file:` references after publishing
([nx#20978](https://github.com/nrwl/nx/issues/20978)) precisely because that round-trip is awkward.

**3. Version plans are a better bump source than parsing a dry-run.** The one genuinely useful
feature for the CI recipe. A PR drops a markdown file in `.nx/version-plans/`:

```markdown
---
design: major
---
Removed the ButtonText component.
```

- `nx release plan` generates it interactively
- `nx release plan:check` validates in CI that every touched project has a plan, exits non-zero
  otherwise, and accepts the same `--base`/`--head` options as `nx affected`
- `ignorePatternsForPlanCheck` excludes files that shouldn't require a plan (tests, etc.)

So the intended bump becomes **declared, reviewable data inside the PR** instead of something
parsed out of `nx release version --dry-run` stdout. **But** the version is still applied *only at
release time* — the docs call a version plan "a *plan* to version; a plan which will be *applied*
sometime in the future." It does not remove step 2 of the CI recipe; it just makes the bump you
apply trustworthy. See
[File Based Versioning](https://nx.dev/docs/guides/nx-release/file-based-versioning-version-plans).

**4. This corner of Nx is rough.** Issues clustering around this workflow:

| Issue | Reported problem |
|---|---|
| [#34211](https://github.com/nrwl/nx/issues/34211) | since v22, "relevant commits" for a project are computed via `nx affected` rather than touched files → regressions for `independent` projects |
| [#28336](https://github.com/nrwl/nx/issues/28336) | release doesn't propagate the new version to dependent projects |
| [#20978](https://github.com/nrwl/nx/issues/20978) | restore `workspace:`/`file:` references after publishing |
| [#17186](https://github.com/nrwl/nx/discussions/17186) | CI that can't commit to main ends up publishing packages depending on `0.0.0` |
| [#22073](https://github.com/nrwl/nx/issues/22073) | `nx release` not pushing version changes to source control in CI |

**5. Nothing documents the "apply the bump before install" trick.** Found no prior art for it.
The recipe above is bespoke to this repo, not an established practice — weigh that accordingly.

**6. The mainstream answer is Parallel Change, not version pinning.**
[Parallel Change](https://www.martinfowler.com/bliki/ParallelChange.html) (expand / migrate /
contract) is the standard pattern for a backward-incompatible change whose consumers can't all
migrate at once:

1. **Expand** — add the new API alongside the old; deprecate the old. Non-breaking → minor release.
2. **Migrate** — move consumers over, one PR at a time, on their own schedule.
3. **Contract** — remove the old API once nothing uses it. The breaking release now costs nothing.

And the reason this fits a monorepo specifically: the selling point is that a breaking change in a
shared library and the fix in every consumer **land in the same PR**. Pinning consumers inside a
monorepo deliberately gives that up — reintroducing polyrepo coordination costs while still paying
monorepo tooling costs.

**This repo is a textbook counter-example.** Commit `3f2bf78 fix(design)!: remove the ButtonText
component` performed *contract* with no *migrate* phase, while `florey` still imported
`ButtonText`. Parallel Change would have been: deprecate `ButtonText` → update florey → remove it.
Every commit green, no pinning, no CI gymnastics, no verdaccio.

**Assessment.** If there's no hard external constraint, **drop the pinning**: single version policy
plus Parallel Change makes both CI problems not exist — no false failures, no unnecessary builds,
no bump-before-install step, no `--files` workaround for lockfile churn, no registry dependency in
CI. Keep pinning only for a real constraint (florey on a frozen release train, or an external team
consuming `design` so real published majors are needed anyway). If you keep it, switch the bump
source to **version plans** and add `nx release plan:check` to PR CI.

Worth stating plainly: this took a bespoke recipe, two npm quirks (lockfile stickiness, stale
nested `node_modules`), a `--files` workaround, and a running registry. That's not Nx being
deficient — it's friction from using a monorepo to do polyrepo versioning.

#### Distribution options, for reference

| Option | What it takes | Trade-off |
|---|---|---|
| **A. Publish design, apps pin ranges** (current) | as above | Real divergence, and `affected` correctly skips pinned apps (the graph is version-aware). But a pinned app stops testing against HEAD, and this is undocumented territory — see the research findings above |
| **B. Extract design to its own repo** | separate repo + release cadence | Cleanest expression of independent versioning. Loses atomic cross-project changes |
| **C. Stay single-version** | revert apps to `"*"`, re-add `private: true` | Both apps track HEAD. Versions/tags/changelogs still produced for external consumers |

**"apps always use latest `scripts`" needs no configuration** — `"@nx-demo/scripts": "*"` plus the
workspace symlink already means HEAD, and `scripts` keeps `"private": true` so it has no
`nx-release-publish` target at all. It is structurally unpublishable, not merely excluded.

#### Commands

```bash
npx nx release                 # version + changelog + publish, interactive
npx nx release --dry-run       # always start here
npx nx release version         # just bump
npx nx release changelog       # just changelog
npx nx release publish         # just publish
npx nx release plan            # create a version-plan file (changeset style)
npx nx release plan:check      # CI: fail if a PR has no version plan
```

#### Current config — design only

```json
"release": {
  "projects": ["@nx-demo/design"],
  "projectsRelationship": "independent",
  "releaseTag": { "pattern": "{projectName}@{version}" },
  "version": { "currentVersionResolver": "disk" },
  "changelog": { "workspaceChangelog": false, "projectChangelogs": true }
}
```

`design` is versioned; `scripts` and both apps are not.

**`updateDependents` is left at its default (`"auto"`) deliberately** — because
`release.projects` already scopes the release to `design` alone, there are no in-scope dependents
for it to act on. Verified by dry-run at both bump levels: *only*
`packages/design/package.json` is rewritten, and the apps' ranges are never touched.

Control experiment that proves the scoping is what does it — temporarily adding `fleming` to
`release.projects` and bumping `design` by a major:

```
NX  "preserveMatchingDependencyRanges" is enabled for "dependencies" and the new version
    "^2.0.0" is outside the current range for "@nx-demo/design" in manifest
    "apps/fleming/package.json". Please update the range before releasing.
```

So with the apps in scope Nx **refuses** rather than silently migrating a range across a major
boundary. Three distinct behaviours to keep straight:

| `release.projects` | Bump | Result |
|---|---|---|
| design only | minor | design bumped, apps untouched |
| design only | major | design bumped, apps untouched |
| design + fleming | major | **hard error**, asks you to update the range by hand |

Relevant defaults: `updateDependents: "auto"`, `preserveMatchingDependencyRanges: true`
(*"the new version will be '1.2.0' and the current range in dependents is already '^1.0.0',
therefore the manifest file is not updated"*), `preserveLocalDependencyProtocols: true`.

`release.projectsRelationship` (schema enum: `"fixed" | "independent"`):

| Value | Behaviour |
|---|---|
| `"fixed"` (default) | All projects move to one shared version. One changelog, one git tag (`v1.2.0`). Angular-style |
| `"independent"` | Each project versions on its own. Per-project tags (`@nx-demo/design@1.2.0`). Pair with `changelog.projectChangelogs: true` |

Top-level `release` keys (23.1.0 schema): `projects`, `groups`, `changelog`,
`conventionalCommits`, `projectsRelationship`, `git`, `version`, `versionPlans`, `releaseTag`,
`docker`. **It is `releaseTag: { pattern }`** — sub-keys `pattern`, `checkAllBranchesWhen`,
`requireSemver`, `preferDockerVersion`, `strictPreid`. (An earlier revision of these notes said
`releaseTagPattern`; that key does not exist in 23.1.0.)

`release.version` sub-options: `conventionalCommits`, `git`, `preVersionCommand`,
`specifierSource` (`prompt | conventional-commits | version-plans`), `manifestRootsToUpdate`,
`currentVersionResolver` (`registry | disk | git-tag | none`), `currentVersionResolverMetadata`,
`fallbackCurrentVersionResolver`, `versionPrefix` (`auto | '' | ~ | ^ | =`), `deleteVersionPlans`,
`updateDependents` (`never | auto | always`), `logUnchangedProjects`,
`preserveLocalDependencyProtocols`, `preserveMatchingDependencyRanges`,
`adjustSemverBumpsForZeroMajorVersion`, `applyPreidToDependents`, `versionActions`,
`versionActionsOptions`.

`release.changelog` sub-options: `workspaceChangelog`, `projectChangelogs`, `automaticFromRef`,
`git`.

#### ⚠️ Four things that bit during setup

1. **`adjustSemverBumpsForZeroMajorVersion` defaults to `true`.** While a package is on `0.x`,
   every bump is demoted one level. Verified on `design@0.0.1`:
   `--specifier=major → 0.1.0`, `--specifier=minor → 0.0.2`. Normal semver only resumes at
   `1.0.0`. Set it to `false`, or bump design to `1.0.0`, if that surprises you.
2. **Publishing is blocked twice over.**
   ```
   NX  ...matched for publishing but do not have the "nx-release-publish" target:
   - @nx-demo/design
   ...caused by either not having a plugin such as "@nx/js" installed,
      or having "private": true set in your package.json
   ```
   Versioning and changelogs work fine on a private package — only `nx release publish` needs
   `private` removed **and** `@nx/js` installed (or a hand-written `nx-release-publish` target).
3. **The first changelog needs `--first-release`.** Otherwise:
   `Unable to determine the previous git tag.` Alternative: set `changelog.automaticFromRef: true`.
4. **`nx release version` reformats `package.json`.** Nx's JSON writer expands single-line arrays,
   so `"files": ["dist"]` and `"tags": ["type:lib", "scope:shared"]` become multi-line. Harmless,
   but it shows up as diff noise on the first release.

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
- run: npx nx affected -t lint typecheck build --parallel=3
```

Without `nx-set-shas`, do it manually: `--base=origin/master --head=HEAD`.

⚠️ **This minimal pipeline does not work while any app pins a published `design` version.** `npm ci`
needs the registry reachable, and `--base`/`--head` selection has the version-bump timing problem.
See *CI with pinned dependents* in §4.4 for the variant that handles it — and the research findings
there for why you might not want to be in that situation at all.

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
   Nx's `dependsOn: ["^build"]` is what actually makes ordering correct. (Moot now that the
   scripts delegate to `nx`, but it's why the root script is `nx run-many` and not `--workspaces`.)
4. **The `nx-demo-stamp` bin symlink needs a second `npm install`.** On a fresh clone,
   `dist/cli.js` doesn't exist during the first install, so npm skips the link. Order:
   `npm install && npx nx run-many -t build && npm install`.
4b. **Vite writes `bin` output as mode 644 → `Permission denied`.** tsc had the same problem, but
   npm's install-time bin linking papered over it; once Vite regenerates the file on every build
   the exec bit is lost again. Fixed with a 10-line inline Vite plugin
   (`nx-demo:chmod-cli` in `packages/scripts/vite.config.ts`) that chmods `0o755` in
   `writeBundle`. The Nx cache **does** preserve file modes on restore — verified: wipe `dist`,
   rebuild from a 1/1 cache hit, `cli.js` comes back `-rwxr-xr-x`.
4c. **The CLI shebang comes from a rollup `banner`, not the source file.** It's emitted only for
   the `cli` chunk (`banner: (chunk) => chunk.name === 'cli' ? '#!/usr/bin/env node' : ''`) so
   the library entry stays clean. Verified `dist/index.js` starts with `//#region src/index.ts`,
   not a shebang.
5. **Libs ship built `dist/`**, so apps can't build until libs are built. That's the whole
   reason `dependsOn` matters here. Pointing lib `main` at `src/index.ts` would remove the
   constraint but make the packages bundler-only.
6. **`dist` is gitignored, which is load-bearing.** Nx excludes gitignored files from hashing,
   so generated output doesn't pollute cache keys. Un-ignoring `dist` would break that.
7. **`analytics: true`** is set in `nx.json` (you opted in at `nx init`). Set to `false` to
   opt out — there's no `NX_*ANALYTICS*` env var in `node_modules/nx/src`.
8. **`.nx/installation/` and `.nx/nxw.js`** are orphans from the first `nx init` attempt
   (standalone mode). Safe to `rm -rf`.
9. **`nx add <plugin>` collides with same-named npm scripts** — see §4.1. Delete the scripts
   before adding the plugin, not after.
10. **Root `dev:fleming` is `nx serve`, not `nx dev`** — the inferred serve target is `serve`
    (both exist; `dev` is an alias the plugin also creates). Every project's npm scripts now
    delegate into Nx — see §0.6.
11. **`nx release` does not publish unless you confirm.** Version + changelog + commit + tag are
    unconditional; publish is behind a prompt. Use `--yes`, or `nx release publish` after. A tag
    with no matching registry version means that release never published — see §4.4.
12. **🔥 Overriding an inferred target in `package.json` REPLACES it — respecify the `executor`.**
    Unlike `targetDefaults` (which only fills gaps), a target declared under
    `"nx": { "targets": {...} }` wins wholesale. Omit `executor` and Nx defaults it to
    **`nx:noop`** — a target that does nothing and **exits 0**. This was written to add a build
    dependency to publishing:
    ```json
    "nx-release-publish": { "dependsOn": ["build", "^nx-release-publish"] }   // ← BROKEN
    ```
    Result: `nx show project` reported `"executor": "nx:noop"`, and two full releases (4.0.0 and
    4.1.0) versioned, changelogged, committed and tagged — then "published" in **1ms** with a
    success message while nothing reached the registry. `--skip-nx-cache` didn't help, because
    caching was never the problem. 4.0.0 is permanently absent from the registry as a result.
    Fix — name the executor:
    ```json
    "nx-release-publish": {
      "executor": "@nx/js:release-publish",
      "dependsOn": ["build", "^nx-release-publish"]
    }
    ```
    **Diagnostic:** when a target succeeds suspiciously fast, print its executor with
    `nx show project <p> --json` *before* suspecting the cache. `nx:noop` is the tell.
    Note `npm pack --dry-run` does **not** catch this — it exercises npm directly and passes
    happily while the Nx publish path is dead.

---

## 6. Suggested next steps

1. **Decide whether to keep the version pinning at all** (§4.4 research findings). Recommended:
   drop it in favour of single version policy + Parallel Change, which removes the whole class of
   CI problem. If keeping it, move the bump source to **version plans** and add
   `nx release plan:check` to PR CI.
2. **Resolve the current `ButtonText` breakage** — `apps/florey` has an *uncommitted* range bump to
   `^5.0.0`, but `5.0.0` dropped `ButtonText` which florey still imports. Either revert to
   `^4.0.0` (resolves 4.2.0, which has it) or drop the import.
3. `nx release` with `projectsRelationship` (§4.4) — the versioning decision.
2. Consider raising `@typescript-eslint/no-non-null-assertion` to `error` and fixing the two
   `document.getElementById('root')!` call sites, or silencing it — it currently warns on every
   lint run in both apps.
3. Tighten the `allow: []` escape list only if you hit a legitimate exception; keeping it empty is
   the stricter default.
4. TS project references + `nx sync` (§4.5) — would let the apps typecheck against lib
   **source** instead of emitted `.d.ts`, which removes the `typecheck.dependsOn: ["^build"]`
   requirement and the `vite-plugin-dts` round-trip.
