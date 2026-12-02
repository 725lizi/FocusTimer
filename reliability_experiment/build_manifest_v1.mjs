#!/usr/bin/env node
// 生成 v1 文件指纹清单。路径统一相对仓库根目录，清单自身不参与哈希，避免循环依赖。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const rel = (file) => path.posix.join('reliability_experiment', file.replaceAll(path.sep, '/'));
const entries = [];
const add = (file, origin, evidenceType, role) => entries.push({ path: file, origin, evidenceType, role });
const addLocal = (file, origin, evidenceType, role) => add(rel(file), origin, evidenceType, role);

addLocal('.gitattributes', 'configuration', 'package-tooling', '固定LF换行，保护跨平台文件指纹');
addLocal('fault_corpus.jsonl', 'raw', 'synthetic-offline', '80条人工合成故障样本：60条内容、20条网络');
addLocal('summary_fixture.json', 'raw', 'synthetic-offline', '离线内容样本与规则树的固定数字底稿');
addLocal('bench_fixtures.json', 'raw', 'synthetic-offline', '真实API批次使用的5份人工合成底稿');
addLocal('deepseek_bench_results.json', 'raw+derived', 'real-api-record', '20次真实API原始响应、逐条判定与汇总');
addLocal('live60_rerun/live60_raw.jsonl', 'raw', 'real-api-record', '60次真实API原始响应最小记录');
addLocal('live60_rerun/live60_records.json', 'raw+derived', 'real-api-record', '60次真实API完整响应、耗时与逐条判定');
addLocal('device_research_mode_snapshot.xml', 'raw', 'device-system-event', 'Pura26研究模式5条匿名系统事件快照');
addLocal('application_test_result_259.txt', 'raw', 'application-test', 'fa9472d应用版本259项单元测试原始报告');
addLocal('device_offline_verification.md', 'raw-narrative', 'device-record', 'API 24真实网络不可达降级验证记录');
addLocal('device_regression_verification.md', 'raw-narrative', 'historical-device-record', '早期API 24设备回归记录，非当前版本结论');

const scripts = [
  'reliability_engine.mjs', 'validate_corpus.mjs', 'ablation_g0g3.mjs',
  'fact_check.mjs', 'run_logging.mjs', 'verify_fact_log_independent.mjs',
  'bench_core.mjs', 'deepseek_bench.mjs', 'verify_live_independent.mjs',
  'live60_rerun.mjs', 'live60_rerun/verify_live60.mjs', 'verify_live60_independent.mjs',
  'verify_research_snapshot.mjs', 'run_reproducibility_v1.mjs',
  'build_manifest_v1.mjs', 'verify_manifest_v1.mjs',
];
for (const file of scripts) addLocal(file, 'script', file.includes('bench') || file === 'live60_rerun.mjs' ? 'historical-online-generator' : 'offline-reproduction', '复现、独立复核或历史数据生成脚本');

const derived = [
  'ablation_results.json', 'ablation_table.md', 'fact_check_results.json',
  'fact_check_report.md', 'run_logs.json', 'failure_cases.json', 'failure_cases.md',
  'deepseek_bench_report.md', 'live60_rerun/live60_results.json',
  'live60_rerun/live60_report.md', 'live60_rerun/live60_independent_verification.json',
  'device_research_mode_verification.json', 'verification_v1.json',
];
for (const file of derived) addLocal(file, 'derived', file.includes('live') ? 'real-api-derived' : 'offline-derived', '由原始数据生成或独立复核的结果');

const docs = [
  'REPRODUCIBILITY_v1.md', 'rq_evidence_map_v1.md', 'metrics_summary.md',
  'reliability_experiment_readme.md', 'error_codes.md',
];
for (const file of docs) addLocal(file, 'documentation', 'evidence-boundary', '运行、指标口径或证据边界说明');

const appFiles = [
  'entry/src/main/ets/services/ExperimentCondition.ets',
  'entry/src/main/ets/services/ResearchEventCodec.ets',
  'entry/src/main/ets/common/ResearchModeStore.ets',
  'entry/src/main/ets/services/ai/AiReportOrchestrator.ets',
  'entry/src/main/ets/pages/Statistics.ets',
  'entry/src/test/ResearchMode.test.ets',
];
for (const file of appFiles) add(file, 'source', 'application-source', 'fa9472d研究条件与匿名记录应用侧指纹');

const logDir = path.join(HERE, 'verification_logs_v1');
if (fs.existsSync(logDir)) {
  for (const name of fs.readdirSync(logDir).sort()) {
    if (name.endsWith('.log')) addLocal(`verification_logs_v1/${name}`, 'verification-log', 'offline-verification', '本次统一入口真实运行日志');
  }
}

const unique = new Map();
for (const entry of entries) {
  if (unique.has(entry.path)) throw new Error(`清单路径重复：${entry.path}`);
  const absolute = path.join(ROOT, ...entry.path.split('/'));
  if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) throw new Error(`清单文件不存在：${entry.path}`);
  const bytes = fs.readFileSync(absolute);
  unique.set(entry.path, {
    ...entry,
    bytes: bytes.length,
    sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
  });
}

const git = spawnSync('git', ['-C', ROOT, 'rev-parse', 'HEAD'], { encoding: 'utf8' });
const manifest = {
  schemaVersion: 1,
  packageVersion: 'reproducibility-v1',
  generatedAt: new Date().toISOString(),
  pathBase: 'repository-root',
  applicationBaselineCommit: git.status === 0 ? git.stdout.trim() : null,
  hashAlgorithm: 'SHA-256',
  selfExclusion: 'manifest_v1.json 不对自身计算哈希；修改任何清单内文件后需重新运行 build_manifest_v1.mjs。',
  fileCount: unique.size,
  files: [...unique.values()].sort((a, b) => a.path.localeCompare(b.path, 'en')),
};
fs.writeFileSync(path.join(HERE, 'manifest_v1.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
console.log(`MANIFEST_OK ${manifest.fileCount} files；applicationBaselineCommit=${manifest.applicationBaselineCommit}`);
