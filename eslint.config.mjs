import nx from '@nx/eslint-plugin';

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
];
