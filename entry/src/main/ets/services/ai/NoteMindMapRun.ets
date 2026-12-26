/** 每次生成独享，取消后不可恢复。 */
export class NoteMindMapRun {
  private cancelled: boolean = false;
  private settled: boolean = false;

  cancel(): void {
    this.cancelled = true;
  }

  isActive(): boolean {
    return !this.cancelled;
  }

  canStream(): boolean {
    return !this.cancelled && !this.settled;
  }

  trySettle(): boolean {
    if (!this.canStream()) {
      return false;
    }
    this.settled = true;
    return true;
  }
}
