import { defineConfig } from 'vite';

// Config for the BUD Buddy map editor only (`npm run editor`).
// The Expo app keeps using Metro; Vite serves frontend/editor/index.html
// at the root path and bundles it with the shared data in ../src.
export default defineConfig({
  root: 'editor',
  server: {
    port: 5199,
    strictPort: true,
  },
  build: {
    outDir: '../dist-editor',
    emptyOutDir: true,
  },
});
