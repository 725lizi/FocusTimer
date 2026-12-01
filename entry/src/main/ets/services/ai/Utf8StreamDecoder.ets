// services/ai/Utf8StreamDecoder.ets
// 纯 ArkTS 的 UTF-8 流式解码器：保留跨网络分片的不完整字符，设备与本地单测共用同一实现。

export class Utf8StreamDecoder {
  private pending: number[] = [];

  /** 解码一个网络分片；末尾不足一个完整字符的合法字节会留到下一分片。 */
  decode(input: Uint8Array): string {
    const combined: Uint8Array = new Uint8Array(this.pending.length + input.length);
    for (let i = 0; i < this.pending.length; i++) {
      combined[i] = this.pending[i];
    }
    for (let i = 0; i < input.length; i++) {
      combined[this.pending.length + i] = input[i];
    }

    this.pending = [];
    let output: string = '';
    let index: number = 0;
    while (index < combined.length) {
      const first: number = combined[index];
      if (first <= 0x7F) {
        output += String.fromCharCode(first);
        index++;
        continue;
      }

      const expected: number = Utf8StreamDecoder.sequenceLength(first);
      if (expected === 0) {
        output += '\uFFFD';
        index++;
        continue;
      }
      if (index + expected > combined.length) {
        if (Utf8StreamDecoder.isValidIncompleteSequence(combined, index)) {
          for (let i = index; i < combined.length; i++) {
            this.pending.push(combined[i]);
          }
        } else {
          output += '\uFFFD';
        }
        break;
      }
      if (!Utf8StreamDecoder.hasValidContinuation(combined, index, expected)) {
        output += '\uFFFD';
        index++;
        continue;
      }

      output += Utf8StreamDecoder.decodeCodePoint(combined, index, expected);
      index += expected;
    }
    return output;
  }

  /** 流结束时冲刷残留字节，并重置，避免污染下一次请求。 */
  finish(): string {
    if (this.pending.length === 0) {
      return '';
    }
    this.pending = [];
    // 合法但不完整的末尾序列无法恢复原文，按 UTF-8 替换字符语义显式标记。
    return '\uFFFD';
  }

  /** 主动取消或开始新请求时丢弃上一次请求的不完整字节。 */
  reset(): void {
    this.pending = [];
  }

  private static sequenceLength(first: number): number {
    if (first >= 0xC2 && first <= 0xDF) {
      return 2;
    }
    if (first >= 0xE0 && first <= 0xEF) {
      return 3;
    }
    if (first >= 0xF0 && first <= 0xF4) {
      return 4;
    }
    return 0;
  }

  private static isContinuation(value: number): boolean {
    return value >= 0x80 && value <= 0xBF;
  }

  private static isValidIncompleteSequence(input: Uint8Array, start: number): boolean {
    for (let i = start + 1; i < input.length; i++) {
      if (!Utf8StreamDecoder.isContinuation(input[i])) {
        return false;
      }
    }
    if (input.length > start + 1) {
      return Utf8StreamDecoder.isValidSecondByte(input[start], input[start + 1]);
    }
    return true;
  }

  private static hasValidContinuation(input: Uint8Array, start: number, expected: number): boolean {
    for (let i = start + 1; i < start + expected; i++) {
      if (!Utf8StreamDecoder.isContinuation(input[i])) {
        return false;
      }
    }
    return Utf8StreamDecoder.isValidSecondByte(input[start], input[start + 1]);
  }

  private static isValidSecondByte(first: number, second: number): boolean {
    // 排除过长编码、UTF-16 代理区与超出 Unicode 上限的序列。
    if ((first === 0xE0 && second < 0xA0) || (first === 0xED && second > 0x9F) ||
      (first === 0xF0 && second < 0x90) || (first === 0xF4 && second > 0x8F)) {
      return false;
    }
    return true;
  }

  private static decodeCodePoint(input: Uint8Array, start: number, expected: number): string {
    let codePoint: number = 0;
    if (expected === 2) {
      codePoint = ((input[start] & 0x1F) << 6) | (input[start + 1] & 0x3F);
    } else if (expected === 3) {
      codePoint = ((input[start] & 0x0F) << 12) | ((input[start + 1] & 0x3F) << 6) |
        (input[start + 2] & 0x3F);
    } else {
      codePoint = ((input[start] & 0x07) << 18) | ((input[start + 1] & 0x3F) << 12) |
        ((input[start + 2] & 0x3F) << 6) | (input[start + 3] & 0x3F);
    }
    if (codePoint <= 0xFFFF) {
      return String.fromCharCode(codePoint);
    }
    const offset: number = codePoint - 0x10000;
    const high: number = 0xD800 + (offset >> 10);
    const low: number = 0xDC00 + (offset & 0x3FF);
    return String.fromCharCode(high) + String.fromCharCode(low);
  }
}
