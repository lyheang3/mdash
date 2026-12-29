import { cpSync, lstatSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/index';

const root = mkdtempSync(join(tmpdir(), 'lifeos-e2e-'));
process.on('exit', () => rmSync(root, { recursive: true, force: true }));
delete process.env.LIFEOS_ICS_PATH;
delete process.env.LIFEOS_HOST;
delete process.env.OPENAI_API_KEY;
delete process.env.GEMINI_API_KEY;
process.env.LIFEOS_SEED_PATH = join(root, 'seed.json');
process.env.LIFEOS_DB_PATH = join(root, 'test.sqlite');
process.env.LIFEOS_VAULT_PATH = join(root, 'myvault');
cpSync(process.env.LIFEOS_E2E_VAULT_SOURCE || join(import.meta.dir, 'fixtures/vault'), process.env.LIFEOS_VAULT_PATH, {
  recursive: true,
  filter: path => !lstatSync(path).isSymbolicLink(),
});
const app = createApp();
const server = Bun.serve({ hostname: '127.0.0.1', port: app.port, fetch: app.fetch });
process.on('SIGTERM', async () => {
  await server.stop(true);
  app.close();
  process.exit(0);
});
