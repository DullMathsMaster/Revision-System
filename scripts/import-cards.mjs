import { createHash, randomBytes, webcrypto } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const hash = value => createHash('sha256').update(value).digest();
const subtle = webcrypto.subtle;
const changedRevision = error => /Cloud copy changed/.test(error.message);

export async function importCards({ endpoint, accessKey, moduleName, cards, dryRun = false }) {
  if (!accessKey?.trim()) throw new Error('Set REVISION_DIARY_KEY before importing.');
  if (!moduleName?.trim()) throw new Error('Enter an existing module name.');
  if (!Array.isArray(cards) || cards.length === 0) throw new Error('Provide a non-empty cards array.');
  const incoming = cards.map((card, index) => {
    const { question, answer } = card || {};
    const q = typeof question === 'string' && question.trim();
    const a = typeof answer === 'string' && answer.trim();
    if (!q || !a || q.length > 6000 || a.length > 6000) {
      throw new Error('Card ' + (index + 1) + ' needs a question and answer of 1–6000 characters each.');
    }
    return { q, a };
  });
  const key = accessKey.trim();
  const token = hash('sync:' + key).toString('hex');
  const vault = await subtle.importKey('raw', hash('vault:' + key), 'AES-GCM', false, ['decrypt', 'encrypt']);
  async function request(action, fields = {}) {
    const response = await fetch(endpoint, {
      method: 'POST',
      body: JSON.stringify({ action, token, ...fields }),
      signal: AbortSignal.timeout(65000)
    });
    if (!response.ok) throw new Error('Diary sync returned HTTP ' + response.status);
    const result = await response.json();
    if (result.error) throw new Error(result.error);
    return result;
  }

  let added = 0;
  for (let attempt = 0; attempt < 4; attempt++) {
    const snapshot = await request('read');
    if (!snapshot.data) throw new Error('Open and sync the diary before importing cards.');
    const saved = JSON.parse(snapshot.data);
    if (saved.format !== 'daybook-1') throw new Error('Unsupported diary format.');
    const clear = await subtle.decrypt({ name: 'AES-GCM', iv: Buffer.from(saved.iv, 'base64') }, vault, Buffer.from(saved.data, 'base64'));
    const diary = JSON.parse(Buffer.from(clear).toString('utf8'));
    const module = diary.activities.find(a => a.kind === 'module' && a.name.toLowerCase() === moduleName.trim().toLowerCase());
    if (!module) throw new Error('Module not found. Available modules: ' + diary.activities.filter(a => a.kind === 'module').map(a => a.name).join(', '));

    const existing = new Set(diary.cards.filter(c => c.module === module.id).map(c => JSON.stringify([c.q, c.a])));
    const ids = new Set(diary.cards.map(c => c.id));
    let newCount = 0;
    for (const { q, a } of incoming) {
      const content = JSON.stringify([q, a]);
      const id = hash(JSON.stringify([module.id, q, a])).toString('hex').slice(0, 32);
      if (existing.has(content) || ids.has(id)) continue;
      existing.add(content);
      ids.add(id);
      diary.cards.push({ id, module: module.id, q, a, due: 0, level: 0, reviews: 0 });
      newCount++;
    }
    if (dryRun) return { module: module.name, wouldAdd: newCount, skipped: incoming.length - newCount };

    let revision = snapshot.rev;
    try {
      if (newCount) {
        const iv = randomBytes(12);
        const encrypted = await subtle.encrypt({ name: 'AES-GCM', iv }, vault, Buffer.from(JSON.stringify(diary)));
        const data = JSON.stringify({ format: saved.format, iv: iv.toString('base64'), data: Buffer.from(encrypted).toString('base64') });
        revision = (await request('save', { rev: revision, data })).rev;
        added += newCount;
      }
      const state = await request('info');
      if (state.rev !== revision) continue;
      if (state.googleEnabled && state.googleRevision !== revision) {
        await request('project', { rev: revision, diary });
      }
      return { module: module.name, added, skipped: incoming.length - added };
    } catch (error) {
      if (!changedRevision(error)) {
        if (added) throw new Error('Cards saved. Google Sheets sync is pending: ' + error.message);
        throw error;
      }
    }
  }
  throw new Error(added ? 'Cards saved. Open the diary to finish syncing.' : 'Diary changed during import. Retry the same file.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [file, flag, ...extra] = process.argv.slice(2);
    if (!file || (flag && flag !== '--dry-run') || extra.length) {
      throw new Error('Usage: node scripts/import-cards.mjs cards.json [--dry-run]');
    }
    const config = await readFile(new URL('../config.js', import.meta.url), 'utf8');
    const endpoint = config.match(/const CLOUD_URL\s*=\s*["']([^"']+)["']/)?.[1];
    if (!endpoint) throw new Error('Diary sync endpoint is not configured.');
    const input = JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
    const result = await importCards({
      endpoint, accessKey: process.env.REVISION_DIARY_KEY, moduleName: input.module, cards: input.cards, dryRun: flag === '--dry-run'
    });
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
