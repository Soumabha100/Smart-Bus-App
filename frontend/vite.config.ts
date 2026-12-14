import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

function blockAdminRoutesOnPublicDevServer(): Plugin {
  return {
    name: 'block-admin-paths-on-public-dev',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url || '').split('?')[0]
        if (
          url === '/admin' ||
          url.startsWith('/admin/') ||
          url === '/admin.html' ||
          url.startsWith('/src/admin/') ||
          url.startsWith('/api/v1/admin/') ||
          url === '/api/v1/admin'
        ) {
          res.statusCode = 404
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: 'Not Found' }))
          return
        }
        next()
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), blockAdminRoutesOnPublicDevServer()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
})
