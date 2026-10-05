import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { API_PORT, UI_PORT } from './src/ports.ts';

export default defineConfig({
  root: 'ui',
  server: {
    port: UI_PORT,
    proxy: { '/api': `http://localhost:${API_PORT}` },
  },
  build: { outDir: '../dist/ui', emptyOutDir: true },
});
