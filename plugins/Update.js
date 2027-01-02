const { keith } = require('../luka/commandHandler');
const { botGurl } = require('../luka/settings');
const axios = require('axios');
const fs = require('fs-extra');
const path = require('path');
const AdmZip = require('adm-zip');
const crypto = require('crypto');
const root = path.resolve(__dirname, '..');
const state = path.join(root, 'luka', 'update-state.json');
let busy = false;
function repoFromUrl(value) {
  const m = String(value || '').match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i);
  if (!m) throw new Error('Set BOT_GURL to your GitHub repository URL.');
  return `${m[1]}/${m[2]}`;
}
keith({ pattern: 'update', aliases: ['upgrade', 'sync'], category: 'System', description: 'Update from configured GitHub repository' },
async (from, client, { reply, isSuperUser }) => {
  if (!isSuperUser) return reply('❌ Owner only.');
  if (busy) return reply('⚠️ Update already running.');
  busy = true;
  let temp;
  try {
    const repo = repoFromUrl(process.env.UPDATE_REPO_URL || botGurl);
    const branch = process.env.UPDATE_BRANCH || 'main';
    await reply('🔍 Checking updates...');
    const { data: commit } = await axios.get(`https://api.github.com/repos/${repo}/commits/${encodeURIComponent(branch)}`, { timeout: 20000 });
    if (!/^[a-f0-9]{40}$/i.test(commit.sha)) throw new Error('Invalid commit.');
    const previous = await fs.readJson(state).catch(() => ({}));
    if (previous.repo === repo && previous.sha === commit.sha) return await reply('✅ Already up to date.');
    const { data } = await axios.get(`https://api.github.com/repos/${repo}/zipball/${commit.sha}`, { responseType: 'arraybuffer', timeout: 120000 });
    const zip = new AdmZip(Buffer.from(data));
    const entries = zip.getEntries();
    const top = entries[0]?.entryName.split('/')[0];
    if (!top) throw new Error('Empty archive.');
    temp = path.join(root, '.update-' + crypto.randomBytes(8).toString('hex'));
    await fs.ensureDir(temp);
    const preserve = new Set(['.git','node_modules','backups','logs','set.env','.env','database.db','database.db-wal','database.db-shm','app.json','owner-number.txt','update-state.json','session','sessions']);
    const files = [];
    for (const e of entries) {
      const parts = e.entryName.split('/');
      if (parts[0] !== top || parts.some(p => p === '..' || p === '.' || p.includes('\\'))) throw new Error('Invalid archive path.');
      const rel = parts.slice(1).filter(Boolean);
      if (!rel.length || rel.some(p => preserve.has(p) || p.startsWith('.update-'))) continue;
      if (e.isDirectory) continue;
      if (((e.header.attr >>> 16) & 0xf000) === 0xa000) throw new Error('Archive contains a symlink.');
      const dest = path.join(root, ...rel);
      const staged = path.join(temp, ...rel);
      await fs.ensureDir(path.dirname(staged));
      await fs.writeFile(staged, e.getData());
      files.push({ dest, staged, rel });
    }
    if (!files.some(f => f.rel.join('/') === 'package.json')) throw new Error('Repository is not a bot project.');
    const backup = path.join(root, 'backups', 'update-' + Date.now());
    for (const f of files) {
      // Do not follow existing symlinks when writing.
      let current = root;
      for (const part of f.rel) {
        current = path.join(current, part);
        const st = await fs.lstat(current).catch(() => null);
        if (st?.isSymbolicLink()) throw new Error('Symlink in destination.');
      }
      if (await fs.pathExists(f.dest)) {
        const b = path.join(backup, ...f.rel);
        await fs.ensureDir(path.dirname(b));
        await fs.copy(f.dest, b);
      }
    }
    for (const f of files) {
      await fs.ensureDir(path.dirname(f.dest));
      await fs.copy(f.staged, f.dest);
    }
    await fs.writeJson(state, { repo, sha: commit.sha });
    await reply('✅ Update installed. Restart the bot. If dependencies changed, run npm install first.');
  } catch (err) {
    await reply('❌ Update failed: ' + err.message + ' (check backups if copying had started).');
  } finally {
    if (temp) await fs.remove(temp).catch(() => {});
    busy = false;
  }
});
