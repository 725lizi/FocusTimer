#!/usr/bin/env node
// 可复现实验包 v1 统一入口：只运行离线脚本和已保存数据的独立复核，绝不发起模型/API 请求。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const LOG_DIR = path.join(HERE, 'verification_logs_v1');
fs.mkdirSync(LOG_DIR, { recursive: true });

const steps = [
  { name: 'corpus-validation', script: 'validate_corpus.mjs', outputs: [] },
  { name: 'offline-ablation', script: 'ablation_g0g3.mjs', outputs: ['ablation_results.json', 'ablation_table.md'] },
  { name: 'offline-fact-check', script: 'fact_check.mjs', outputs: ['fact_check_results.json', 'fact_check_report.md'] },
  { name: 'offline-logging', script: 'run_logging.mjs', outputs: ['run_logs.json', 'failure_cases.json', 'failure_cases.md'] },
  { name: 'independent-offline-verification', script: 'verify_fact_log_independent.mjs', outputs: [] },
  { name: 'independent-live20-verification', script: 'verify_live_independent.mjs', outputs: [] },
  { name: 'independent-live60-verification', script: 'verify_live60_independent.mjs', outputs: ['live60_rerun/live60_independent_verification.json'] },
  { name: 'research-snapshot-verification', script: 'verify_research_snapshot.mjs', outputs: ['device_research_mode_verification.json'] },
];

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
function hashes(outputs) {
  return Object.fromEntries(outputs.map((file) => [file, sha256(path.join(HERE, file))]));
}
function git(args) {
  const result = spawnSync('git', ['-C', ROOT, ...args], { encoding: 'utf8' });
  return result.status === 0 ? result.stdout.trim() : null;
}

const results = [];
for (const step of steps) {
  const started = performance.now();
  const invocations = [];
  const runOnce = (label) => {
    const result = spawnSync(process.execPath, [path.join(HERE, step.script)], {
      cwd: HERE,
      encoding: 'utf8',
      env: { ...process.env, NO_COLOR: '1' },
      timeout: 120000,
    });
    const combined = `$ node ${step.script}\n${result.stdout || ''}${result.stderr || ''}`;
    const logName = `${step.name}.${label}.log`;
    fs.writeFileSync(path.join(LOG_DIR, logName), combined, 'utf8');
    const invocation = {
      label,
      exitCode: result.status,
      signal: result.signal,
      error: result.error ? String(result.error.message || result.error) : null,
      log: `verification_logs_v1/${logName}`,
    };
    invocations.push(invocation);
    return invocation;
  };

  const first = runOnce('run1');
  let deterministic = null;
  let firstHashes = null;
  let secondHashes = null;
  if (step.outputs.length > 0 && first.exitCode === 0) {
    firstHashes = hashes(step.outputs);
    const second = runOnce('run2');
    if (second.exitCode === 0) {
      secondHashes = hashes(step.outputs);
      deterministic = JSON.stringify(firstHashes) === JSON.stringify(secondHashes);
    }
  }
  const passed = invocations.every((item) => item.exitCode === 0) && deterministic !== false;
  results.push({
    name: step.name,
    script: step.script,
    networkAccess: false,
    invocations,
    deterministicOutputs: step.outputs.length > 0 ? {
      checked: deterministic === true,
      files: step.outputs,
      firstHashes,
      secondHashes,
    } : null,
    passed,
    durationMs: Math.round((performance.now() - started) * 1000) / 1000,
  });
  console.log(`${passed ? 'PASS' : 'FAIL'} ${step.name}`);
}

const passedSteps = results.filter((item) => item.passed).length;
const report = {
  schemaVersion: 1,
  packageVersion: 'reproducibility-v1',
  ranAt: new Date().toISOString(),
  declaration: '本入口只执行离线合成实验和对既有原始记录的独立复核；不会运行 deepseek_bench.mjs、doubao_bench.mjs、live_api_test_doubao.mjs 或 live60_rerun.mjs，不读取 API Key，不发起网络请求。真实 API 数字属于历史已保存批次，不是本次重新联网产生。',
  environment: {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    projectCommit: git(['rev-parse', 'HEAD']),
    projectBranch: git(['branch', '--show-current']),
  },
  stepCount: steps.length,
  passedSteps,
  failedSteps: steps.length - passedSteps,
  deterministicRule: '凡产生派生文件的脚本连续运行两次，逐文件 SHA-256 必须完全一致。',
  steps: results,
  result: passedSteps === steps.length ? 'PASS' : 'FAIL',
};
fs.writeFileSync(path.join(HERE, 'verification_v1.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
console.log(`可复现实验包 v1：${passedSteps}/${steps.length} 步通过；报告 verification_v1.json`);
process.exitCode = passedSteps === steps.length ? 0 : 1;
