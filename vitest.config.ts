import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include:
      process.env.TRAMA_INCLUDE_TESTNET === '1'
        ? [
            'tests/unit/**/*.test.ts',
            'tests/integration/**/*.test.ts',
            'tests/testnet/**/*.test.ts',
          ]
        : ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    testTimeout: 30000,
    fileParallelism: false,
    env: {
      DATABASE_URL:
        process.env.TRAMA_TEST_DATABASE_URL ||
        'postgresql://trama:trama_local_dev_password@127.0.0.1:5434/trama_full_orbit',
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
