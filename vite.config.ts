import { defineConfig } from 'vite';

export default defineConfig({
  root: 'src',
  // .env lives at the repo root, one level above `root`
  envDir: '..',
  // Relative asset paths so the build works under a sub-path like /quick-open-file/
  base: './',
  // Expose DROPBOX_* vars (and the usual VITE_*) to client code via import.meta.env
  envPrefix: ['VITE_', 'DROPBOX_'],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
});
