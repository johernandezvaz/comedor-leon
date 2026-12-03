import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const src = join(root, 'node_modules', 'swagger-ui-dist')
const dest = join(root, 'server', 'app', 'docs_assets', 'vendor')
const files = ['swagger-ui-bundle.js', 'swagger-ui.css', 'favicon-32x32.png']

if (!existsSync(src)) {
  console.warn('swagger-ui-dist no está instalado; /api/docs no estará disponible.')
  process.exit(0)
}
mkdirSync(dest, { recursive: true })
for (const f of files) copyFileSync(join(src, f), join(dest, f))
console.log(`Swagger UI copiado a ${dest}`)
