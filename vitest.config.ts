import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'unit', include: ['src/**/*.test.ts'] } },
      { test: { name: 'api', include: ['tests/**/*.test.ts'], globalSetup: 'tests/database.setup.ts', setupFiles: 'tests/network.setup.ts', testTimeout: 15_000 } },
    ],
  },
});
