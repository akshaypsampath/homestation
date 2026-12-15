import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const base = process.env.VITE_BASE || '/homestation/'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      // The radioplayer build (base /radioplayer/) gets its own browser tab title.
      name: 'radioplayer-title',
      transformIndexHtml: (html) =>
        base === '/radioplayer/' ? html.replace(/<title>[^<]*<\/title>/, '<title>RadioPlayer</title>') : html,
    },
  ],
  server: {
    // 5174 is reserved for hub-api serving the production build (it's the
    // origin already authorized for Google sign-in — see server/README.md
    // and plan.md section 3). The dev server uses a different port so both
    // can run at once.
    port: 5175,
    watch: {
      usePolling: true,
    },
  },
  define: {
    global: 'globalThis',
  },
  root: '.',
  // '/homestation/' for hub-api, the kiosk and this repo's GitHub Pages site.
  // The radioplayer repo's workflow builds this same code with
  // VITE_BASE=/radioplayer/ for akshaypsampath.github.io/radioplayer.
  base,
  build: {
    target: 'es2017', // Target ES2017 - transpiles ES2020+ features like optional chaining for older browsers (Raspberry Pi 4)
  },
})
