import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'favicon.ico', 'apple-touch-icon.png'],
      manifest: {
        id: '/',
        name: 'Kanta: godown stock and rates',
        short_name: 'Kanta',
        description: 'Inward loads, sorting, sales, stock, rates and dues for a scrap godown.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#121a25',
        theme_color: '#f1f4f7',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'New inward load', url: '/inward/new' },
          { name: 'New sale', url: '/outward/new' },
          { name: 'Stock', url: '/stock' },
        ],
      },
      workbox: {
        // App shell and fonts are cached so the app opens with no signal.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/\.netlify\//],
        // Phone notifications: push and tap handling live in public/push-sw.js.
        importScripts: ['/push-sw.js'],
      },
    }),
  ],
  test: { environment: 'node' },
})
