import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const children = []

function run(args) {
  const child = spawn('npm', args, {
    cwd: root,
    stdio: 'inherit',
    env: process.env,
  })
  children.push(child)
  child.on('exit', (code, signal) => {
    if (signal) return
    shutdown(code ?? 1)
  })
  return child
}

function shutdown(code = 0) {
  for (const child of children) {
    if (!child.killed) child.kill('SIGTERM')
  }
  process.exit(code)
}

process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

run(['run', 'dev', '--workspace=@lm-artifacts/server'])

if (existsSync(join(root, 'src/web/package.json'))) {
  run(['run', 'dev', '--workspace=@lm-artifacts/web'])
}
