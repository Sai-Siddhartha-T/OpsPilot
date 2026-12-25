import path from 'node:path';
import fs from 'node:fs';
import { defineConfig } from 'vitest/config';

const mongomsVersion = process.env.MONGOMS_VERSION || '7.0.24';

export default defineConfig({
  plugins: [
    {
      name: 'resolve-js-to-ts-from-js',
      resolveId(source, importer) {
        if (importer && importer.endsWith('.js') && source.startsWith('.') && source.endsWith('.js')) {
          const tsPath = path.resolve(path.dirname(importer), source.slice(0, -3) + '.ts');
          if (fs.existsSync(tsPath)) {
            return tsPath;
          }
        }
        return null;
      },
    },
  ],
  test: {
    environment: 'node',
    globals: true,
    globalSetup: ['./vitest.globalSetup.js'],
    testTimeout: 60000,
    hookTimeout: 300000,
    env: {
      MONGOMS_VERSION: mongomsVersion,
    },
  },
});
