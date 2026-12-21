"""Exercise the daily export with fictional forecasts and a temporary snapshot."""
import datetime as dt
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

from scripts import export


class ExportHistoryTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.source = Path(tmp.name) / "rows.json"
        self.out = Path(tmp.name) / "published.json"
        self.row = {"url": "https://example.com/moon", "Title": "Will Moon City open?",
                    "Status": "Active", "Created": "2026-01-01",
                    "Prob Low": .1, "Prob High": .2}

    def publish(self, instant=None):
        self.source.write_text(json.dumps({"results": [self.row]}))
        with patch.object(sys, "argv", ["export.py", str(self.source), "--out", str(self.out)]), \
                patch("sys.stdout", io.StringIO()), patch("sys.stderr", io.StringIO()):
            if instant:
                export.main(now=dt.datetime.fromisoformat(instant))
            else:
                export.main()
        data = json.loads(self.out.read_text())
        return (data["predictions"] + data["resolved"])[0]["history"]

    def test_carry_forward_without_notes(self):
        opening = self.publish()
        self.row["Prob High"] = .3
        self.assertEqual(self.publish()[:-1], opening)

    def test_rome_midnight_and_dst(self):
        for instant, date in [("2026-03-28T22:59+00:00", "2026-03-28"),
                              ("2026-03-28T23:00+00:00", "2026-03-29"),
                              ("2026-03-29T22:00+00:00", "2026-03-30"),
                              ("2026-10-25T22:59+00:00", "2026-10-25")]:
            with self.subTest(instant=instant):
                self.out.unlink(missing_ok=True)
                self.row["Prob High"] = .2
                opening = self.publish()
                self.row["Prob High"] = .3
                self.assertEqual(self.publish(instant), opening + [
                    {"date": date, "from": [10, 20], "to": [10, 30], "reason": ""}])

    def test_note_replaces_backfill(self):
        self.publish()
        self.row["Prob High"] = .3
        self.publish("2026-02-02T10:00+00:00")
        self.row["Calibration Notes"] = "2026-02-01: Band .1–.2 → .1–.3. Blue sky."
        history = self.publish()
        self.assertEqual(len(history), 2)
        self.assertEqual(history[1]["date"], "2026-02-01")
        self.assertEqual(history[1]["reason"], "Blue sky.")

    def test_late_notes_replace_inferred_span(self):
        opening = self.publish("2026-01-01T10:00+00:00")
        self.row["Prob High"] = .4
        inferred = self.publish("2026-01-04T10:00+00:00")
        self.assertEqual(inferred, opening + [
            {"date": "2026-01-04", "from": [10, 20], "to": [10, 40], "reason": ""}])
        self.row["Calibration Notes"] = ("2026-01-02: Band .1–.2 → .1–.3. First rise. "
                                         "2026-01-03: Band .1–.3 → .1–.4. Second rise.")
        expected = opening + [
            {"date": "2026-01-02", "from": [10, 20], "to": [10, 30], "reason": "First rise."},
            {"date": "2026-01-03", "from": [10, 30], "to": [10, 40], "reason": "Second rise."}]
        for day in ("05", "06", "07"):
            with self.subTest(day=day):
                self.assertEqual(self.publish(f"2026-01-{day}T10:00+00:00"), expected)

    def test_same_day_notes_complete_inferred_span(self):
        opening = self.publish("2026-01-01T10:00+00:00")
        self.row["Prob High"] = .4
        self.publish("2026-01-04T10:00+00:00")
        self.row["Calibration Notes"] = ("2026-01-02: Band .1–.2 → .1–.3. "
                                         "2026-01-04: Band .1–.3 → .1–.4.")
        history = self.publish("2026-01-05T10:00+00:00")
        self.assertEqual(history, opening + [
            {"date": "2026-01-02", "from": [10, 20], "to": [10, 30], "reason": ""},
            {"date": "2026-01-04", "from": [10, 30], "to": [10, 40], "reason": ""}])

    def test_blank_note_preserves_published_reason(self):
        self.row["Prob High"] = .3
        self.row["Calibration Notes"] = "2026-01-02: Band .1–.2 → .1–.3. Clear sky."
        previous = self.publish()
        self.row["Calibration Notes"] = "2026-01-02: Band .1–.2 → .1–.3."
        self.assertEqual(self.publish(), previous)

    def test_inferred_repeat_after_documented_reversal(self):
        self.row["Calibration Notes"] = ("2026-01-02: Band .1–.2 → .1–.3. "
                                         "2026-01-03: Band .1–.3 → .1–.2.")
        documented = self.publish("2026-01-03T10:00+00:00")
        self.row["Prob High"] = .3
        expected = documented + [
            {"date": "2026-01-04", "from": [10, 20], "to": [10, 30], "reason": ""}]
        self.assertEqual(self.publish("2026-01-04T10:00+00:00"), expected)
        self.assertEqual(self.publish("2026-01-05T10:00+00:00"), expected)

    def test_unexplained_inference_before_notes_survives(self):
        self.publish("2026-01-01T10:00+00:00")
        self.row["Prob High"] = .3
        previous = self.publish("2026-01-02T10:00+00:00")
        self.row["Calibration Notes"] = "2026-01-03: Band .1–.3 → .1–.4. New evidence."
        self.row["Prob High"] = .4
        self.assertEqual(self.publish("2026-01-05T10:00+00:00"), previous + [
            {"date": "2026-01-03", "from": [10, 30], "to": [10, 40], "reason": "New evidence."}])

    def test_partial_note_on_repeated_transition(self):
        opening = self.publish("2026-01-01T10:00+00:00")
        for day, high in (("02", .3), ("03", .2), ("04", .3)):
            self.row["Prob High"] = high
            self.publish(f"2026-01-{day}T10:00+00:00")

        self.row["Calibration Notes"] = "2026-01-04: Band .1–.2 → .1–.3. Late note."
        expected = opening + [
            {"date": "2026-01-02", "from": [10, 20], "to": [10, 30], "reason": ""},
            {"date": "2026-01-03", "from": [10, 30], "to": [10, 20], "reason": ""},
            {"date": "2026-01-04", "from": [10, 20], "to": [10, 30], "reason": "Late note."}]
        self.assertEqual(self.publish("2026-01-05T10:00+00:00"), expected)
        self.assertEqual(self.publish("2026-01-06T10:00+00:00"), expected)

    def test_repeated_transition(self):
        a, b = [10, 20], [10, 30]
        previous = [{"date": "2026-01-01", "from": None, "to": a, "reason": "Forecast opened."},
                    {"date": "2026-01-02", "from": a, "to": b, "reason": ""},
                    {"date": "2026-01-03", "from": b, "to": a, "reason": ""},
                    {"date": "2026-01-04", "from": a, "to": b, "reason": ""}]
        notes = ("2026-01-02: Band .1–.2 → .1–.3. First rise. "
                 "2026-01-03: Band .1–.3 → .1–.2. Reversal. "
                 "2026-01-04: Band .1–.2 → .1–.3. Second rise.")
        for text in ("", notes):
            with self.subTest(with_notes=bool(text)):
                parsed = export.parse_history(text, "2026-01-01", *b)
                history = export.merge_history(previous, parsed, b, "2026-01-05")
                self.assertEqual(history, parsed if text else previous)

    def test_unchanged(self):
        self.assertEqual(self.publish(), self.publish())

    def test_second_run_and_same_day_chain(self):
        now = "2026-02-01T10:00+00:00"
        self.publish(now)
        self.row["Prob High"] = .3
        self.publish(now)
        self.row["Calibration Notes"] = "2026-02-01: Band .1–.3 → .1–.4."
        self.row["Prob High"] = .4
        history = self.publish(now)
        self.assertEqual([e["to"] for e in history], [[10, 20], [10, 30], [10, 40]])
        self.assertEqual([e["from"] for e in history], [None, [10, 20], [10, 30]])
        first = self.out.read_bytes()
        self.publish(now)
        self.assertEqual(self.out.read_bytes(), first)

    def test_sort_notes_before_reconciling(self):
        self.row["Calibration Notes"] = ("2026-01-09: Band .1–.3 → .1–.4. "
                                         "2026-01-03: Band .1–.2 → .1–.3.")
        self.row["Prob High"] = .4
        history = self.publish()
        self.assertEqual([e["date"] for e in history], ["2026-01-01", "2026-01-03", "2026-01-09"])
        self.assertEqual([e["to"] for e in history], [[10, 20], [10, 30], [10, 40]])

    def test_missing_bound(self):
        opening = self.publish()
        self.row["Prob High"] = None
        self.assertEqual(self.publish(), opening)
        self.out.unlink()
        self.assertEqual(self.publish(), [])

    def test_resolved(self):
        opening = self.publish()
        self.row["Status"] = "Resolved-Yes"
        self.assertEqual(self.publish(), opening)
        self.row["Prob High"] = .3
        history = self.publish()
        self.assertEqual(len(history), 2)
        self.assertEqual(self.publish(), history)

    def test_sensitive_previous_reason_refuses_write(self):
        self.publish()
        data = json.loads(self.out.read_text())
        data["predictions"][0]["history"][0]["reason"] = "sizing"
        self.out.write_text(json.dumps(data))
        before = self.out.read_bytes()
        with self.assertRaisesRegex(SystemExit, "refusing to write: sensitive string"):
            self.publish()
        self.assertEqual(self.out.read_bytes(), before)

    def test_invalid_snapshot(self):
        self.out.write_text("{")
        self.assertEqual(self.publish()[0]["to"], [10, 20])
