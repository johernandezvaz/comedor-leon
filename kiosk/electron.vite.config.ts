import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'electron-vite'
import type { Plugin } from 'vite'

/**
 * CSP estricta solo en el build: en desarrollo, Vite/React Refresh necesitan scripts en línea.
 * La tablet no carga nada remoto en el renderer: toda la red pasa por el proceso main.
 */
function cspInBuild(): Plugin {
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    "connect-src 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'"
  ].join('; ')
  return {
    name: 'comedor-csp',
    apply: 'build',
    transformIndexHtml: (html: string) =>
      html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`)
  }
}

/**
 * Los paquetes del workspace son TypeScript fuente: hay que empaquetarlos, no dejarlos como
 * require() externo (Node no los puede cargar). zod también va dentro del bundle.
 */
const bundled = { exclude: ['@comedor/shared', '@comedor/design-tokens', '@comedor/api-types', 'zod'] }

export default defineConfig({
  main: {
    build: {
      externalizeDeps: bundled,
      rollupOptions: { input: { index: resolve(__dirname, 'src/main/index.ts') } }
    }
  },
  preload: {
    build: {
      externalizeDeps: bundled,
      rollupOptions: { input: { index: resolve(__dirname, 'src/preload/index.ts') } }
    }
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    plugins: [react(), cspInBuild()],
    resolve: { alias: { '@brand': resolve(__dirname, '../public') } },
    build: {
      assetsInlineLimit: 0,
      rollupOptions: { input: { index: resolve(__dirname, 'src/renderer/index.html') } }
    }
  }
})
