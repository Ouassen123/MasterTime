/**
 * Génère `server/admin-ops.mjs` : bundle ESM autonome des opérations admin
 * (électron/main/db/admin-ops.ts) pour le serveur web — évite de dupliquer
 * la logique métier (gardes de conflit, avis...) en JS.
 *
 *   node scripts/build-server-ops.mjs
 */
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

await build({
  entryPoints: [path.join(root, 'electron/main/db/admin-ops.ts')],
  outfile: path.join(root, 'server/admin-ops.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: ['node:*'],
  banner: { js: '// GÉNÉRÉ par scripts/build-server-ops.mjs — ne pas modifier.' },
  logLevel: 'info',
});
