import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// El build se deposita donde FastAPI lo sirve.
export default defineConfig({
  plugins: [react()],
  // Logos en public/ de la raíz del repo (DESIGN.md › Iteration Guide).
  resolve: { alias: { '@brand': resolve(import.meta.dirname, '../public') } },
  build: {
    outDir: resolve(import.meta.dirname, '../server/app/static'),
    emptyOutDir: true,
    assetsInlineLimit: 0
  },
  server: {
    port: 4564,
    strictPort: true,
    // En desarrollo, la API la atiende FastAPI (pnpm dev:server).
    proxy: { '/api': { target: 'http://127.0.0.1:4563', changeOrigin: false } }
  }
})
