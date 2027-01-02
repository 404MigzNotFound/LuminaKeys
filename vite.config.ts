import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import pkg from './package.json' with { type: 'json' }

// Preserve the graph's relative weight paths in dev and in static subdirectory builds.
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  publicDir: 'public',
  plugins: [react(), tailwind()],
  worker: { format: 'es' },
  build: { target: 'es2022' },
})
