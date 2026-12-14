/**
 * Puts a ready-made question set into the site's admin page (Question sets),
 * where the admin sends it to players. No Claude budget is used.
 *   npm run add-set -- private/sets/science.json            check it only
 *   npm run add-set -- private/sets/science.json --local    add it to the local test copy
 *   npm run add-set -- private/sets/science.json --live     add it to the live site
 *   ... --live --to "Sam,Alex"                              and send it to these players
 * Uses the Cloudflare sign-in on this computer (the same one that deploys).
 * Runs on Node directly (type stripping): keep to erasable TypeScript.
 */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { countQuestions, parseQuestionSet, SET_FILE_TYPE, SET_LIMITS } from '../src/domain/study/questionSet.ts';

const args = process.argv.slice(2);
const file = args.find((a) => a.endsWith('.json'));
const where = args.includes('--live') ? '--remote' : args.includes('--local') ? '--local' : null;
const toAt = args.indexOf('--to');
const to = toAt >= 0 ? (args[toAt + 1] ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean) : [];
const stop = (m: string): never => { console.error(m); process.exit(1); };
if (!file) stop('Give the set file: npm run add-set -- private/sets/name.json');

const { set, problems } = parseQuestionSet(JSON.parse(readFileSync(file!, 'utf8')));
if (!set) stop(`This set isn't ready:\n- ${problems.join('\n- ')}`);
const units = set!.units.map((u) => u.name);
console.log(`${set!.title} (${set!.subject}): ${countQuestions(set!)} questions in ${units.length} unit(s): ${units.join(', ')}`);
const bytes = Buffer.from(JSON.stringify(set));
if (bytes.length > SET_LIMITS.bytes) stop('The set is over 20 MB. Use smaller pictures.');
if (!where) { console.log('Checked only. Add --live to put it on the site.'); process.exit(0); }

const d1 = (...a: string[]) => execFileSync('npx', ['wrangler', 'd1', 'execute', 'pokermans', where!, '--json', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 50_000_000 });
const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
let players: { id: string; name: string }[] = [];
if (to.length) {
  const all = (JSON.parse(d1('--command', 'SELECT id, name FROM players')) as { results: { id: string; name: string }[] }[])[0].results;
  players = to.map((n) => all.find((p) => p.name.toLowerCase() === n) ?? stop(`There is no player called "${n}". Players: ${all.map((p) => p.name).join(', ')}`));
}
const now = new Date().toISOString();
const id = `qs_${randomUUID().replace(/-/g, '')}`;
const sql = [`INSERT INTO question_sets (id, title, subject, units, question_count, size, created_at) VALUES (${q(id)}, ${q(set!.title)}, ${q(set!.subject)}, ${q(JSON.stringify(units))}, ${countQuestions(set!)}, ${bytes.length}, ${q(now)});`];
// D1 statements are limited to 100 KB, and hex doubles the size.
for (let i = 0, n = 0; i < bytes.length; i += 40_000, n++) sql.push(`INSERT INTO question_set_chunks (set_id, idx, data) VALUES (${q(id)}, ${n}, X'${bytes.subarray(i, i + 40_000).toString('hex')}');`);
for (const p of players) {
  const did = `md_${randomUUID().replace(/-/g, '')}`;
  sql.push(
    `INSERT INTO material_files (drop_id, idx, name, type, size, uploaded) VALUES (${q(did)}, 0, 'set.json', ${q(SET_FILE_TYPE)}, ${bytes.length}, 1);`,
    `INSERT INTO material_chunks (drop_id, file_idx, idx, data) SELECT ${q(did)}, 0, idx, data FROM question_set_chunks WHERE set_id = ${q(id)};`,
    `INSERT INTO material_drops (id, player_id, subject, file_count, created_at, ready_at, set_id) VALUES (${q(did)}, ${q(p.id)}, ${q(set!.subject)}, 1, ${q(now)}, ${q(now)}, ${q(id)});`,
  );
}
const dir = mkdtempSync(join(tmpdir(), 'pm-set-'));
try {
  const f = join(dir, 'set.sql');
  writeFileSync(f, sql.join('\n'));
  d1('--yes', '--file', f);
} finally { rmSync(dir, { recursive: true }); }
console.log(players.length ? `Added, and sent to ${players.map((p) => p.name).join(', ')}.` : 'Added. Send it from the admin page: Question sets.');
