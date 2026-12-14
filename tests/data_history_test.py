"""Check the published active forecasts without contacting the source."""
import json
from pathlib import Path
import unittest


ROOT = Path(__file__).resolve().parents[1]


class DataHistoryTest(unittest.TestCase):
    def test_active_history(self):
        data = json.loads((ROOT / "data/predictions.json").read_text())
        for row in data["predictions"]:
            history = row["history"]
            with self.subTest(id=row["id"]):
                self.assertTrue(history)
                dates = [entry["date"] for entry in history]
                self.assertEqual(dates, sorted(dates))
                self.assertIsNone(history[0]["from"])
                for before, after in zip(history, history[1:]):
                    self.assertEqual(before["to"], after["from"])
                self.assertEqual(history[-1]["to"], [row["probLow"], row["probHigh"]])
