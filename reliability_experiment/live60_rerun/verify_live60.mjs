import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const lines = fs.readFileSync(path.join(here, 'live60_raw.jsonl'), 'utf8').trim().split('\n');
const records = lines.map((line) => JSON.parse(line));
const summary = JSON.parse(fs.readFileSync(path.join(here, 'live60_results.json'), 'utf8'));
const counts = records.reduce((acc, item) => {
  acc.total += 1;
  acc[item.batch] = (acc[item.batch] || 0) + 1;
  acc[`http_${item.httpStatus}`] = (acc[`http_${item.httpStatus}`] || 0) + 1;
  return acc;
}, { total: 0 });
if (counts.total !== 60 || counts.structured !== 30 || counts.bare !== 30 || counts.http_200 !== 60) {
  console.error('VERIFY_FAILED', counts);
  process.exit(1);
}
if (summary.overall.g3FinalUsable !== 60 || summary.overall.direct !== 30 || summary.overall.ruleFallback !== 30) {
  console.error('SUMMARY_FAILED', summary.overall);
  process.exit(1);
}
console.log('VERIFY_OK', JSON.stringify(counts));
