import { execFileSync } from 'node:child_process';
import { defineConfig } from 'vite';

function commitHash(): string {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

export default defineConfig({
  root: 'src',
  // .env lives at the repo root, one level above `root`
  envDir: '..',
  // Relative asset paths so the build works under a sub-path like /quick-open-file/
  base: './',
  // Expose DROPBOX_* vars (and the usual VITE_*) to client code via import.meta.env
  envPrefix: ['VITE_', 'DROPBOX_'],
  define: {
    'import.meta.env.VITE_COMMIT_HASH': JSON.stringify(process.env.GITHUB_SHA?.slice(0, 7) ?? commitHash()),
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
});
