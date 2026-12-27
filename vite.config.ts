import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

// Preserve the graph's relative weight paths in dev and in static subdirectory builds.
export default defineConfig({
  base: './',
  publicDir: 'node_modules/@spotify/basic-pitch/model',
  plugins: [react(), tailwind()],
  worker: { format: 'es' },
  build: { target: 'es2022' },
})
