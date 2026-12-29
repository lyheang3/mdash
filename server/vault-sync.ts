import { createHash } from 'node:crypto';
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path';
import type {
  VaultFileContent,
  VaultFileSummary,
} from '../src/types/domain';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

function safePath(dir: string, path: string) {
  const root = resolve(dir);
  if (
    typeof path !== 'string' ||
    isAbsolute(path) ||
    /[\\\x00-\x1f]/.test(path) ||
    path.split('/').some((part) => !part || part === '.' || part === '..') ||
    !/\.md$/i.test(path) ||
    !resolve(root, path).startsWith(root + sep)
  )
    throw new HttpError(400, 'Expected a relative Markdown path');
  let file = root;
  for (const part of ['', ...path.split('/')]) {
    file = join(file, part);
    const info = lstatSync(file, { throwIfNoEntry: false });
    if (info?.isSymbolicLink()) throw new HttpError(403, 'Vault links are forbidden');
    if (info && (file === resolve(root, path) ? !info.isFile() : !info.isDirectory()))
      throw new HttpError(400, 'Invalid vault path');
  }
  return file;
}
function metadata(path: string, content: string): Pick<VaultFileSummary, 'title' | 'visibility'> {
  const front = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)^---[ \t]*\r?$/m.exec(content);
  let visibility: VaultFileSummary['visibility'] = 'normal';
  if (front?.index === 0) {
    try {
      const data = Bun.YAML.parse(front[1]);
      if (data && typeof data === 'object' && 'visibility' in data && data.visibility === 'private')
        visibility = 'private';
    } catch {
      visibility = 'private';
    }
    content = content.slice(front[0].length);
  }
  const title = /^#[ \t]+(.+)$/m.exec(content)?.[1].trim() || basename(path, '.md');
  return { title, visibility };
}

export function listVaultFiles(dir: string): VaultFileSummary[] {
  if (lstatSync(resolve(dir), { throwIfNoEntry: false })?.isSymbolicLink())
    throw new HttpError(403, 'Vault links are forbidden');
  const files: VaultFileSummary[] = [];
  function visit(folder: string) {
    for (const item of readdirSync(join(dir, folder), { withFileTypes: true })) {
      const path = join(folder, item.name);
      if (item.isDirectory()) visit(path);
      else if (item.isFile() && /\.md$/i.test(path)) {
        const info = statSync(safePath(dir, path));
        files.push({
          path,
          ...metadata(path, readFileSync(join(dir, path), 'utf8')),
          name: item.name,
          folder,
          updatedAt: info.mtime.toISOString(),
          sizeBytes: info.size,
        });
      }
    }
  }
  if (lstatSync(dir, { throwIfNoEntry: false })) visit('');
  return files.sort((a, b) => a.path.localeCompare(b.path));
}
export function readVaultFile(dir: string, path: string): VaultFileContent {
  const file = safePath(dir, path);
  const info = statSync(file, { throwIfNoEntry: false });
  if (!info) throw new HttpError(404, 'Note not found');
  const content = readFileSync(file, 'utf8');
  const revision = createHash('sha256').update(content).digest('hex');
  return { ...metadata(path, content), path, content, updatedAt: info.mtime.toISOString(), revision };
}
export function writeVaultFile(dir: string, path: string, content: unknown, baseRevision?: unknown): VaultFileContent {
  const file = safePath(dir, path);
  if (typeof content !== 'string') throw new HttpError(400, 'Expected Markdown content');
  if (baseRevision === undefined && statSync(file, { throwIfNoEntry: false }))
    throw new HttpError(409, 'Open the current note before saving changes.');
  if (baseRevision !== undefined) {
    if (typeof baseRevision !== 'string' || !/^[a-f0-9]{64}$/.test(baseRevision))
      throw new HttpError(400, 'Invalid note revision');
    if (readVaultFile(dir, path).revision !== baseRevision)
      throw new HttpError(409, 'This note changed elsewhere. Download your edits before reloading the note.');
  }
  mkdirSync(dirname(file), { recursive: true });
  const temp = join(dirname(file), '.' + basename(file) + '.' + crypto.randomUUID());
  writeFileSync(temp, content, { flag: 'wx', mode: 0o600 });
  renameSync(temp, file);
  return readVaultFile(dir, path);
}
export function syncVaultInboxToDb(dir: string, known: (title: string) => boolean) {
  const result: Array<{ title: string; sourceUrl: string | null }> = [];
  const seen = new Set<string>();
  for (const file of listVaultFiles(dir)) {
    if (file.visibility === 'private') continue;
    const note = readVaultFile(dir, file.path);
    if (note.visibility === 'private') continue;
    for (const match of note.content.matchAll(/^[ \t]*- \[ \][ \t]+(.+?)[ \t]+#inbox[ \t]*$/gim)) {
      const line = match[1].trim();
      const sourceUrl = line.match(/https?:\/\/[^\s)]+/i)?.[0] ?? null;
      const title = line.replace(sourceUrl ?? '', '').trim() || line;
      if (!title || seen.has(title) || known(title) || (line !== title && known(line))) continue;
      seen.add(title);
      result.push({ title, sourceUrl });
    }
  }
  return result;
}
