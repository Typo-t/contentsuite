import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { antigravityBridgePlugin } from './vite-plugin-bridge';

export default defineConfig({
  base: process.env.GITHUB_PAGES === 'true' ? '/contentsuite/' : '/',
  plugins: [react(), antigravityBridgePlugin()],
  server: {
    port: 5173,
    strictPort: false,
  },
});
