import { defineConfig } from 'vite'

// Both development entry points use one origin for local demo records.
export default defineConfig({
  root: 'apps',
  optimizeDeps: { entries: ['patient/index.html', 'therapist/index.html'] },
  publicDir: false,
  build: { outDir: '../dist' },
  plugins: [
    {
      name: 'arama-entry',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url === '/' || req.url === '/arama/') {
            res.writeHead(302, { Location: '/therapist/' })
            res.end()
          } else next()
        })
      },
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url === '/') {
            res.writeHead(302, { Location: '/arama/' })
            res.end()
          } else next()
        })
      },
    },
  ],
})
