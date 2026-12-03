// Ejecuta el Python del venv de server/ (Windows o Linux) con los argumentos dados,
// usando server/ como directorio de trabajo. Así los scripts de pnpm no dependen del shell.
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const serverDir = join(root, 'server')
const candidates = [
  join(serverDir, '.venv', 'Scripts', 'python.exe'),
  join(serverDir, '.venv', 'bin', 'python')
]
const python = candidates.find((p) => existsSync(p))
if (!python) {
  console.error('No se encontró server/.venv. Créalo primero (ver DEPLOY.md):\n  cd server && python -m venv .venv && .venv/Scripts/pip install -e ".[dev]"')
  process.exit(1)
}
// Rutas relativas a la raíz del repo → absolutas, para que funcionen con cwd=server/.
const args = process.argv.slice(2).map((a) => (a.startsWith('packages/') ? join(root, a) : a))
const r = spawnSync(python, args, { cwd: serverDir, stdio: 'inherit' })
process.exit(r.status ?? 1)
