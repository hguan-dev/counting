import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  base: '/counting/',
  plugins: [
    react(),
    // Precache the whole build (app, fonts, card faces, icons) so the table
    // works offline after one online visit. A new service worker takes over
    // as soon as it has installed, and main.jsx reloads the page once if that
    // happens just after launch.
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script',
      manifest: false,
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
        // The alternate face cards and jokers are never dealt and make up
        // most of the card folder's size.
        globIgnores: ['vite.svg', 'cards/*2.svg', 'cards/*joker.svg'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        // Without these the new worker sits waiting until every tab is
        // closed, so a plain reload keeps showing the old build.
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
  test: {
    globals: true,
  },
})
