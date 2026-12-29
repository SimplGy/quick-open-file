import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Tests coupled to one source file live next to it (`foo.ts` + `foo.test.ts`);
    // `tests/` is for tests that are not tied to a single file (e.g. whole-app UI flows).
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    restoreMocks: true,
    unstubGlobals: true,
    unstubEnvs: true,
  },
});
