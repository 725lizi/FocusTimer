// 负责模型：豆包代码模型
// 默认关闭的研究模式开关与本地匿名事件仓库；不读取笔记、科目名或报告正文。

import { preferences } from '@kit.ArkData';
import { hilog } from '@kit.PerformanceAnalysisKit';
import {
  ResearchEvent,
  ResearchEventCodec,
  ResearchEventResult,
  ResearchEventSource,
  ResearchEventType
} from '../services/ResearchEventCodec';
import { ExperimentCondition, ExperimentConditionPolicy } from '../services/ExperimentCondition';

const DOMAIN: number = 0x0001;
const TAG: string = 'ResearchModeStore';
const PREFS_NAME: string = 'research_mode';
const KEY_ENABLED: string = 'enabled';
const KEY_EVENTS: string = 'events';
const KEY_EXPERIMENT_CONDITION: string = 'experimentCondition';
const MAX_EVENTS: number = 5000;

export class ResearchModeStore {
  private static instance: ResearchModeStore | null = null;
  private context: Context | null = null;
  private enabled: boolean = false;
  private experimentCondition: ExperimentCondition = 'ai_normal';
  private events: ResearchEvent[] = [];
  private sequence: number = 0;

  private constructor() {
  }

  public static getInstance(): ResearchModeStore {
    if (ResearchModeStore.instance === null) {
      ResearchModeStore.instance = new ResearchModeStore();
    }
    return ResearchModeStore.instance;
  }

  public init(context: Context): void {
    this.context = context;
  }

  public async load(): Promise<void> {
    const prefs = await this.getPrefs();
    if (prefs === null) {
      return;
    }
    try {
      this.enabled = (await prefs.get(KEY_ENABLED, false)) as boolean;
      const storedCondition = (await prefs.get(KEY_EXPERIMENT_CONDITION, 'ai_normal')) as string;
      this.experimentCondition = ExperimentConditionPolicy.normalize(storedCondition);
      const raw = (await prefs.get(KEY_EVENTS, '[]')) as string;
      this.events = ResearchEventCodec.parseEvents(raw);
      this.sequence = this.events.length;
    } catch (err) {
      this.enabled = false;
      this.experimentCondition = 'ai_normal';
      this.events = [];
      hilog.warn(DOMAIN, TAG, '研究模式读取失败，保持关闭: %{public}s', JSON.stringify(err));
    }
  }

  public isEnabledSync(): boolean {
    return this.enabled;
  }

  public getExperimentConditionSync(): ExperimentCondition {
    return this.experimentCondition;
  }

  public getEffectiveExperimentConditionSync(): ExperimentCondition {
    return ExperimentConditionPolicy.resolve(this.enabled, this.experimentCondition);
  }

  public async setExperimentCondition(condition: string): Promise<void> {
    this.experimentCondition = ExperimentConditionPolicy.normalize(condition);
    const prefs = await this.getPrefs();
    if (prefs === null) {
      this.experimentCondition = 'ai_normal';
      return;
    }
    try {
      await prefs.put(KEY_EXPERIMENT_CONDITION, this.experimentCondition);
      await prefs.flush();
    } catch (err) {
      this.experimentCondition = 'ai_normal';
      hilog.error(DOMAIN, TAG, '实验条件保存失败: %{public}s', JSON.stringify(err));
    }
  }

  public getEventCountSync(): number {
    return this.events.length;
  }

  public async setEnabled(enabled: boolean): Promise<void> {
    this.enabled = enabled;
    const prefs = await this.getPrefs();
    if (prefs === null) {
      this.enabled = false;
      return;
    }
    try {
      await prefs.put(KEY_ENABLED, enabled);
      await prefs.flush();
    } catch (err) {
      this.enabled = false;
      hilog.error(DOMAIN, TAG, '研究模式开关保存失败: %{public}s', JSON.stringify(err));
    }
  }

  /** 开关关闭时在写文件之前直接返回，确保正常用户不产生研究事件。 */
  public async record(
    eventType: ResearchEventType,
    result: ResearchEventResult,
    source: ResearchEventSource = 'none',
    elapsedSeconds: number = 0,
    targetSeconds: number = 0,
    pauseCount: number = 0
  ): Promise<void> {
    if (!this.enabled) {
      return;
    }
    const prefs = await this.getPrefs();
    if (prefs === null || !this.enabled) {
      return;
    }
    try {
      this.sequence += 1;
      const now: number = Date.now();
      const event = ResearchEventCodec.create(
        now.toString() + '-' + this.sequence.toString(),
        now,
        eventType,
        result,
        source,
        elapsedSeconds,
        targetSeconds,
        pauseCount,
        this.experimentCondition
      );
      this.events.push(event);
      if (this.events.length > MAX_EVENTS) {
        this.events = this.events.slice(this.events.length - MAX_EVENTS);
      }
      await prefs.put(KEY_EVENTS, JSON.stringify(this.events));
      await prefs.flush();
    } catch (err) {
      hilog.warn(DOMAIN, TAG, '研究事件保存失败: %{public}s', JSON.stringify(err));
    }
  }

  public getEvents(): ResearchEvent[] {
    return this.events.slice();
  }

  public exportJson(): string {
    return ResearchEventCodec.toJson(this.events);
  }

  public exportCsv(): string {
    return ResearchEventCodec.toCsv(this.events);
  }

  private async getPrefs(): Promise<preferences.Preferences | null> {
    if (this.context === null) {
      return null;
    }
    try {
      return await preferences.getPreferences(this.context, PREFS_NAME);
    } catch (err) {
      hilog.error(DOMAIN, TAG, '打开研究模式存储失败: %{public}s', JSON.stringify(err));
      return null;
    }
  }
}
