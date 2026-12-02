// 负责模型：豆包代码模型
import { describe, it, expect } from '@ohos/hypium';
import {
  ResearchEvent,
  ResearchEventCodec
} from '../main/ets/services/ResearchEventCodec';
import { ExperimentConditionPolicy } from '../main/ets/services/ExperimentCondition';

function makeEvent(id: string = 'e1'): ResearchEvent {
  return ResearchEventCodec.create(
    id, 1700000000000, 'focus_complete', 'completed', 'timer', 1500, 1500, 1);
}

export default function researchModeTest() {
  describe('ResearchMode', () => {
    it('codec_create_shouldClampInvalidNumbers', 0, () => {
      const event = ResearchEventCodec.create(
        'e0', -1, 'focus_pause', 'paused', 'timer', -20, NaN, 2.9);
      expect(event.timestamp).assertEqual(0);
      expect(event.elapsedSeconds).assertEqual(0);
      expect(event.targetSeconds).assertEqual(0);
      expect(event.pauseCount).assertEqual(2);
    });

    it('codec_json_shouldContainOnlyFixedResearchFields', 0, () => {
      const json = ResearchEventCodec.toJson([makeEvent()]);
      expect(json).assertContain('"schemaVersion": 2');
      expect(json).assertContain('"eventCount": 1');
      expect(json).assertContain('"eventType": "focus_complete"');
      expect(json.includes('note')).assertFalse();
      expect(json.includes('content')).assertFalse();
      expect(json.includes('tags')).assertFalse();
    });

    it('codec_parse_shouldRoundTripValidEvents', 0, () => {
      const original: ResearchEvent[] = [makeEvent('a'), makeEvent('b')];
      const parsed = ResearchEventCodec.parseEvents(JSON.stringify(original));
      expect(parsed.length).assertEqual(2);
      expect(parsed[0].eventId).assertEqual('a');
      expect(parsed[1].pauseCount).assertEqual(1);
    });

    it('codec_parse_badJsonOrMissingFields_shouldBeSafe', 0, () => {
      expect(ResearchEventCodec.parseEvents('not-json').length).assertEqual(0);
      expect(ResearchEventCodec.parseEvents('{}').length).assertEqual(0);
      expect(ResearchEventCodec.parseEvents('[{"eventId":"bad"}]').length).assertEqual(0);
    });

    it('codec_parse_shouldStripUnexpectedFields', 0, () => {
      const raw = '[{"eventId":"safe","timestamp":1,"eventType":"focus_start",' +
        '"elapsedSeconds":0,"targetSeconds":10,"pauseCount":0,"source":"timer",' +
        '"result":"started","note":"must-not-export","content":"must-not-export"}]';
      const parsed = ResearchEventCodec.parseEvents(raw);
      const json = ResearchEventCodec.toJson(parsed);
      expect(parsed.length).assertEqual(1);
      expect(json.includes('must-not-export')).assertFalse();
      expect(json.includes('note')).assertFalse();
      expect(json.includes('content')).assertFalse();
    });

    it('codec_csv_shouldHaveStableHeaderAndValues', 0, () => {
      const csv = ResearchEventCodec.toCsv([makeEvent()]);
      const lines = csv.split('\n');
      expect(lines[0]).assertEqual(
        'event_id,timestamp,event_type,elapsed_seconds,target_seconds,pause_count,source,result,experiment_condition');
      expect(lines[1]).assertEqual(
        '"e1",1700000000000,focus_complete,1500,1500,1,timer,completed,ai_normal');
    });

    it('codec_csv_shouldEscapeQuotesInEventId', 0, () => {
      const csv = ResearchEventCodec.toCsv([makeEvent('a,"b"')]);
      expect(csv.split('\n')[1].startsWith('"a,""b""",')).assertTrue();
    });

    it('codec_emptyExport_shouldRemainValid', 0, () => {
      const json = ResearchEventCodec.toJson([]);
      const csv = ResearchEventCodec.toCsv([]);
      expect(json).assertContain('"eventCount": 0');
      expect(csv.split('\n').length).assertEqual(1);
    });

    it('codec_legacyEvent_shouldDefaultToNormalCondition', 0, () => {
      const raw = '[{"eventId":"legacy","timestamp":1,"eventType":"focus_reset",' +
        '"elapsedSeconds":10,"targetSeconds":20,"pauseCount":0,"source":"timer",' +
        '"result":"reset"}]';
      const parsed = ResearchEventCodec.parseEvents(raw);
      expect(parsed.length).assertEqual(1);
      expect(parsed[0].experimentCondition).assertEqual('ai_normal');
    });

    it('experiment_condition_shouldGateNormalWhenResearchDisabled', 0, () => {
      expect(ExperimentConditionPolicy.resolve(false, 'fault_fallback')).assertEqual('ai_normal');
      expect(ExperimentConditionPolicy.resolve(true, 'fault_fallback')).assertEqual('fault_fallback');
      expect(ExperimentConditionPolicy.resolve(true, 'ai_normal')).assertEqual('ai_normal');
      expect(ExperimentConditionPolicy.resolve(true, 'unknown_condition')).assertEqual('ai_normal');
    });

    it('fault_condition_shouldUseOnlyTransparentRuleLanguage', 0, () => {
      expect(ExperimentConditionPolicy.isFaultFallback('fault_fallback')).assertTrue();
      expect(ExperimentConditionPolicy.isFaultFallback('ai_normal')).assertFalse();
      expect(ExperimentConditionPolicy.faultHint()).assertContain('模拟 AI 故障');
      expect(ExperimentConditionPolicy.faultHint()).assertContain('未发起模型请求');
      expect(ExperimentConditionPolicy.faultHint()).assertContain('本地规则');
    });

    it('fault_condition_shouldRoundTripJsonAndCsv', 0, () => {
      const event = ResearchEventCodec.create(
        'condition1', 1700000001000, 'ai_report_done', 'succeeded', 'rule',
        1500, 1500, 0, 'fault_fallback');
      const parsed = ResearchEventCodec.parseEvents(JSON.stringify([event]));
      expect(parsed[0].experimentCondition).assertEqual('fault_fallback');
      const json = ResearchEventCodec.toJson([event]);
      expect(json).assertContain('"schemaVersion": 2');
      expect(json).assertContain('"experimentCondition": "fault_fallback"');
      const csv = ResearchEventCodec.toCsv([event]);
      expect(csv).assertContain('fault_fallback');
    });
  });
}
