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
  server: { proxy: { '/api': 'http://localhost:3000' } },
});
