import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'

export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  test: {
    // Payload runs on the server: jsdom breaks esbuild (TextEncoder/Uint8Array checks)
    environment: 'node',
    // All suites share one local D1 (SQLite) file: running files in parallel gives SQLITE_BUSY
    fileParallelism: false,
    setupFiles: ['./vitest.setup.ts'],
    include: ['tests/int/**/*.int.spec.ts'],
  },
})
