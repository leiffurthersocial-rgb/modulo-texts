import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const page = (name: string) => fileURLToPath(new URL(name, import.meta.url));

export default defineConfig({
  plugins: [react()],
  worker: { format: 'es' },
  build: {
    target: ['safari18', 'chrome120', 'firefox121', 'edge120'],
    rollupOptions: { input: { main: page('index.html'), check: page('check.html') } },
  },
  test: { include: ['src/**/*.test.ts'] },
});
