import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// The SPA source lives in client/ and builds to dist/client, which src/server.js serves.
// `npm run dev` runs Vite with hot reload and proxies the API to `npm start` on :3000.
const api = `http://127.0.0.1:${process.env.PORT || 3000}`;

export default defineConfig({
  root: 'client',
  plugins: [react(), tailwindcss()],
  build: { outDir: '../dist/client', emptyOutDir: true },
  server: { proxy: { '/api': api, '/gitea': api } },
});
