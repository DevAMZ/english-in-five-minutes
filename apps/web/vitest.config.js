import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    // Las interacciones MUI y la carga inicial del calendario son costosas en jsdom.
    // Limita los procesos para no saturar la memoria durante la regresión local.
    maxWorkers: 2,
    testTimeout: 45000,
    include: ['test/**/*.test.{js,jsx}'],
    setupFiles: ['./test/setup.js'],
  },
});
