import { sweepExpired } from './services.js'

const INTERVAL_MS = 60_000

export function startSweeper(): NodeJS.Timeout {
  const run = () => {
    void sweepExpired()
      .then((count) => {
        if (count > 0) console.log(`Sweeper removed ${count} expired artifact(s)`)
      })
      .catch((error) => {
        console.error('Sweeper failed', error)
      })
  }
  run()
  return setInterval(run, INTERVAL_MS)
}
