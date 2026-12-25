import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return;
          if (id.includes('recharts') || id.includes('d3-')) return 'vendor-charts';
          if (id.includes('@xyflow') || id.includes('elkjs')) return 'vendor-flow';
          if (id.includes('@assistant-ui')) return 'vendor-assistant-ui';
          if (id.includes('framer-motion')) return 'vendor-motion';
          if (id.includes('react-diff-viewer') || id.includes('refractor') || id.includes('prismjs')) {
            return 'vendor-diff';
          }
          if (id.includes('@radix-ui') || id.includes('cmdk') || id.includes('sonner')) {
            return 'vendor-ui';
          }
          if (id.includes('react-router') || id.includes('@tanstack')) return 'vendor-query-router';
          if (id.includes('react-dom') || id.includes('/react/')) return 'vendor-react';
          if (id.includes('lucide-react')) return 'vendor-icons';
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
      '/health': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
      '/ready': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
      '/socket.io': {
        target: 'http://localhost:4000',
        ws: true,
      },
    },
  },
});
