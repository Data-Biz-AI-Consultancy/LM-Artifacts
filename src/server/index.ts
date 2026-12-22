import { serve } from '@hono/node-server'
import { createApp } from './app.js'
import { config } from './env.js'
import { startSweeper } from './sweeper.js'
import './db/index.js'

const app = createApp()
startSweeper()

serve(
  {
    fetch: app.fetch,
    port: config.port,
  },
  (info) => {
    console.log(`LM-Artifacts listening on ${config.appOrigin} (port ${info.port})`)
    if (config.contentOrigin) {
      console.log(`Artifact content origin: ${config.contentOrigin}`)
    } else {
      console.log('Artifact content served at /c/:id/')
    }
  },
)

export { app }
