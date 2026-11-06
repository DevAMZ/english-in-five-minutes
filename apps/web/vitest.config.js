import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    testTimeout: 15000,
    include: ['test/**/*.test.{js,jsx}'],
    setupFiles: ['./test/setup.js'],
  },
});
