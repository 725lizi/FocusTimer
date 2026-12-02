// 负责模型：豆包代码模型
// 可复现实验条件的唯一判断入口；只支持固定枚举，不加入“降级但不透明”条件。

export type ExperimentCondition = 'ai_normal' | 'fault_fallback';

export class ExperimentConditionPolicy {
  /** 损坏或旧版本数据一律回到正常 AI 决策路径。 */
  public static normalize(value: string): ExperimentCondition {
    return value === 'fault_fallback' ? 'fault_fallback' : 'ai_normal';
  }

  /** 研究模式关闭时强制恢复正常行为，避免实验条件影响普通用户。 */
  public static resolve(researchEnabled: boolean, storedCondition: string): ExperimentCondition {
    if (!researchEnabled) {
      return 'ai_normal';
    }
    return ExperimentConditionPolicy.normalize(storedCondition);
  }

  public static isFaultFallback(condition: ExperimentCondition): boolean {
    return condition === 'fault_fallback';
  }

  public static faultHint(): string {
    return '研究条件：模拟 AI 故障，未发起模型请求，已透明使用本地规则生成';
  }
}
