// 负责模型：豆包代码模型
// 研究事件的数据契约与脱敏导出。这里只允许固定枚举和数值，不接收任何自由文本。

import { ExperimentCondition, ExperimentConditionPolicy } from './ExperimentCondition';

export type ResearchEventType =
  'focus_start' | 'focus_pause' | 'focus_complete' | 'focus_reset' |
  'ai_report_request' | 'ai_report_done';

export type ResearchEventSource = 'timer' | 'llm' | 'rule' | 'none';
export type ResearchEventResult =
  'started' | 'paused' | 'completed' | 'reset' | 'requested' | 'succeeded' | 'failed';

export interface ResearchEvent {
  eventId: string;
  timestamp: number;
  eventType: ResearchEventType;
  elapsedSeconds: number;
  targetSeconds: number;
  pauseCount: number;
  source: ResearchEventSource;
  result: ResearchEventResult;
  experimentCondition: ExperimentCondition;
}

export interface ResearchExportPackage {
  schemaVersion: number;
  eventCount: number;
  events: ResearchEvent[];
}

/** 研究数据的唯一序列化入口，避免页面自行拼字段时误带出正文或身份信息。 */
export class ResearchEventCodec {
  public static create(
    eventId: string,
    timestamp: number,
    eventType: ResearchEventType,
    result: ResearchEventResult,
    source: ResearchEventSource,
    elapsedSeconds: number,
    targetSeconds: number,
    pauseCount: number,
    experimentCondition: string = 'ai_normal'
  ): ResearchEvent {
    return {
      eventId: eventId,
      timestamp: ResearchEventCodec.nonNegativeInt(timestamp),
      eventType: eventType,
      elapsedSeconds: ResearchEventCodec.nonNegativeInt(elapsedSeconds),
      targetSeconds: ResearchEventCodec.nonNegativeInt(targetSeconds),
      pauseCount: ResearchEventCodec.nonNegativeInt(pauseCount),
      source: source,
      result: result,
      experimentCondition: ExperimentConditionPolicy.normalize(experimentCondition)
    };
  }

  public static parseEvents(raw: string): ResearchEvent[] {
    try {
      const parsed = JSON.parse(raw) as ResearchEvent[];
      if (!Array.isArray(parsed)) {
        return [];
      }
      const validEvents = parsed.filter((event: ResearchEvent) => ResearchEventCodec.isValid(event));
      // 不信任本地原始对象：只按固定字段重建，额外混入的 note/content 等键不会进入导出。
      return validEvents.map((event: ResearchEvent) => ResearchEventCodec.create(
        event.eventId,
        event.timestamp,
        event.eventType,
        event.result,
        event.source,
        event.elapsedSeconds,
        event.targetSeconds,
        event.pauseCount,
        event.experimentCondition
      ));
    } catch (err) {
      return [];
    }
  }

  public static toJson(events: ResearchEvent[]): string {
    const data: ResearchExportPackage = {
      schemaVersion: 2,
      eventCount: events.length,
      events: events
    };
    return JSON.stringify(data, null, 2);
  }

  public static toCsv(events: ResearchEvent[]): string {
    const rows: string[] = [
      'event_id,timestamp,event_type,elapsed_seconds,target_seconds,pause_count,source,result,experiment_condition'
    ];
    events.forEach((event: ResearchEvent) => {
      rows.push([
        ResearchEventCodec.csvText(event.eventId),
        event.timestamp.toString(),
        event.eventType,
        event.elapsedSeconds.toString(),
        event.targetSeconds.toString(),
        event.pauseCount.toString(),
        event.source,
        event.result,
        event.experimentCondition
      ].join(','));
    });
    return rows.join('\n');
  }

  private static isValid(event: ResearchEvent): boolean {
    if (event === null || event === undefined) {
      return false;
    }
    return typeof event.eventId === 'string' &&
      typeof event.timestamp === 'number' &&
      ResearchEventCodec.isEventType(event.eventType) &&
      ResearchEventCodec.isSource(event.source) &&
      ResearchEventCodec.isResult(event.result) &&
      typeof event.elapsedSeconds === 'number' &&
      typeof event.targetSeconds === 'number' &&
      typeof event.pauseCount === 'number';
  }

  private static isEventType(value: string): boolean {
    return value === 'focus_start' || value === 'focus_pause' ||
      value === 'focus_complete' || value === 'focus_reset' ||
      value === 'ai_report_request' || value === 'ai_report_done';
  }

  private static isSource(value: string): boolean {
    return value === 'timer' || value === 'llm' || value === 'rule' || value === 'none';
  }

  private static isResult(value: string): boolean {
    return value === 'started' || value === 'paused' || value === 'completed' ||
      value === 'reset' || value === 'requested' || value === 'succeeded' || value === 'failed';
  }

  private static nonNegativeInt(value: number): number {
    if (isNaN(value) || !isFinite(value) || value < 0) {
      return 0;
    }
    return Math.floor(value);
  }

  private static csvText(value: string): string {
    return '"' + value.replace(/"/g, '""') + '"';
  }
}
