/**
 * Like e2e-local.mjs, but seeds the emulators with the dummy feedback data
 * (scripts/seed-demo-emulator.mjs) instead of a live backup, so no client data is needed.
 *
 * Usage:
 *   node --env-file=.env.test scripts/e2e-demo.mjs                       # e2e/client-feedback-3.spec.ts
 *   node --env-file=.env.test scripts/e2e-demo.mjs -g "Dealers CRM"      # extra args go to `playwright test`
 */

import { spawnSync } from 'node:child_process'

const env = process.env
if (env.NEXT_PUBLIC_FIREBASE_EMULATOR !== '1' || !env.FIREBASE_AUTH_EMULATOR_HOST || !env.FIREBASE_DATABASE_EMULATOR_HOST) {
  console.error('Emulator settings missing. Run with --env-file=.env.test.')
  process.exit(1)
}

const args = process.argv.slice(2)
const run = (command, commandArgs) => spawnSync(command, commandArgs, { stdio: 'inherit', env }).status ?? 1

if (args[0] === '--inner') {
  const seeded = run('node', ['scripts/seed-demo-emulator.mjs'])
  if (seeded !== 0) process.exit(seeded)
  process.exit(run('npx', ['playwright', 'test', 'e2e/client-feedback-3.spec.ts', ...args.slice(1)]))
}

const quote = (value) => `'${value.replace(/'/g, `'\\''`)}'`
const inner = ['node', 'scripts/e2e-demo.mjs', '--inner', ...args].map(quote).join(' ')
process.exit(run('npx', ['firebase', 'emulators:exec', '--only', 'auth,database', '--project', env.NEXT_PUBLIC_FIREBASE_PROJECT_ID, inner]))
