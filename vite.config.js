import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { createHash } from 'node:crypto'
import { createPwaWorkerVersionSource } from './scripts/pwa-worker-version-source.mjs'
import { createManifestCacheRepairSource } from './scripts/pwa-manifest-cache-source.mjs'
import { pinnedVersionEntryPlugin } from './scripts/pwa-version-entry.mjs'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const releaseId = process.env.PROJED_RELEASE_ID;
  const shellVersion = releaseId
    ? `release:${releaseId}`
    : `build:${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const workerVersionFile = `assets/pwaWorkerVersion-${createHash('sha256').update(shellVersion).digest('hex').slice(0, 16)}.js`;
  const manifestRepairSource = createManifestCacheRepairSource();
  const manifestRepairFile = `assets/pwaManifestCache-${createHash('sha256').update(manifestRepairSource).digest('hex').slice(0, 16)}.js`;
  return ({
  ...(mode === 'production' && !process.env.PROJED_RELEASE_ID
    ? (() => { throw new Error('DEV-097: sealed production build requires PROJED_RELEASE_ID.'); })()
    : {}),
  // DEV-083 P0: sealed production builds point Vite at an isolated env directory,
  // preventing root .env.local auto-loading and parent-process collisions.
  envDir: process.env.PROJED_RELEASE_ENV_DIR || process.cwd(),
  define: mode === 'production'
    ? {
        'import.meta.env.VITE_SUPABASE_AUTH_MODE': JSON.stringify('oauth-google'),
        'import.meta.env.VITE_SUPABASE_AUTO_TEST_LOGIN': JSON.stringify('false'),
        'import.meta.env.VITE_SUPABASE_TEST_EMAIL': JSON.stringify(''),
        'import.meta.env.VITE_SUPABASE_TEST_PASSWORD': JSON.stringify(''),
        'import.meta.env.VITE_PROJED_RELEASE_ID': JSON.stringify(process.env.PROJED_RELEASE_ID || ''),
      }
    : undefined,
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'projed-app-shell-meta',
      transformIndexHtml(html) {
        return html.replace('</head>', `    <meta name="projed-shell-version" content="${shellVersion}" />\n  </head>`);
      },
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: manifestRepairFile, source: manifestRepairSource });
        this.emitFile({
          type: 'asset',
          fileName: workerVersionFile,
          source: createPwaWorkerVersionSource(shellVersion),
        });
        this.emitFile({
          type: 'asset',
          fileName: 'app-shell-meta.json',
          source: `${JSON.stringify({ schemaVersion: 1, version: shellVersion })}\n`,
        });
      },
    },
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/*.png'],
      manifest: false,
      workbox: {
        importScripts: [`/${workerVersionFile}`, `/${manifestRepairFile}`],
        cacheId: `projed-${process.env.PROJED_RELEASE_ID || 'test'}`,
        cleanupOutdatedCaches: false,
        clientsClaim: false,
        skipWaiting: false,
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/__/, /^\/app-releases\//, /^\/quick-task(?:\/|$)/, /[?&]projed_update_latest=/],
        ignoreURLParametersMatching: [
          /^utm_/,
          /^fbclid$/,
          /^(install|capture|claim|code|error|error_code|error_description)$/,
        ],
        globPatterns: ['**/*.{js,css,html,png,svg,ico,webmanifest}'],
        globIgnores: ['manifest.webmanifest', 'quick-task/manifest.webmanifest'],
        additionalManifestEntries: [{ url: '/app-shell-meta.json', revision: shellVersion }],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.origin === self.location.origin
              && ['/manifest.webmanifest', '/quick-task/manifest.webmanifest'].includes(url.pathname),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'projed-install-manifests', networkTimeoutSeconds: 5,
              fetchOptions: { cache: 'no-store' },
              plugins: [{ handlerDidError: async ({ request }) => caches.match(request, { ignoreSearch: true }) }],
            },
          },
          {
            urlPattern: ({ url, request }) => url.origin === self.location.origin && request.mode === 'navigate'
              && /^\/quick-task(?:\/|$)/.test(url.pathname) && !url.searchParams.has('projed_update_latest'),
            handler: 'CacheFirst',
            options: {
              // Leave the legacy offline copy intact, but stop serving its pre-recovery bootstrap.
              cacheName: 'projed-quick-entry-v2',
              // Only the public shell is cached. Existing per-tab version pins
              // still choose the bundle; explicit update navigation bypasses it.
              plugins: [{ cachedResponseWillBeUsed: async ({ cachedResponse }) => cachedResponse
                || caches.match('/quick-task/index.html', { ignoreSearch: true }) }],
            },
          },
          {
            urlPattern: ({ url }) => url.origin === self.location.origin && (/^\/app-releases\//.test(url.pathname) || /^\/assets\//.test(url.pathname)),
            handler: 'CacheFirst',
            options: {
              cacheName: 'projed-version-files', cacheableResponse: { statuses: [200] },
              // A was precached by worker A; worker C must still find it offline.
              plugins: [{ handlerDidError: async ({ request }) => caches.match(request, { ignoreSearch: true }) }],
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'google-fonts-styles',
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-webfonts',
              expiration: {
                maxEntries: 20,
                maxAgeSeconds: 365 * 24 * 60 * 60,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
      devOptions: {
        enabled: false,
      },
    }),
    {
      name: 'dev-122-quick-manifest-isolation',
      enforce: 'post',
      transformIndexHtml(html, context) {
        if (!context.filename.replaceAll('\\', '/').endsWith('/quick-task/index.html')) return html;
        return html.replace(/\s*<link rel="manifest" href="\/manifest\.webmanifest">/u, '');
      },
      generateBundle(_options, bundle) {
        Object.values(bundle).forEach(asset => {
          if (asset.type !== 'asset' || !asset.fileName.endsWith('quick-task/index.html')) return;
          asset.source = String(asset.source).replace(/\s*<link rel="manifest" href="\/manifest\.webmanifest">/gu, '');
        });
      },
    },
    pinnedVersionEntryPlugin(shellVersion),
  ],
  server: {
    watch: {
      ignored: ['**/.playwright-cli/**', '**/output/playwright/**'],
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: 'index.html',
        quickTask: 'quick-task/index.html',
      },
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('firebase')) return 'vendor-firebase';
          if (id.includes('@supabase')) return 'vendor-supabase';
          if (id.includes('@lexical') || id.includes('lexical')) return 'vendor-editor';
          if (id.includes('@dnd-kit')) return 'vendor-dnd';
          if (
            id.includes('/react/') ||
            id.includes('/react-dom/') ||
            id.includes('/scheduler/') ||
            id.includes('\\react\\') ||
            id.includes('\\react-dom\\') ||
            id.includes('\\scheduler\\')
          ) return 'vendor-react';
          if (id.includes('lucide-react')) return 'vendor-icons';
          return undefined;
        },
      },
    },
  },
  })
})
