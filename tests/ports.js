// לכל קובץ בדיקה פורט משלו, כדי שאפשר יהיה להריץ את הבדיקות במקביל. הפעלה: node tests/ports.js
// נוסף אחרי ש-team-chapters נפל שוב ושוב על פורט תפוס (docs/TEST-LOG.md)
const fs = require('node:fs');
const path = require('node:path');

const owner = new Map();
const bad = [];
for (const f of fs.readdirSync(__dirname).filter((x) => x.endsWith('.js') && x !== 'ports.js')) {
  const src = fs.readFileSync(path.join(__dirname, f), 'utf8');
  const ports = new Set([...src.matchAll(/(?:PORT\w*\s*[:=][^\n;]*?|\b(?:run|server)\()['"]?\b([34]\d{3})\b/g)].map((m) => m[1]));
  for (const p of ports) { if (owner.has(p)) bad.push(`${p}: ${owner.get(p)}, ${f}`); else owner.set(p, f); }
}
console.log(bad.length ? `FAIL  פורט משותף לשני קבצים\n${bad.join('\n')}` : `${owner.size} ports, each used by one test file`);
process.exitCode = bad.length ? 1 : 0;
