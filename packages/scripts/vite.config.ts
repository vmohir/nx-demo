import { chmodSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import dts from 'vite-plugin-dts';

/**
 * Vite writes output as mode 644, but `bin` entries have to be executable.
 * npm only sets the exec bit during `npm install`, so without this the CLI
 * breaks every time it is rebuilt.
 */
const executableCli: Plugin = {
  name: 'nx-demo:chmod-cli',
  writeBundle(outputOptions, bundle) {
    if (!outputOptions.dir) return;
    for (const file of Object.values(bundle)) {
      if (file.name === 'cli') {
        chmodSync(join(outputOptions.dir, file.fileName), 0o755);
      }
    }
  },
};

export default defineConfig({
  plugins: [dts({ include: ['src'] }), executableCli],
  build: {
    target: 'node22',
    lib: {
      entry: { index: 'src/index.ts', cli: 'src/cli.ts' },
      formats: ['es'],
    },
    rollupOptions: {
      external: [/^node:/],
      output: {
        // keep the CLI directly executable; library entry must stay clean
        banner: (chunk) => (chunk.name === 'cli' ? '#!/usr/bin/env node' : ''),
      },
    },
  },
});
