// Builds scripts/check-flow-json.ts so Node can run it (it imports the app's TypeScript source).
import { defineConfig } from 'vite'

export default defineConfig({
  build: { ssr: 'scripts/check-flow-json.ts', outDir: 'node_modules/.cache/flow-json', emptyOutDir: true, target: 'node22' },
  ssr: { noExternal: true },
})
