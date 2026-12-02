import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { API_PORT, UI_PORT } from './src/ports.ts';

export default defineConfig({
  root: 'ui',
  /* Where the built page will be served from. A project site on GitHub Pages
     lives under the repository's name, so every asset has to be asked for
     relative to that; served by the local process it is the root. One build
     either way — the page works out at load time whether anything is behind
     it. */
  base: process.env.PMA_BASE ?? '/',
  server: {
    port: UI_PORT,
    proxy: { '/api': `http://localhost:${API_PORT}` },
  },
  build: { outDir: '../dist/ui', emptyOutDir: true },
});
