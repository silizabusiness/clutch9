"""Unit tests for CLUTCH9 Booth Operations CLI (tools/booth_ops.py)."""

from __future__ import annotations

import unittest
from typing import Any

from tools.booth_ops import (
    EXPECTED_SCHEMA,
    compute_booth_kpis,
    format_csv_entries,
    format_markdown_summary,
    validate_telemetry_payload,
)


def sample_payload() -> dict[str, Any]:
    """Build a representative CLUTCH9 booth telemetry export for testing."""
    return {
        "schema": EXPECTED_SCHEMA,
        "exportedAt": "2026-12-28T20:30:00.000Z",
        "totalPlays": 14,
        "fastestFlickMs": 159,
        "entries": [
            {
                "tag": "PAU",
                "rank": "S+",
                "score": 16420,
                "medianReactionMs": 205,
                "fastestReactionMs": 159,
                "flickPrecisionPct": 96,
                "triggerDisciplinePct": 100,
                "peakStreak": 24,
                "clutchChainsCleared": 4,
                "mode": "solo",
                "timestamp": "2026-12-28T20:20:00.000Z",
                "isSeed": False,
            },
            {
                "tag": "C9D",
                "rank": "S",
                "score": 12180,
                "medianReactionMs": 229,
                "fastestReactionMs": 176,
                "flickPrecisionPct": 90,
                "triggerDisciplinePct": 92,
                "peakStreak": 15,
                "clutchChainsCleared": 3,
                "mode": "duel",
                "timestamp": "2026-12-28T20:25:00.000Z",
                "isSeed": False,
            },
        ],
    }


class BoothOpsTests(unittest.TestCase):
    """Test suite verifying booth telemetry validation and KPI reporting."""

    def test_validates_good_and_bad_payloads(self) -> None:
        self.assertEqual(validate_telemetry_payload(sample_payload()), [])
        bad = {"schema": "wrong", "entries": [{"tag": "TOOLONG", "rank": "Z", "mode": "x", "score": -1}]}
        errors = validate_telemetry_payload(bad)
        self.assertEqual(len(errors), 5)

    def test_computes_kpis_and_formats_reports(self) -> None:
        payload = sample_payload()
        report = compute_booth_kpis(payload)
        self.assertEqual(report.total_plays, 14)
        self.assertEqual(report.top_score, 16420)
        self.assertEqual(report.top_tag, "PAU")
        self.assertEqual(report.fastest_flick_ms, 159)
        self.assertEqual(report.duel_share_pct, 50.0)

        md = format_markdown_summary(report)
        self.assertIn("16,420 (PAU)", md)
        csv_out = format_csv_entries(payload)
        self.assertIn("PAU,S+,16420", csv_out)


if __name__ == "__main__":
    unittest.main()
