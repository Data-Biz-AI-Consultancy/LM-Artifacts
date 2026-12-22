import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const backend = 'http://localhost:8787'

type ProxyReq = {
  headers: {
    accept?: string
    'sec-fetch-dest'?: string
  }
}

const spaBypass = (req: ProxyReq) => {
  const dest = req.headers['sec-fetch-dest']
  if (dest === 'iframe' || dest === 'empty' || dest === 'script') {
    return undefined
  }
  const accept = req.headers.accept ?? ''
  if (dest === 'document' || accept.includes('text/html')) {
    return '/index.html'
  }
  return undefined
}

const proxy = {
  '/api': { target: backend, changeOrigin: true },
  '/mcp': { target: backend, changeOrigin: true },
  '/c': { target: backend, changeOrigin: true },
  '/health': { target: backend, changeOrigin: true },
  // Prefix `/s/` so SPA routes like /settings, /shared, and /src are not proxied.
  '/s/': { target: backend, changeOrigin: true, bypass: spaBypass },
}

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
  },
  server: {
    port: 5173,
    proxy,
  },
  preview: {
    port: 5173,
    proxy,
  },
})
