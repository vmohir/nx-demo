import nx from '@nx/eslint-plugin';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Inside Fleming every import is written from the app root ("src/App",
// "domains/appointments/src/appointments") — see baseUrl in apps/fleming/tsconfig.json
// and the matching aliases in apps/fleming/vite.config.ts.
//
// Nx's own boundary rule cannot police this: it only reads paths from the root
// tsconfig.base.json, so it never resolves a "domains/..." specifier. Deliberately
// left that way — teaching it those paths would make it flag every intra-domain
// import with noSelfCircularDependencies ("use relative imports instead"), which is
// the opposite of what we want here. Path *shape* is enforced below instead; Nx
// still owns which projects may depend on which.
// `files` globs stay workspace-relative; the scan must not be, because each
// project's lint target runs with cwd set to that project's root.
const FLEMING_DOMAINS = 'apps/fleming/domains';
const domains = readdirSync(
  fileURLToPath(new URL(`./${FLEMING_DOMAINS}`, import.meta.url)),
  { withFileTypes: true }
)
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

const noRelativeImports = {
  group: ['.', '..', './*', '../*', './**', '../**'],
  message:
    'Relative imports are banned in Fleming. Write the path from the app root, e.g. "domains/appointments/src/appointments".',
};

const useTheEntryPoint = (banned) => ({
  group: banned.flatMap((d) => [`domains/${d}`, `domains/${d}/**`]),
  message:
    'Reach another domain through its package entry point (e.g. "@nx-demo/fleming-patients"), never a "domains/..." path.',
});

export default [
  ...nx.configs['flat/base'],
  ...nx.configs['flat/typescript'],
  ...nx.configs['flat/javascript'],
  {
    ignores: ['**/dist', '**/out-tsc', '**/node_modules', '**/.nx'],
  },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx', '**/*.mjs'],
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        {
          // a buildable project may not depend on a non-buildable one
          enforceBuildableLibDependency: true,
          // escape hatch for import paths that should never be checked
          allow: [],
          // every rule whose sourceTag matches must be satisfied (they AND together)
          depConstraints: [
            // --- layering: apps consume domains + libs, nothing consumes an app ---
            {
              sourceTag: 'type:app',
              onlyDependOnLibsWithTags: ['type:domain', 'type:lib'],
            },
            // a domain is a vertical slice of one app: it may use shared libs and
            // — where explicitly allowed below — a sibling domain. Never an app.
            {
              sourceTag: 'type:domain',
              onlyDependOnLibsWithTags: ['type:lib', 'type:domain'],
            },
            // Cross-domain edges are declared one domain at a time, and they are
            // DIRECTED: listing patients here does not let patients reach back.
            // Rules AND together, so each domain's line is the full allow-list of
            // what it may reach — a domain with no line here is unconstrained, so
            // every new domain needs one.
            {
              sourceTag: 'domain:appointments',
              onlyDependOnLibsWithTags: ['type:lib', 'domain:patients'],
            },
            {
              sourceTag: 'domain:patients',
              onlyDependOnLibsWithTags: ['type:lib'],
            },
            {
              sourceTag: 'type:lib',
              onlyDependOnLibsWithTags: ['type:lib'],
            },
            // --- ownership: an app and its domains stay inside their own scope ---
            {
              sourceTag: 'scope:fleming',
              onlyDependOnLibsWithTags: ['scope:fleming', 'scope:shared'],
            },
            {
              sourceTag: 'scope:florey',
              onlyDependOnLibsWithTags: ['scope:florey', 'scope:shared'],
            },
            {
              sourceTag: 'scope:shared',
              onlyDependOnLibsWithTags: ['scope:shared'],
            },
          ],
        },
      ],
    },
  },
  // the Fleming shell: app-rooted imports, and domains only via their entry points
  {
    files: ['apps/fleming/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [noRelativeImports, useTheEntryPoint(domains)] },
      ],
    },
  },
  // each domain: app-rooted imports, its own "domains/<self>/..." paths allowed,
  // every sibling's banned. Generated, so a new domain is covered the moment it exists.
  ...domains.map((domain) => ({
    files: [`${FLEMING_DOMAINS}/${domain}/**/*.{ts,tsx}`],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            noRelativeImports,
            useTheEntryPoint(domains.filter((d) => d !== domain)),
          ],
        },
      ],
    },
  })),
];
