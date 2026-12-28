import path from 'node:path';
import fs from 'node:fs';
import { defineConfig } from 'vitest/config';

const mongomsVersion = process.env.MONGOMS_VERSION || '7.0.24';

export default defineConfig({
  plugins: [
    {
      name: 'resolve-js-to-ts-from-js',
      resolveId(source, importer) {
        if (!importer || !source.startsWith('.')) return null;

        // Strip query/hash suffixes (e.g. ?raw, ?url) before checking disk
        const qIdx = source.search(/[?#]/);
        const cleanSource = qIdx === -1 ? source : source.slice(0, qIdx);
        const suffix = qIdx === -1 ? '' : source.slice(qIdx);
        if (!cleanSource.endsWith('.js')) return null;

        // Allow both .js and .ts importers using ESM .js specifiers (Windows-safe)
        const cleanImporter = importer.split('?')[0].split('#')[0];
        if (!cleanImporter.endsWith('.js') && !cleanImporter.endsWith('.ts') && !cleanImporter.endsWith('.mjs')) {
          return null;
        }

        const baseDir = path.dirname(cleanImporter);
        const withoutExt = cleanSource.slice(0, -3);
        const directTs = path.resolve(baseDir, `${withoutExt}.ts`);
        if (fs.existsSync(directTs)) {
          return directTs + suffix;
        }
        const indexTs = path.resolve(baseDir, withoutExt, 'index.ts');
        if (fs.existsSync(indexTs)) {
          return indexTs + suffix;
        }
        return null;
      },
    },
  ],
  test: {
    environment: 'node',
    globals: true,
    globalSetup: ['./vitest.globalSetup.js'],
    // Single shared MongoMemoryServer runs in globalSetup; each suite uses its own
    // isolated DB name via `src/test/mongoHelper.js`, so forked workers never contend on ports.
    pool: 'forks',
    fileParallelism: true,
    maxWorkers: 4,
    testTimeout: 60000,
    hookTimeout: 300000,
    env: {
      MONGOMS_VERSION: mongomsVersion,
    },
  },
});
