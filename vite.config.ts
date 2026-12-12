import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  // Relative asset paths, so the build can be published as an artifact as-is.
  base: './',
  plugins: [react(), tailwindcss()],
  server: { port: 5173 },
})
