import { defineConfig } from 'vitest/config';

// base: './' — збірка працює з будь-якого підкаталогу GitHub Pages
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
