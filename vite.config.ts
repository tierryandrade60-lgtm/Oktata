import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  const portalSdk = (process.env.VITE_PORTAL_SDK ?? '').trim().toLowerCase();

  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'portal-sdk-injector',
        transformIndexHtml(html: string) {
          if (portalSdk === 'poki') {
            return [
              {
                tag: 'script',
                attrs: { src: 'https://game-cdn.poki.com/scripts/v2/poki-sdk.js' },
                injectTo: 'head',
              },
            ];
          }
          if (portalSdk === 'crazygames') {
            return [
              {
                tag: 'script',
                attrs: { src: 'https://sdk.crazygames.com/crazygames-sdk-v3.js' },
                injectTo: 'head',
              },
            ];
          }
          return html;
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const rootDir = import.meta.dirname ?? process.cwd();
          const distDir = path.resolve(rootDir, 'dist');
          const srcAssets = path.resolve(rootDir, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
          // Prune unreferenced reference-only folder from distribution output to keep portal ZIPs lean
          const unusedRefAssets = path.resolve(distDir, 'assets/aistudio');
          if (unusedRefAssets.startsWith(distDir + path.sep) && fs.existsSync(unusedRefAssets)) {
            fs.rmSync(unusedRefAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (id.includes('node_modules/three')) {
              return 'vendor-three';
            }
            if (
              id.includes('node_modules/socket.io-client') ||
              id.includes('node_modules/engine.io-client')
            ) {
              return 'vendor-socket';
            }
            if (
              id.includes('node_modules/react') ||
              id.includes('node_modules/react-dom')
            ) {
              return 'vendor-react';
            }
            return undefined;
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname ?? process.cwd(), '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
