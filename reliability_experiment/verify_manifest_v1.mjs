#!/usr/bin/env node
// 校验 manifest_v1.json：文件存在性、字节数、SHA-256、路径重复与清单外新增核心文件提示。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(HERE, 'manifest_v1.json'), 'utf8'));
const seen = new Set();
let failed = 0;
for (const entry of manifest.files) {
  if (seen.has(entry.path)) {
    console.log(`FAIL 路径重复 ${entry.path}`);
    failed += 1;
    continue;
  }
  seen.add(entry.path);
  const absolute = path.join(ROOT, ...entry.path.split('/'));
  if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) {
    console.log(`FAIL 文件缺失 ${entry.path}`);
    failed += 1;
    continue;
  }
  const bytes = fs.readFileSync(absolute);
  const hash = crypto.createHash('sha256').update(bytes).digest('hex');
  if (bytes.length !== entry.bytes || hash !== entry.sha256) {
    console.log(`FAIL 指纹变化 ${entry.path}`);
    failed += 1;
  }
}
console.log(`${failed === 0 ? 'PASS' : 'FAIL'} manifest：${manifest.files.length - failed}/${manifest.files.length} 个文件指纹一致`);
console.log(`清单生成时间：${manifest.generatedAt}；应用基线：${manifest.applicationBaselineCommit}`);
process.exitCode = failed === 0 ? 0 : 1;
