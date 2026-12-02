#!/usr/bin/env node
// 复核研究模式设备快照：只解析匿名事件，不读取任何用户正文，不连接设备或网络。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const xml = fs.readFileSync(path.join(HERE, 'device_research_mode_snapshot.xml'), 'utf8');
const match = xml.match(/<string key="events">([\s\S]*?)<\/string>/);
const checks = [];
const check = (name, passed, detail = '') => checks.push({ name, passed: passed === true, detail });
const decodeXml = (text) => text
  .replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'")
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&amp;/g, '&');

let events = [];
let parseError = '';
try {
  if (!match) throw new Error('未找到 events 字段');
  events = JSON.parse(decodeXml(match[1]));
  if (!Array.isArray(events)) throw new Error('events 不是数组');
} catch (error) {
  parseError = String(error.message || error);
}
check('快照包含可解析的匿名事件数组', parseError === '', parseError);

const allowedKeys = [
  'eventId', 'timestamp', 'eventType', 'elapsedSeconds', 'targetSeconds',
  'pauseCount', 'source', 'result', 'experimentCondition',
].sort();
const allowedEventTypes = new Set([
  'focus_start', 'focus_pause', 'focus_complete', 'focus_reset',
  'ai_report_request', 'ai_report_done',
]);
const allowedConditions = new Set(['ai_normal', 'fault_fallback']);
const ids = new Set();
let shapeOk = events.length > 0;
for (const event of events) {
  const keys = Object.keys(event).sort();
  if (JSON.stringify(keys) !== JSON.stringify(allowedKeys)) shapeOk = false;
  if (!allowedEventTypes.has(event.eventType) || !allowedConditions.has(event.experimentCondition)) shapeOk = false;
  if (typeof event.eventId !== 'string' || ids.has(event.eventId)) shapeOk = false;
  ids.add(event.eventId);
  for (const key of ['timestamp', 'elapsedSeconds', 'targetSeconds', 'pauseCount']) {
    if (!Number.isFinite(event[key]) || event[key] < 0) shapeOk = false;
  }
}
check('事件只含固定匿名字段，id 唯一，类型与条件合法', shapeOk);
check('快照包含 5 条事件', events.length === 5, `实际 ${events.length}`);
check('前 3 条为 ai_normal 计时事件', events.slice(0, 3).every((event) => event.experimentCondition === 'ai_normal' && event.source === 'timer'));
const reportEvents = events.filter((event) => event.eventType.startsWith('ai_report_'));
check('后 2 条为 fault_fallback 的报告请求与完成事件', reportEvents.length === 2
  && reportEvents[0]?.eventType === 'ai_report_request'
  && reportEvents[1]?.eventType === 'ai_report_done'
  && reportEvents.every((event) => event.experimentCondition === 'fault_fallback'));
check('模拟故障完成事件透明标记 rule 来源', reportEvents[1]?.source === 'rule' && reportEvents[1]?.result === 'succeeded');

const conditionCounts = events.reduce((acc, event) => {
  acc[event.experimentCondition] = (acc[event.experimentCondition] || 0) + 1;
  return acc;
}, {});
const failed = checks.filter((item) => !item.passed);
const output = {
  schemaVersion: 1,
  declaration: '这是 Pura26 模拟器研究模式的匿名系统事件快照，不是参与者数据，不用于推断完成率、理解或信任。快照捕获的是模拟故障阶段；XML 中 enabled=true 不表示后续关闭研究模式的最终状态。',
  source: 'device_research_mode_snapshot.xml',
  eventCount: events.length,
  conditionCounts,
  checks,
  result: failed.length === 0 ? 'PASS' : 'FAIL',
};
fs.writeFileSync(
  path.join(HERE, 'device_research_mode_verification.json'),
  JSON.stringify(output, null, 2) + '\n',
  'utf8',
);
for (const item of checks) console.log(`${item.passed ? 'PASS' : 'FAIL'} ${item.name}${item.detail ? ' — ' + item.detail : ''}`);
console.log(`研究模式快照复核：${checks.length - failed.length}/${checks.length} 项通过`);
process.exitCode = failed.length === 0 ? 0 : 1;
