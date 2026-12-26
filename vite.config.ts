import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vite';
import { copyFileSync, existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { fileURLToPath } from 'url';

const pkgJson = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf-8')
) as { version?: string };
const APP_VERSION = pkgJson.version || '1.3.0';

const DEV_CSP_HEADER =
  "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self' blob:; media-src 'self' blob:; object-src 'none';";

const PROD_CSP_HEADER =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self' blob:; media-src 'self' blob:; object-src 'none';";

function copySpa404FallbackPlugin(rootDir: string) {
  return {
    name: 'stator-copy-404-fallback',
    closeBundle() {
      const distDir = join(rootDir, 'dist');
      const indexHtml = join(distDir, 'index.html');
      const fallbackHtml = join(distDir, '404.html');
      if (existsSync(indexHtml)) {
        copyFileSync(indexHtml, fallbackHtml);
      }
    },
  };
}

export default defineConfig(() => {
  const rootDir = fileURLToPath(new URL('.', import.meta.url));
  const base = process.env.GITHUB_PAGES === 'true' ? '/Stator/' : '/';
  const port = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
  const host = process.env.HOST || '0.0.0.0';

  return {
    base,
    define: {
      __APP_VERSION__: JSON.stringify(APP_VERSION),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: false,
        includeAssets: [
          'theme-init.js',
          'favicon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: base,
          name: 'Stator',
          short_name: 'Stator',
          description:
            'Privacy-first 100% local video, audio, image, and GIF workspace powered by WebAssembly.',
          theme_color: '#101112',
          background_color: '#101112',
          display: 'standalone',
          start_url: base,
          scope: base,
          icons: [
            {
              src: `${base}pwa-192x192.png`,
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: `${base}pwa-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
            },
            {
              src: `${base}pwa-maskable-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 35 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,svg,png,wasm,woff2,ico}'],
          globIgnores: ['**/wasm/codecs/**', '**/wasm/core-*/**', '**/assets/*.wasm'],
          runtimeCaching: [
            {
              urlPattern: /\/wasm\/(?:codecs|core-(?:mt|st))\/.*\.wasm$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'stator-wasm-binaries-v1',
                expiration: {
                  maxEntries: 16,
                  maxAgeSeconds: 60 * 60 * 24 * 90,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
          navigateFallback: `${base}index.html`,
          navigateFallbackDenylist: [/^\/(?:Stator\/)?wasm\//],
        },
        devOptions: {
          enabled: false,
        },
      }),
      copySpa404FallbackPlugin(rootDir),
    ],
    optimizeDeps: {
      exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util', '@jsquash/avif', '@jsquash/oxipng', 'libheif-js'],
    },
    resolve: {
      alias: {
        '@': rootDir,
      },
    },
    build: {
      target: 'es2022',
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-react',
                test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 40,
              },
              {
                name: 'vendor-motion',
                test: /[\\/]node_modules[\\/](motion|framer-motion|motion-dom|motion-utils)[\\/]/,
                priority: 35,
              },
              {
                name: 'vendor-pdf',
                test: /[\\/]node_modules[\\/](pdf-lib|@pdf-lib|pdfjs-dist|pako)[\\/]/,
                priority: 30,
              },
              {
                name: 'vendor-jszip',
                test: /[\\/]node_modules[\\/]jszip[\\/]/,
                priority: 28,
              },
              {
                name: 'vendor-ffmpeg',
                test: /[\\/]node_modules[\\/]@ffmpeg[\\/]/,
                priority: 26,
              },
              {
                name: 'vendor-exifr',
                test: /[\\/]node_modules[\\/]exifr[\\/]/,
                priority: 24,
              },
              {
                name: 'vendor-qrcode',
                test: /[\\/]node_modules[\\/]qrcode[\\/]/,
                priority: 22,
              },
            ],
          },
        },
      },
    },
    server: {
      host,
      port,
      allowedHosts: true as const,
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
        'Content-Security-Policy': DEV_CSP_HEADER,
      },
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      host,
      port,
      allowedHosts: true as const,
      headers: {
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
        'Content-Security-Policy': PROD_CSP_HEADER,
      },
    },
  };
});
