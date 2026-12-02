import { createServer as createPortProbe } from 'node:net'
import { defineConfig, loadEnv, type Plugin, type ResolvedConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

const edgeAuditProfile = path.resolve(__dirname, 'tmp/edge-audit-profile').replaceAll('\\', '/')

function protectDevDependencyCache(): Plugin {
  let server: ResolvedConfig['server']

  return {
    name: 'teetime:protect-dev-dependency-cache',
    apply: 'serve',
    configResolved(config) {
      server = config.server
    },
    async buildStart() {
      if (server.middlewareMode || !server.strictPort || !server.port) return

      // Vite initializes the optimizer before binding HTTP. A failed second
      // start must leave the first server's dependency cache intact.
      const probe = createPortProbe()
      await new Promise<void>((resolve, reject) => {
        probe.once('error', (error: NodeJS.ErrnoException) => {
          reject(error.code === 'EADDRINUSE'
            ? new Error(`Le port ${server.port} est déjà utilisé. Arrêtez le serveur actif avant de relancer Vite.`)
            : error)
        })
        probe.listen({
          port: server.port,
          host: server.host === true ? undefined : server.host || 'localhost',
          exclusive: true,
        }, () => probe.close((error) => error ? reject(error) : resolve()))
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'DEV_API_')
  const apiTarget = env.DEV_API_TARGET || 'http://127.0.0.1:8000'

  return {
  plugins: [protectDevDependencyCache(), react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    }
  },
  server: {
    port: 5173,
    strictPort: true,
    watch: {
      // Edge keeps its Cookies SQLite database locked while the visual audit runs.
      // Normalize Windows paths so the exclusion is reliable for absolute watcher paths.
      ignored: (filePath) => {
        const normalizedPath = filePath.replaceAll('\\', '/')
        return normalizedPath === edgeAuditProfile || normalizedPath.startsWith(`${edgeAuditProfile}/`)
      },
    },
    // Proxy API calls in dev so the browser sees a single origin (localhost:5173).
    // This keeps Sanctum's session + XSRF cookies readable regardless of whether
    // the app is opened via localhost or 127.0.0.1.
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: false,
      },
      '/sanctum': {
        target: apiTarget,
        changeOrigin: false,
      },
      '/storage': {
        target: apiTarget,
        changeOrigin: false,
      },
    },
  },
  preview: {
    port: 4173,
    strictPort: true,
  },
  }
})
