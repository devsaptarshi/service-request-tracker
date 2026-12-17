import { defineConfig } from 'vite';
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        home: 'index.html',
        portal: 'portal/index.html',
        desk: 'desk/index.html',
      },
    },
  },
  server: {
    proxy: {
      // Keep the browser's Host header for the backend's same-origin session check.
      '/api': { target: 'http://127.0.0.1:3000', changeOrigin: false },
    },
  },
});
