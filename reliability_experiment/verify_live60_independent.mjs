#!/usr/bin/env node
// 独立复核 live60：不调用 live60_rerun.mjs 的统计函数，不发起网络请求。
// 从完整记录与原始 JSONL 重新判定 G0–G3、最终树、数字事实和 nearest-rank 延迟。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  analyze,
  extract,
  normalize,
  structuralOk,
  buildRuleTree,
} from './reliability_engine.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIVE_DIR = path.join(HERE, 'live60_rerun');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const records = readJson(path.join(LIVE_DIR, 'live60_records.json'));
const summary = readJson(path.join(LIVE_DIR, 'live60_results.json'));
const fixtures = readJson(path.join(HERE, 'bench_fixtures.json')).fixtures;
const rawRows = fs.readFileSync(path.join(LIVE_DIR, 'live60_raw.jsonl'), 'utf8')
  .split('\n').filter((line) => line.trim() !== '').map((line) => JSON.parse(line));

const checks = [];
const check = (name, ok, detail = '') => checks.push({ name, passed: ok === true, detail });
const fixtureById = new Map(fixtures.map((item) => [item.id, item]));
const rawById = new Map(rawRows.map((item) => [item.id, item]));
const analysisKeys = [
  'g0_parse', 'g1_contract', 'g2_outcome', 'g3_source', 'hardOk', 'softOk',
  'extractError', 'normalizeError', 'repaired',
];

function collectNumbers(value, out = new Set()) {
  if (typeof value === 'number' && Number.isFinite(value)) out.add(value);
  else if (Array.isArray(value)) for (const item of value) collectNumbers(item, out);
  else if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) collectNumbers(value[key], out);
  }
  return out;
}

function whitelistFor(fixture) {
  const whitelist = collectNumbers(fixture);
  whitelist.add(0);
  if (fixture.totalMinutes === 0) whitelist.add(25);
  return whitelist;
}

function asRuleFixture(fixture) {
  return {
    primary: {
      totalMinutes: fixture.totalMinutes,
      lastWeekMinutes: fixture.lastWeekMinutes,
      weekOverWeekPercent: fixture.weekOverWeekPercent,
      sessionCount: fixture.sessionCount,
      activeDays: fixture.activeDays,
      avgMinutesPerSession: fixture.avgMinutesPerSession,
      interruptCount: fixture.interruptCount,
      subjects: fixture.subjects,
    },
  };
}

function walkText(node, out = []) {
  if (node && typeof node === 'object') {
    if (typeof node.text === 'string') out.push(node.text);
    for (const child of node.children || []) walkText(child, out);
  }
  return out;
}

function nearestRank(values, percentile) {
  const ordered = [...values].sort((a, b) => a - b);
  if (!ordered.length) return null;
  const rank = Math.ceil((percentile / 100) * ordered.length);
  return ordered[Math.max(0, Math.min(ordered.length - 1, rank - 1))];
}

function blankMetrics(batch) {
  return {
    batch,
    total: 0,
    g0RawParse: 0,
    g1SoftSchema: 0,
    g2HardUsable: 0,
    g3FinalUsable: 0,
    direct: 0,
    repaired: 0,
    ruleFallback: 0,
    numberClaims: 0,
    consistentNumberClaims: 0,
    p50LatencyMs: null,
    p95LatencyMs: null,
  };
}

const independent = {
  structured: blankMetrics('structured'),
  bare: blankMetrics('bare'),
  overall: blankMetrics('overall'),
};
const rawMismatches = [];
const analysisMismatches = [];
const finalTreeFailures = [];
const factMismatches = [];
const quotaMismatches = [];
const seenIds = new Set();
let allHttp200 = true;
let allLatencyValid = true;
let allRawLengthValid = true;

for (const record of records) {
  const fixture = fixtureById.get(record.fixtureId);
  const raw = rawById.get(record.id);
  if (seenIds.has(record.id)) rawMismatches.push(`${record.id}: id 重复`);
  seenIds.add(record.id);
  if (!raw || raw.fixtureId !== record.fixtureId || raw.batch !== record.batch
    || raw.httpStatus !== record.httpStatus || raw.raw !== record.raw) {
    rawMismatches.push(record.id);
  }
  if (record.httpStatus !== 200) allHttp200 = false;
  if (!Number.isFinite(record.latencyMs) || record.latencyMs < 0) allLatencyValid = false;
  if (record.rawLength !== (record.raw || '').length) allRawLengthValid = false;

  const verdict = analyze(record.raw || '');
  for (const key of analysisKeys) {
    if (verdict[key] !== record.analysis?.[key]) {
      analysisMismatches.push(`${record.id}.${key}: independent=${verdict[key]} stored=${record.analysis?.[key]}`);
    }
  }

  let finalTree = null;
  if (verdict.g2_outcome === 'fail') {
    try {
      finalTree = buildRuleTree(asRuleFixture(fixture));
    } catch {
      finalTree = null;
    }
  } else {
    const extracted = extract(record.raw || '');
    if (!extracted.error) {
      const normalized = normalize(extracted.text);
      if (!normalized.error) finalTree = normalized.tree;
    }
  }
  const finalUsable = finalTree !== null && structuralOk(finalTree);
  if (!finalUsable) finalTreeFailures.push(record.id);

  const whitelist = whitelistFor(fixture);
  let claims = 0;
  let consistent = 0;
  if (finalUsable) {
    for (const text of walkText(finalTree)) {
      for (const match of text.match(/\d+/g) || []) {
        const value = Number(match);
        claims += 1;
        if (whitelist.has(value)) consistent += 1;
        else factMismatches.push(`${record.id}: 白名单外数字 ${value}`);
      }
    }
  }

  for (const metrics of [independent[record.batch], independent.overall]) {
    metrics.total += 1;
    if (verdict.g0_parse) metrics.g0RawParse += 1;
    if (verdict.g1_contract) metrics.g1SoftSchema += 1;
    if (verdict.g2_outcome !== 'fail') metrics.g2HardUsable += 1;
    if (finalUsable) metrics.g3FinalUsable += 1;
    if (verdict.g2_outcome === 'direct') metrics.direct += 1;
    if (verdict.g2_outcome === 'repaired') metrics.repaired += 1;
    if (verdict.g2_outcome === 'fail') metrics.ruleFallback += 1;
    metrics.numberClaims += claims;
    metrics.consistentNumberClaims += consistent;
  }
}

for (const metrics of Object.values(independent)) {
  const latencies = records
    .filter((record) => metrics.batch === 'overall' || record.batch === metrics.batch)
    .map((record) => record.latencyMs);
  metrics.p50LatencyMs = nearestRank(latencies, 50);
  metrics.p95LatencyMs = nearestRank(latencies, 95);
}

for (const fixture of fixtures) {
  for (const batch of ['structured', 'bare']) {
    const count = records.filter((record) => record.fixtureId === fixture.id && record.batch === batch).length;
    if (count !== 6) quotaMismatches.push(`${fixture.id}/${batch}: ${count}/6`);
  }
}

check('完整记录与原始 JSONL 均为 60 条且 id 唯一', records.length === 60 && rawRows.length === 60 && seenIds.size === 60);
check('原始 JSONL 与完整记录逐条一致', rawMismatches.length === 0, rawMismatches.join('; '));
check('5 份底稿 × 2 种提示 × 各 6 次', quotaMismatches.length === 0, quotaMismatches.join('; '));
check('60 次均为 HTTP 200', allHttp200);
check('耗时均为有限非负数，rawLength 与原始响应一致', allLatencyValid && allRawLengthValid);
check('独立 G0–G3 判定与记录逐项一致', analysisMismatches.length === 0, analysisMismatches.join('; '));
check('60 棵最终树均通过硬结构校验', finalTreeFailures.length === 0, finalTreeFailures.join(', '));
check('最终树数字均来自对应底稿白名单', factMismatches.length === 0, factMismatches.join('; '));

const summaryFields = [
  'total', 'g0RawParse', 'g1SoftSchema', 'g2HardUsable', 'g3FinalUsable',
  'direct', 'repaired', 'ruleFallback', 'p50LatencyMs', 'p95LatencyMs',
];
for (const batch of ['structured', 'bare', 'overall']) {
  const mismatches = summaryFields
    .filter((field) => summary[batch]?.[field] !== independent[batch][field])
    .map((field) => `${field}: summary=${summary[batch]?.[field]} independent=${independent[batch][field]}`);
  check(`${batch} 汇总值由原始记录独立重算一致`, mismatches.length === 0, mismatches.join('; '));
}

const failed = checks.filter((item) => !item.passed);
const output = {
  schemaVersion: 1,
  declaration: '本复核不发起网络请求，不调用原统计函数；从已保存的真实 API 原始响应独立重算。60 次结果只描述该批次，不外推模型总体成功率。裸提示的原始文本不进入最终树；规则兜底树由对应合成底稿生成。',
  checks,
  independent,
  factScope: '仅统计最终展示树的整数数字声明；subject 与 direction 的专项语义核查由离线 fact_check 覆盖。本项不宣称覆盖全部语义事实。',
  result: failed.length === 0 ? 'PASS' : 'FAIL',
};
fs.writeFileSync(
  path.join(LIVE_DIR, 'live60_independent_verification.json'),
  JSON.stringify(output, null, 2) + '\n',
  'utf8',
);
for (const item of checks) console.log(`${item.passed ? 'PASS' : 'FAIL'} ${item.name}${item.detail ? ' — ' + item.detail : ''}`);
console.log(`独立复核：${checks.length - failed.length}/${checks.length} 项通过`);
console.log(`总体：G0 ${independent.overall.g0RawParse}/60；G2 ${independent.overall.g2HardUsable}/60；G3 ${independent.overall.g3FinalUsable}/60；p50=${independent.overall.p50LatencyMs}ms；p95=${independent.overall.p95LatencyMs}ms`);
console.log(`最终树数字事实：${independent.overall.consistentNumberClaims}/${independent.overall.numberClaims}`);
process.exitCode = failed.length === 0 ? 0 : 1;
