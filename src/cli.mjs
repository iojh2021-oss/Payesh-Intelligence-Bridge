#!/usr/bin/env node
import { createServer } from 'node:http';
import { createReadStream, existsSync, readFileSync, statSync, cpSync, rmSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { analyze } from './pipeline.mjs';
import { apply, check, runTests } from './proposals.mjs';
import { audit, readJson, verifyAudit, writeFile } from './util.mjs';
import { buildPrompt, TASKS } from '../web/lib/prompts.js';
import { validateResponse } from '../web/lib/response.js';

const ROOT = resolve(fileURLToPath(import.meta.url), '../..');
process.chdir(ROOT);
const HELP = `PIB — Payesh Intelligence Bridge
  pib analyze [--force] [--source URL_OR_PATH]
  pib prompt <${Object.keys(TASKS).join('|')}> [--question "..."] [--budget 12000]
  pib validate <response.txt> --task-id ID
  pib proposal check <proposal.json>
  pib proposal apply <proposal.json> --approval <approval.json> [--run-tests]
  pib site            build the static dashboard into site/
  pib serve [--port 8787]
  pib audit`;

const { values: o, positionals: [cmd, a1, a2] } = parseArgs({ allowPositionals: true, options: {
  force: { type: 'boolean' }, source: { type: 'string' }, question: { type: 'string' }, budget: { type: 'string' },
  'task-id': { type: 'string' }, approval: { type: 'string' }, 'run-tests': { type: 'boolean' }, port: { type: 'string' } } });
const load = p => { const v = readJson(p, undefined); if (v === undefined) throw new Error(`file not found: ${p}`); return v; };
const knowledge = () => load('reports/latest/knowledge.json');

function buildSite() {
  rmSync('site', { recursive: true, force: true });
  cpSync('web', 'site', { recursive: true });
  if (existsSync('reports/latest')) cpSync('reports/latest', 'site/data', { recursive: true });
  if (existsSync('reports/memory.json')) cpSync('reports/memory.json', 'site/data/memory.json');
}

async function main() {
  if (cmd === 'analyze') {
    const config = load('config/pib.json');
    if (o.source) config.source = o.source;
    const r = await analyze({ config, force: o.force });
    console.log(JSON.stringify(r, null, 2));
    process.exitCode = r.status === 'halt' ? 2 : 0;
  } else if (cmd === 'prompt') {
    if (!a1) throw new Error(HELP);
    const p = buildPrompt(knowledge(), a1, { question: o.question, budget: Number(o.budget) || undefined });
    writeFile(`state/tasks/${p.taskId}.json`, p);
    audit('state/audit.jsonl', 'prompt', { task_id: p.taskId, parts: p.parts.length });
    console.log(p.parts.join('\n\n===== پیام بعدی =====\n\n'));
    console.error(`\ntask_id: ${p.taskId}`);
  } else if (cmd === 'validate') {
    if (!a1 || !o['task-id']) throw new Error(HELP);
    const r = validateResponse(readFileSync(a1, 'utf8'), { taskId: o['task-id'], files: knowledge().files });
    audit('state/audit.jsonl', 'validate', { task_id: o['task-id'], ok: r.ok, risk: r.risk });
    console.log(JSON.stringify(r, null, 2));
    process.exitCode = r.ok ? 0 : 1;
  } else if (cmd === 'proposal' && a1 === 'check' && a2) {
    console.log(JSON.stringify(check(load(a2), '.cache/source.git'), null, 2));
  } else if (cmd === 'proposal' && a1 === 'apply' && a2) {
    if (!o.approval) throw new Error('--approval is required');
    const proposal = load(a2), approval = load(o.approval);
    const info = check(proposal, '.cache/source.git');
    console.log(info.diffstat);
    console.log(proposal.patch);
    // A second, interactive confirmation: scripts and workflows cannot approve.
    if (!process.stdin.isTTY) throw new Error('apply needs an interactive terminal');
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const word = info.patch_sha256.slice(0, 8);
    const typed = await rl.question(`برای اعمال روی شاخهٔ محلی، «${word}» را تایپ کنید: `);
    rl.close();
    if (typed.trim() !== word) throw new Error('not confirmed');
    const r = apply(proposal, approval, '.cache/source.git');
    if (o['run-tests']) r.tests = runTests(r.dir, r.files);
    audit('state/audit.jsonl', 'proposal-applied', { id: r.id, commit: r.commit, approved_by: approval.approved_by, tests: r.tests?.map(t => [t.name, t.result]) });
    writeFile(`state/proposals/${r.id}.json`, r);
    console.log(JSON.stringify(r, null, 2));
    console.log('\nچیزی push نشد. پس از بازبینی، خودتان از این شاخه Pull Request بسازید.');
  } else if (cmd === 'site') {
    buildSite(); console.log('site/ ready');
  } else if (cmd === 'serve') {
    buildSite();
    const base = resolve('site'), port = Number(o.port) || 8787;
    const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.md': 'text/markdown; charset=utf-8' };
    createServer((req, res) => {
      let file;
      try { file = join(base, decodeURIComponent(new URL(req.url, 'http://x').pathname)); } catch { res.writeHead(400).end(); return; }
      if (file !== base && !file.startsWith(base + sep)) { res.writeHead(403).end(); return; }
      if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
      if (!existsSync(file)) { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      createReadStream(file).pipe(res);
    }).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}`));
  } else if (cmd === 'audit') {
    console.log(verifyAudit('state/audit.jsonl'));
  } else console.log(HELP);
}
main().catch(e => { console.error('خطا: ' + e.message); process.exitCode = 1; });
