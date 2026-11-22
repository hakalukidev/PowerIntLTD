/**
 * Saves the live `erp` and `portal` trees, the stock history (`stockMovements`) and the
 * migration markers (`migrations`) to one JSON file, in the format scripts/seed-emulator.mjs
 * loads, so a backup can also be replayed on the emulators.
 *
 * Usage:
 *   node scripts/backup-database.mjs <dir>      # writes <dir>/powerint-<timestamp>.json
 *
 * <dir> must be outside the repository (the backup holds customer data). Reads the service
 * account from .env / .env.local, like the other scripts here.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { adminAppOptions, loadEnv } from './lib/env.mjs'

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const target = path.resolve(process.argv[2] ?? '')
if (!process.argv[2] || target === REPO || target.startsWith(`${REPO}${path.sep}`)) {
  console.error('Usage: node scripts/backup-database.mjs <dir outside the repository>')
  process.exit(1)
}


loadEnv()
const { cert, initializeApp } = await import('firebase-admin/app')
const { getDatabase } = await import('firebase-admin/database')
initializeApp(adminAppOptions(cert))

const db = getDatabase()
const [erp, portal, stockMovements, migrations] = await Promise.all(['erp', 'portal', 'stockMovements', 'migrations'].map((name) => db.ref(name).get())).then((snaps) =>
  snaps.map((snap) => snap.val() ?? {})
)

mkdirSync(target, { recursive: true })
const file = path.join(target, `powerint-${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
writeFileSync(file, JSON.stringify({ erp, portal, stockMovements, migrations }))
console.log(
  `Backed up ${Object.keys(erp).length} erp sections, ${Object.keys(portal).length} portal sections and ${Object.keys(stockMovements).length} stock history rows to ${file}`
)
process.exit(0)
