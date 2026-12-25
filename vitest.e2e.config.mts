import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { testTimeout: 3_000_000, hookTimeout: 120_000, include: ['e2e/**/*.e2e.ts'] } });
