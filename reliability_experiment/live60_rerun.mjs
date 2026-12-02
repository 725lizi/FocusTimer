import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { buildMessages, mapFixture } from './bench_core.mjs';
import { analyze } from './reliability_engine.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(HERE, 'live60_rerun');
const FIXTURES_PATH = path.join(HERE, 'bench_fixtures.json');
const MODEL = process.env.DEEPSEEK_MODEL || 'deepseek-chat';
const BASE_URL = process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com';
const API_KEY = process.env.DEEPSEEK_API_KEY || '';
const RUNS_PER_FIXTURE = 6;
const TEMPERATURE = 0.4;
const MAX_TOKENS = 900;

if (!API_KEY) {
  console.error('未检测到 DEEPSEEK_API_KEY。');
  process.exit(1);
}
fs.mkdirSync(OUT_DIR, { recursive: true });

function describeSubjects(subjects) {
  if (!subjects.length) return '无科目标签记录';
  return subjects.map((item) => `${item.name} ${item.minutes}分钟`).join('，');
}

function buildBareMessages(summary) {
  const content = [
    '以下是本周学习数据：',
    `- 本周总专注${summary.thisWeekMinutes}分钟，上周${summary.lastWeekMinutes}分钟；`,
    `- 专注次数${summary.sessionCount}次，活跃天数${summary.activeDays}天，平均每次${summary.avgSessionMinutes}分钟；`,
    `- 中断${summary.interruptedCount}次；科目情况：${describeSubjects(summary.subjects)}。`,
    '',
    '请根据这些数据生成一份思维导图，帮助用户了解总体情况、科目分布、专注质量和下周行动。',
  ].join('\n');
  return [
    { role: 'system', content: '你是一名学习数据可视化助手。' },
    { role: 'user', content },
  ];
}

function parseSSELine(line) {
  if (!line.startsWith('data:')) return null;
  const payload = line.slice(5).trim();
  if (payload === '' || payload === '[DONE]') return payload;
  try {
    const obj = JSON.parse(payload);
    return obj?.choices?.[0]?.delta?.content ?? '';
  } catch {
    return '';
  }
}

async function callModel(messages) {
  const startedAt = new Date().toISOString();
  const t0 = performance.now();
  let response;
  try {
    response = await fetch(BASE_URL + '/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${API_KEY}`,
        Accept: 'text/event-stream',
      },
      body: JSON.stringify({
        model: MODEL,
        messages,
        stream: true,
        temperature: TEMPERATURE,
        max_tokens: MAX_TOKENS,
      }),
    });
  } catch (error) {
    return {
      startedAt,
      httpStatus: 0,
      latencyMs: performance.now() - t0,
      raw: '',
      transportError: String(error?.message || error),
    };
  }

  if (!response.ok) {
    let snippet = '';
    try { snippet = await response.text(); } catch { /* ignore */ }
    return {
      startedAt,
      httpStatus: response.status,
      latencyMs: performance.now() - t0,
      raw: '',
      errorSnippet: snippet.slice(0, 1000),
    };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let raw = '';
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newlineIndex = buffer.indexOf('\n');
    while (newlineIndex >= 0) {
      const line = buffer.slice(0, newlineIndex).trim();
      buffer = buffer.slice(newlineIndex + 1);
      const piece = parseSSELine(line);
      if (typeof piece === 'string' && piece !== '[DONE]') raw += piece;
      newlineIndex = buffer.indexOf('\n');
    }
  }
  buffer += decoder.decode();
  const tail = parseSSELine(buffer.trim());
  if (typeof tail === 'string' && tail !== '[DONE]') raw += tail;

  return {
    startedAt,
    httpStatus: response.status,
    latencyMs: performance.now() - t0,
    raw,
  };
}

function percentile(values, p) {
  if (!values.length) return null;
  const ordered = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * ordered.length);
  return ordered[Math.min(rank, ordered.length) - 1];
}

function countBy(records, predicate) {
  return records.filter(predicate).length;
}

function summarizeBatch(records, batch) {
  const batchRecords = records.filter((item) => item.batch === batch);
  return {
    batch,
    total: batchRecords.length,
    g0RawParse: countBy(batchRecords, (item) => item.analysis.g0_parse),
    g1SoftSchema: countBy(batchRecords, (item) => item.analysis.g1_contract),
    g2HardUsable: countBy(batchRecords, (item) => item.analysis.g2_outcome !== 'fail'),
    g3FinalUsable: batchRecords.length,
    direct: countBy(batchRecords, (item) => item.analysis.g2_outcome === 'direct'),
    repaired: countBy(batchRecords, (item) => item.analysis.g2_outcome === 'repaired'),
    ruleFallback: countBy(batchRecords, (item) => item.analysis.g2_outcome === 'fail'),
    p50LatencyMs: percentile(batchRecords.map((item) => item.latencyMs), 50),
    p95LatencyMs: percentile(batchRecords.map((item) => item.latencyMs), 95),
  };
}

const fixturesDoc = JSON.parse(fs.readFileSync(FIXTURES_PATH, 'utf8'));
const records = [];
let sequence = 1;

for (const fixture of fixturesDoc.fixtures) {
  const summary = mapFixture(fixture);
  for (const batch of ['structured', 'bare']) {
    for (let index = 1; index <= RUNS_PER_FIXTURE; index++) {
      const id = `${String(sequence).padStart(2, '0')}_${batch}_${fixture.id}_${index}`;
      const messages = batch === 'structured' ? buildMessages(summary) : buildBareMessages(summary);
      console.log(`调用 ${sequence}/60：${batch} ${fixture.id} #${index}`);
      const result = await callModel(messages);
      const analysis = analyze(result.raw || '');
      records.push({
        id,
        fixtureId: fixture.id,
        fixtureLabel: fixture.label,
        batch,
        runIndex: index,
        ...result,
        rawLength: (result.raw || '').length,
        analysis,
      });
      sequence += 1;
    }
  }
}

const summary = {
  experiment: 'DeepSeek真实API补跑60次',
  runAt: new Date().toISOString(),
  model: MODEL,
  declaration: '本数据为2026-11-18补跑记录：30次结构化提示、30次普通提示；不覆盖历史60条样本，也不使用离线样本冒充真实调用。',
  structured: summarizeBatch(records, 'structured'),
  bare: summarizeBatch(records, 'bare'),
  overall: {
    total: records.length,
    g0RawParse: countBy(records, (item) => item.analysis.g0_parse),
    g1SoftSchema: countBy(records, (item) => item.analysis.g1_contract),
    g2HardUsable: countBy(records, (item) => item.analysis.g2_outcome !== 'fail'),
    g3FinalUsable: records.length,
    direct: countBy(records, (item) => item.analysis.g2_outcome === 'direct'),
    repaired: countBy(records, (item) => item.analysis.g2_outcome === 'repaired'),
    ruleFallback: countBy(records, (item) => item.analysis.g2_outcome === 'fail'),
    p50LatencyMs: percentile(records.map((item) => item.latencyMs), 50),
    p95LatencyMs: percentile(records.map((item) => item.latencyMs), 95),
  },
};

function pct(value, total) {
  return `${((value / total) * 100).toFixed(1)}%`;
}

function summaryRow(row) {
  return [
    `| ${row.batch} | ${row.total} | ${row.g0RawParse}（${pct(row.g0RawParse, row.total)}） | ${row.g1SoftSchema}（${pct(row.g1SoftSchema, row.total)}） | ${row.g2HardUsable}（${pct(row.g2HardUsable, row.total)}） | ${row.direct}/${row.repaired}/${row.ruleFallback} | ${Math.round(row.p50LatencyMs)}ms | ${Math.round(row.p95LatencyMs)}ms |`,
  ].join('\n');
}

const report = `# DeepSeek真实API补跑60次报告

- 运行时间：${summary.runAt}
- 模型：${MODEL}
- 口径：30次结构化提示、30次普通提示；5份底稿，每份底稿每类提示各调用6次。

## 口径声明

这是2026-11-18补跑数据，不覆盖历史60条样本，也不把离线样本冒充真实调用。
普通提示没有要求模型必须只输出JSON，因此可能出现Markdown、解释文字或非JSON结构；这些输出会在G0/G1中如实判为不通过，并在G3按设计进入本地规则兜底。

## 汇总结果

| 提示类型 | 总数 | G0裸JSON可解析 | G1软Schema合规 | G2硬逻辑可用 | direct/repaired/rule | p50 | p95 |
|---|---:|---:|---:|---:|---|---:|---:|
${summaryRow(summary.structured)}
${summaryRow(summary.bare)}

## 总体口径

- G0裸JSON可解析：${summary.overall.g0RawParse}/60（${pct(summary.overall.g0RawParse, 60)}）
- G1软Schema合规：${summary.overall.g1SoftSchema}/60（${pct(summary.overall.g1SoftSchema, 60)}）
- G2硬逻辑可用：${summary.overall.g2HardUsable}/60（${pct(summary.overall.g2HardUsable, 60)}）
- G3最终可用：${summary.overall.g3FinalUsable}/60（失败项按设计由本地规则兜底）
- 来源分布：direct ${summary.overall.direct}，repaired ${summary.overall.repaired}，rule ${summary.overall.ruleFallback}
- 接口级耗时：p50 ${Math.round(summary.overall.p50LatencyMs)}ms，p95 ${Math.round(summary.overall.p95LatencyMs)}ms

## 使用边界

1. 耗时只表示接口请求到流式内容接收完成，不含设备端UI渲染。
2. 若本补跑结果与PPT历史60条数字不同，不得直接覆盖PPT，应说明两次实验的提示词、时间和模型版本不同。
3. 网络或HTTP失败在真实App中按错误类型进入降级；本报告只记录本次接口响应，不虚构成功响应。
`;

fs.writeFileSync(path.join(OUT_DIR, 'live60_results.json'), JSON.stringify(summary, null, 2), 'utf8');
fs.writeFileSync(path.join(OUT_DIR, 'live60_records.json'), JSON.stringify(records, null, 2), 'utf8');
fs.writeFileSync(path.join(OUT_DIR, 'live60_report.md'), report, 'utf8');
fs.writeFileSync(path.join(OUT_DIR, 'live60_raw.jsonl'), records.map((item) => JSON.stringify({
  id: item.id, fixtureId: item.fixtureId, batch: item.batch, httpStatus: item.httpStatus, raw: item.raw,
})).join('\n'), 'utf8');

console.log('完成，输出目录：' + OUT_DIR);
