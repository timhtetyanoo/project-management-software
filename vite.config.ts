import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'ui',
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:4321' },
  },
  build: { outDir: '../dist/ui', emptyOutDir: true },
});
