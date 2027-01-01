import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

const page = (name: string) => fileURLToPath(new URL(name, import.meta.url));

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // A new version waits until someone asks for it, so a page that is open never loses its files.
      registerType: 'prompt',
      injectRegister: false,
      manifest: {
        id: '/',
        name: 'Modulo Texts',
        short_name: 'Modulo',
        description: 'A calm word processor for scientific writing',
        start_url: '/',
        display: 'standalone',
        background_color: '#e3e9e0',
        theme_color: '#f8faf7',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['index.html', 'assets/*.{js,mjs,css}', 'assets/KaTeX*.woff2', 'fonts/*.woff2', 'icons/*'],
        maximumFileSizeToCacheInBytes: 4_000_000,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/check/],
        // The PDF engine and its fonts are stored separately, see src/export/typst/download.ts.
      },
    }),
  ],
  worker: { format: 'es' },
  build: {
    target: ['safari18', 'chrome120', 'firefox121', 'edge120'],
    rollupOptions: { input: { main: page('index.html'), check: page('check.html') } },
  },
  test: { include: ['src/**/*.test.ts'] },
});
