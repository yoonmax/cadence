import { defineConfig } from 'vite';

export default defineConfig({
  build: { target: 'es2022', assetsInlineLimit: 2048 },
  server: { port: 5188, strictPort: true },
  preview: { port: 5189, strictPort: true },
  test: { environment: 'node' },
});
