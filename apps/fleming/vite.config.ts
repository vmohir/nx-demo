import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// mirrors "baseUrl": "." in tsconfig.json — Vite does not read tsconfig paths
const fromAppRoot = (segment: string) =>
  fileURLToPath(new URL(`./${segment}/`, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: /^domains\//, replacement: fromAppRoot('domains') },
      { find: /^src\//, replacement: fromAppRoot('src') },
    ],
  },
  server: { port: 4200 },
});
