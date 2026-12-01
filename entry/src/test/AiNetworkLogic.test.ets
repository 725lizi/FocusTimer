import { describe, it, expect } from '@ohos/hypium';
import { HttpErrorMapper } from '../main/ets/services/ai/HttpErrorMapper';
import { LlmErrorKind } from '../main/ets/services/ai/ReportStrategy';
import { Utf8StreamDecoder } from '../main/ets/services/ai/Utf8StreamDecoder';
import { SseChunkParser } from '../main/ets/services/ai/SseChunkParser';

function asciiBytes(text: string): Uint8Array {
  const bytes: Uint8Array = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    bytes[i] = text.charCodeAt(i);
  }
  return bytes;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let total: number = 0;
  for (let i = 0; i < parts.length; i++) {
    total += parts[i].length;
  }
  const result: Uint8Array = new Uint8Array(total);
  let offset: number = 0;
  for (let i = 0; i < parts.length; i++) {
    for (let j = 0; j < parts[i].length; j++) {
      result[offset] = parts[i][j];
      offset++;
    }
  }
  return result;
}

export default function aiNetworkLogicTest() {
  describe('AiNetworkLogic', () => {

    // ===== HttpErrorMapper.classifyStatus：HTTP 状态码 → 统一错误类别 =====

    it('httpMapper_401_shouldBeUnauthorized', 0, () => {
      expect(HttpErrorMapper.classifyStatus(401)).assertEqual('unauthorized' as LlmErrorKind);
    });

    it('httpMapper_403_shouldBeUnauthorized', 0, () => {
      expect(HttpErrorMapper.classifyStatus(403)).assertEqual('unauthorized' as LlmErrorKind);
    });

    it('httpMapper_429_shouldBeRateLimited', 0, () => {
      expect(HttpErrorMapper.classifyStatus(429)).assertEqual('rate_limited' as LlmErrorKind);
    });

    it('httpMapper_400_404_422_shouldBeBadRequest', 0, () => {
      expect(HttpErrorMapper.classifyStatus(400)).assertEqual('bad_request' as LlmErrorKind);
      expect(HttpErrorMapper.classifyStatus(404)).assertEqual('bad_request' as LlmErrorKind);
      expect(HttpErrorMapper.classifyStatus(422)).assertEqual('bad_request' as LlmErrorKind);
    });

    it('httpMapper_5xx_shouldBeServer', 0, () => {
      expect(HttpErrorMapper.classifyStatus(500)).assertEqual('server' as LlmErrorKind);
      expect(HttpErrorMapper.classifyStatus(502)).assertEqual('server' as LlmErrorKind);
      expect(HttpErrorMapper.classifyStatus(503)).assertEqual('server' as LlmErrorKind);
    });

    it('httpMapper_408_shouldBeTimeout', 0, () => {
      expect(HttpErrorMapper.classifyStatus(408)).assertEqual('timeout' as LlmErrorKind);
    });

    it('httpMapper_unknown_shouldBeNetwork', 0, () => {
      expect(HttpErrorMapper.classifyStatus(0)).assertEqual('network' as LlmErrorKind);
      expect(HttpErrorMapper.classifyStatus(-1)).assertEqual('network' as LlmErrorKind);
    });

    // ===== HttpErrorMapper.classifyFrameworkError：框架错误码 → 类别 =====

    it('httpMapper_cancelCode_shouldBeCancelled', 0, () => {
      expect(HttpErrorMapper.classifyFrameworkError(2300089)).assertEqual('cancelled' as LlmErrorKind);
    });

    it('httpMapper_timeoutCodes_shouldBeTimeout', 0, () => {
      expect(HttpErrorMapper.classifyFrameworkError(2300004)).assertEqual('timeout' as LlmErrorKind);
      expect(HttpErrorMapper.classifyFrameworkError(2300047)).assertEqual('timeout' as LlmErrorKind);
      expect(HttpErrorMapper.classifyFrameworkError(2300999)).assertEqual('timeout' as LlmErrorKind);
    });

    it('httpMapper_unknownFrameworkCode_shouldBeNetwork', 0, () => {
      expect(HttpErrorMapper.classifyFrameworkError(12345)).assertEqual('network' as LlmErrorKind);
    });

    // ===== userMessage：每个类别都要有非空中文提示 =====

    it('httpMapper_everyKindHasUserMessage', 0, () => {
      const kinds: LlmErrorKind[] =
        ['network', 'timeout', 'unauthorized', 'rate_limited', 'server', 'bad_request', 'empty', 'cancelled'];
      for (let i = 0; i < kinds.length; i++) {
        const msg: string = HttpErrorMapper.userMessage(kinds[i]);
        expect(msg.length > 0).assertTrue();
      }
      // 取消不应误导成“切换规则版”
      expect(HttpErrorMapper.userMessage('cancelled')).assertEqual('已取消生成');
    });

    // ===== Utf8StreamDecoder：中文跨分片、SSE 跨分片、结束冲刷与状态重置 =====

    it('utf8Decoder_splitChinese_shouldNotEmitBrokenCharacters', 0, () => {
      const bytes: Uint8Array = new Uint8Array([0xE4, 0xBD, 0xA0, 0xE5, 0xA5, 0xBD]);
      const decoder = new Utf8StreamDecoder();
      expect(decoder.decode(bytes.slice(0, 1))).assertEqual('');
      expect(decoder.decode(bytes.slice(1, 4))).assertEqual('你');
      expect(decoder.decode(bytes.slice(4, 5))).assertEqual('');
      expect(decoder.decode(bytes.slice(5))).assertEqual('好');
      expect(decoder.finish()).assertEqual('');
    });

    it('utf8Decoder_oneByteSseChunks_shouldPreserveChineseAndJson', 0, () => {
      const bytes: Uint8Array = concatBytes([
        asciiBytes('data: {"choices":[{"delta":{"content":"'),
        new Uint8Array([0xE4, 0xBD, 0xA0, 0xE5, 0xA5, 0xBD, 0xEF, 0xBC, 0x8C,
          0xE4, 0xB8, 0x93, 0xE6, 0xB3, 0xA8]),
        asciiBytes('"}}]}\n\n')
      ]);
      const decoder = new Utf8StreamDecoder();
      const parser = new SseChunkParser();
      let actual: string = '';
      for (let i = 0; i < bytes.length; i++) {
        const text: string = decoder.decode(bytes.slice(i, i + 1));
        const deltas: string[] = parser.feed(text);
        actual += deltas.join('');
      }
      const tailDeltas: string[] = parser.feed(decoder.finish());
      actual += tailDeltas.join('');
      expect(actual).assertEqual('你好，专注');
    });

    it('utf8Decoder_splitFourByteEmoji_shouldRestoreSurrogatePair', 0, () => {
      const bytes: Uint8Array = new Uint8Array([0xF0, 0x9F, 0x98, 0x80]);
      const decoder = new Utf8StreamDecoder();
      expect(decoder.decode(bytes.slice(0, 2))).assertEqual('');
      expect(decoder.decode(bytes.slice(2, 3))).assertEqual('');
      expect(decoder.decode(bytes.slice(3))).assertEqual('😀');
      expect(decoder.finish()).assertEqual('');
    });

    it('utf8Decoder_finish_shouldFlushAndResetPendingBytes', 0, () => {
      const decoder = new Utf8StreamDecoder();
      expect(decoder.decode(new Uint8Array([0xE4]))).assertEqual('');
      expect(decoder.finish().length > 0).assertTrue();
      const nextBytes: Uint8Array = new Uint8Array([0xE5, 0xA5, 0xBD]);
      expect(decoder.decode(nextBytes)).assertEqual('好');
      expect(decoder.finish()).assertEqual('');
    });

    it('utf8Decoder_reset_shouldNotContaminateNextRequest', 0, () => {
      const decoder = new Utf8StreamDecoder();
      expect(decoder.decode(new Uint8Array([0xE4, 0xBD]))).assertEqual('');
      decoder.reset();
      const nextBytes: Uint8Array = new Uint8Array([0xE6, 0x96, 0xB0]);
      expect(decoder.decode(nextBytes)).assertEqual('新');
      expect(decoder.finish()).assertEqual('');
    });
  });
}
