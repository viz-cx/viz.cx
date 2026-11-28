import { defineConfig } from 'vitest/config'
// One shared Postgres, and rebuildVotes walks every row: test files run one at a time.
export default defineConfig({ test: { environment: 'node', include: ['tests/**/*.test.ts'], setupFiles: ['./vitest.setup.ts'], fileParallelism: false } })
