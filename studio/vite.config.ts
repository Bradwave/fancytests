import { defineConfig } from 'vite';

export default defineConfig({
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    fs: {
      allow: ['.', '..'],
    },
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },
  build: {
    target: ['es2022', 'safari16', 'chrome115'],
    minify: 'esbuild',
    sourcemap: false,
    outDir: 'dist',
  },
});
