import fs from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/**
 * Prevent Vite's public/.htaccess (React SPA rewrite) from overwriting
 * backend/public/.htaccess (Laravel front controller + CORS headers).
 */
function preserveBackendHtaccess() {
  let outDir = 'backend/public'
  let savedHtaccess = null

  return {
    name: 'preserve-backend-htaccess',
    configResolved(config) {
      outDir = config.build.outDir
    },
    buildStart() {
      const normalized = outDir.replace(/\\/g, '/')
      if (normalized === 'backend/public' || normalized.endsWith('/backend/public')) {
        const target = path.resolve(outDir, '.htaccess')
        if (fs.existsSync(target)) {
          savedHtaccess = fs.readFileSync(target)
        }
      }
    },
    closeBundle() {
      if (savedHtaccess !== null) {
        const target = path.resolve(outDir, '.htaccess')
        fs.writeFileSync(target, savedHtaccess)
        savedHtaccess = null
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    preserveBackendHtaccess(),
  ],
  build: {
    outDir: 'backend/public',
    emptyOutDir: false,
  },
  server: {
    port: 5173,
    host: 'localhost',
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
      '/storage': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
})
