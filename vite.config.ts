import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src',
  // Relative asset paths so the build works under a sub-path like /quick-open-file/
  base: './',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
});
