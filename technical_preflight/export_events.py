from __future__ import annotations

import csv
import hashlib
import html
import json
from collections import Counter
from pathlib import Path
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent
RAW = ROOT / "research_mode_2026-12-08.xml"
JSON_OUT = ROOT / "technical_events_2026-12-08.json"
CSV_OUT = ROOT / "technical_events_2026-12-08.csv"
VERIFY_OUT = ROOT / "backup_verification.json"

FIELDS = [
    "eventId", "timestamp", "eventType", "elapsedSeconds", "targetSeconds",
    "pauseCount", "source", "result", "experimentCondition",
]
CSV_FIELDS = [
    "event_id", "timestamp", "event_type", "elapsed_seconds", "target_seconds",
    "pause_count", "source", "result", "experiment_condition",
]
ALLOWED_TYPES = {
    "focus_start", "focus_pause", "focus_complete", "focus_reset",
    "ai_report_request", "ai_report_done",
}
ALLOWED_SOURCES = {"timer", "llm", "rule", "none"}
ALLOWED_RESULTS = {"started", "paused", "completed", "reset", "requested", "succeeded", "failed"}
ALLOWED_CONDITIONS = {"ai_normal", "fault_fallback"}


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest().upper()


def main() -> None:
    root = ET.parse(RAW).getroot()
    values = {node.attrib["key"]: node for node in root}
    events = json.loads(html.unescape(values["events"].text or "[]"))
    enabled = values["enabled"].attrib["value"] == "true"
    current_condition = values["experimentCondition"].text

    assert len(events) == 15, f"预期 15 条，实际 {len(events)} 条"
    assert current_condition == "ai_normal"
    assert len({event["eventId"] for event in events}) == len(events)

    for event in events:
        assert list(event.keys()) == FIELDS, f"字段不符合白名单：{list(event.keys())}"
        assert event["eventType"] in ALLOWED_TYPES
        assert event["source"] in ALLOWED_SOURCES
        assert event["result"] in ALLOWED_RESULTS
        assert event["experimentCondition"] in ALLOWED_CONDITIONS
        for field in ("timestamp", "elapsedSeconds", "targetSeconds", "pauseCount"):
            assert isinstance(event[field], int) and event[field] >= 0

    package = {"schemaVersion": 2, "eventCount": len(events), "events": events}
    JSON_OUT.write_text(json.dumps(package, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    with CSV_OUT.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(CSV_FIELDS)
        for event in events:
            writer.writerow([event[field] for field in FIELDS])

    reread = json.loads(JSON_OUT.read_text(encoding="utf-8"))
    assert reread == package
    with CSV_OUT.open("r", encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    assert len(rows) == len(events)
    for row, event in zip(rows, events):
        for csv_field, json_field in zip(CSV_FIELDS, FIELDS):
            assert row[csv_field] == str(event[json_field])

    report = {
        "dataClassification": "technical_preflight_only_not_participant_data",
        "sourceDevice": "Pura26 emulator / HarmonyOS 7.0.0 / API 26",
        "researchModeEnabledAtCapture": enabled,
        "experimentConditionAtCapture": current_condition,
        "eventCount": len(events),
        "schemaVersion": 2,
        "eventIdsUnique": True,
        "fixedFieldWhitelistPassed": True,
        "jsonRereadPassed": True,
        "csvRereadPassed": True,
        "conditionCounts": dict(Counter(event["experimentCondition"] for event in events)),
        "sourceCounts": dict(Counter(event["source"] for event in events)),
        "eventTypeCounts": dict(Counter(event["eventType"] for event in events)),
        "files": {
            path.name: {"bytes": path.stat().st_size, "sha256": sha256(path)}
            for path in (RAW, JSON_OUT, CSV_OUT)
        },
    }
    VERIFY_OUT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
