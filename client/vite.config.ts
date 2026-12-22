import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In dev we proxy /api and /ws to the local server so the client is same-origin.
const API_TARGET = process.env.VITE_API_TARGET || 'http://localhost:8080';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: API_TARGET, changeOrigin: true },
      '/ws': { target: API_TARGET, ws: true, changeOrigin: true },
    },
  },
  build: { outDir: 'dist' },
});
