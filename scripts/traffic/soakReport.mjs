// usage: node scripts/traffic/soakReport.mjs <log.txt> [more.txt ...]
// Reads soak.mjs logs and reports PASS/FAIL per file (exit 0 all pass, 1 any fail, 2 usage).
import fs from 'node:fs';

if (process.argv.length < 3) {
  console.error('usage: node scripts/traffic/soakReport.mjs <log.txt> [more.txt ...]');
  process.exit(2);
}

const num = (token) => {
  const value = token == null || token === '' ? NaN : Number(token);
  return Number.isFinite(value) ? value : null;
};
const shown = (value) => (value == null ? '?' : String(value));
const fixed = (value, digits = 1) => (value == null ? '?' : value.toFixed(digits));

function parseLog(text) {
  const lines = text.split(/\r?\n/);
  const rows = [];
  let inTable = false;
  for (const line of lines) {
    if (/^hour\s+onRoad\b/.test(line.trim())) { inTable = true; continue; }
    if (!inTable || !/^\s*\d/.test(line)) continue;
    const groups = line.split('|');
    if (groups.length < 3) continue;
    const head = groups[0].trim().split(/\s+/);
    const counts = (groups[2] || '').trim().split(/\s+/);
    const hour = num(head[0]);
    if (hour == null) continue;
    rows.push({ hour, onRoad: num(head[1]), stuck60: num(head[5]), removed: num(counts[1]) });
  }
  const usage = lines.find((line) => line.startsWith('USAGE')) || null;
  const errorsLine = lines.find((line) => /^errors\b/.test(line)) || null;
  const usageField = (key) => {
    const match = usage && usage.match(new RegExp(`"${key}"\\s*:\\s*(-?\\d+(?:\\.\\d+)?)`));
    return match ? Number(match[1]) : null;
  };
  const errorsMatch = errorsLine && errorsLine.match(/^errors\s+(-?\d+(?:\.\d+)?)/);
  return { rows, usage, wrongWay: usageField('wrongWay'), noExit: usageField('noExit'),
    errors: errorsMatch ? Number(errorsMatch[1]) : null };
}

function report(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); }
  catch { return { pass: false, line: `${file}: FAIL rows=? mean=? peak=? removed=? wrongWay=? noExit=? errors=? growth=? reasons=unreadable` }; }
  const parsed = parseLog(text);
  const { rows } = parsed;
  const stuck = rows.map((row) => row.stuck60).filter((value) => value != null);
  const mean = stuck.length ? stuck.reduce((sum, value) => sum + value, 0) / stuck.length : null;
  let peak = null, peakHour = null;
  for (const row of rows) {
    if (row.stuck60 != null && (peak == null || row.stuck60 > peak)) { peak = row.stuck60; peakHour = row.hour; }
  }
  const removed = rows.length ? rows[rows.length - 1].removed : null;
  let growth = 'n/a';
  let growing = false;
  if (rows.length >= 96) {
    const first = rows.slice(0, 48).map((row) => row.stuck60);
    const last = rows.slice(-48).map((row) => row.stuck60);
    if (first.every((value) => value != null) && last.every((value) => value != null)) {
      const firstMean = first.reduce((sum, value) => sum + value, 0) / 48;
      const lastMean = last.reduce((sum, value) => sum + value, 0) / 48;
      growth = `${firstMean.toFixed(1)} -> ${lastMean.toFixed(1)}`;
      growing = lastMean > firstMean * 1.5 + 10;
    } else growth = '?';
  }
  const jam = rows.some((row) => row.stuck60 != null && row.onRoad != null && row.stuck60 > row.onRoad * 0.05);
  const reasons = [];
  const badRow = rows.some((row) => row.onRoad == null || row.stuck60 == null || row.removed == null);
  if (!rows.length || badRow || !parsed.usage || parsed.wrongWay == null || parsed.noExit == null || parsed.errors == null) reasons.push('incomplete');
  if (parsed.wrongWay != null && parsed.wrongWay > 0) reasons.push('wrongWay');
  if (parsed.noExit != null && parsed.noExit > 0) reasons.push('noExit');
  if (parsed.errors != null && parsed.errors > 0) reasons.push('errors');
  if (jam) reasons.push('jam');
  if (growing) reasons.push('growing');
  const peakText = peak == null ? '?' : `${peak}@${peakHour}`;
  const suffix = reasons.length ? ` reasons=${reasons.join(',')}` : '';
  const line = `${file}: ${reasons.length ? 'FAIL' : 'PASS'} rows=${rows.length} mean=${fixed(mean)} peak=${peakText} removed=${shown(removed)} wrongWay=${shown(parsed.wrongWay)} noExit=${shown(parsed.noExit)} errors=${shown(parsed.errors)} growth=${growth}${suffix}`;
  return { pass: !reasons.length, line };
}

let failed = false;
for (const file of process.argv.slice(2)) {
  const result = report(file);
  console.log(result.line);
  failed ||= !result.pass;
}
process.exit(failed ? 1 : 0);
