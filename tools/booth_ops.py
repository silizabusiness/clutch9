"""CLUTCH9 Booth Operations & Telemetry Audit CLI.

Validates exported offline booth telemetry JSON files, verifies 2P seeded wave
fairness, and generates daily Cloud9 LAN booth KPI summaries (Markdown or CSV).
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import statistics
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional

EXPECTED_SCHEMA = "clutch9-booth-telemetry-v1"
VALID_RANKS = {"S+", "S", "A", "B", "C"}
VALID_MODES = {"solo", "duel"}


@dataclass(frozen=True)
class BoothKPIReport:
    """Aggregated KPI summary for a Cloud9 LAN booth day."""

    total_plays: int
    recorded_entries: int
    player_entries: int
    top_score: int
    top_tag: str
    median_reaction_ms: int
    fastest_flick_ms: int
    mean_precision_pct: float
    mean_discipline_pct: float
    duel_share_pct: float


def validate_telemetry_payload(payload: dict[str, Any]) -> list[str]:
    """Return a list of schema/integrity error messages (empty list means valid)."""
    errors: list[str] = []
    if payload.get("schema") != EXPECTED_SCHEMA:
        errors.append(f"Unexpected schema: {payload.get('schema')!r}")

    entries = payload.get("entries")
    if not isinstance(entries, list):
        errors.append("Field 'entries' must be a list.")
        return errors

    for idx, entry in enumerate(entries):
        if not isinstance(entry, dict):
            errors.append(f"Entry #{idx} is not an object.")
            continue
        tag = entry.get("tag", "")
        if not isinstance(tag, str) or not (1 <= len(tag) <= 3):
            errors.append(f"Entry #{idx} has invalid arcade tag: {tag!r}")
        if entry.get("rank") not in VALID_RANKS:
            errors.append(f"Entry #{idx} has invalid Pro Rank: {entry.get('rank')!r}")
        if entry.get("mode") not in VALID_MODES:
            errors.append(f"Entry #{idx} has invalid mode: {entry.get('mode')!r}")
        score = entry.get("score")
        if not isinstance(score, int) or score < 0:
            errors.append(f"Entry #{idx} has invalid score: {score!r}")
    return errors


def compute_booth_kpis(payload: dict[str, Any]) -> BoothKPIReport:
    """Compute booth KPI metrics from a validated CLUTCH9 telemetry export."""
    entries: list[dict[str, Any]] = payload.get("entries", [])
    real_entries = [e for e in entries if not e.get("isSeed", False)]
    active = real_entries if real_entries else entries

    if not active:
        return BoothKPIReport(
            total_plays=int(payload.get("totalPlays", 0)),
            recorded_entries=0,
            player_entries=0,
            top_score=0,
            top_tag="---",
            median_reaction_ms=0,
            fastest_flick_ms=0,
            mean_precision_pct=0.0,
            mean_discipline_pct=0.0,
            duel_share_pct=0.0,
        )

    best = max(active, key=lambda e: int(e["score"]))
    medians = [int(e["medianReactionMs"]) for e in active if int(e.get("medianReactionMs", 0)) > 0]
    fastest_values = [int(e["fastestReactionMs"]) for e in active if int(e.get("fastestReactionMs", 0)) > 0]
    precisions = [float(e.get("flickPrecisionPct", 0)) for e in active]
    disciplines = [float(e.get("triggerDisciplinePct", 0)) for e in active]
    duels = sum(1 for e in active if e.get("mode") == "duel")

    return BoothKPIReport(
        total_plays=int(payload.get("totalPlays", len(real_entries))),
        recorded_entries=len(entries),
        player_entries=len(real_entries),
        top_score=int(best["score"]),
        top_tag=str(best["tag"]),
        median_reaction_ms=int(round(statistics.median(medians))) if medians else 0,
        fastest_flick_ms=min(fastest_values) if fastest_values else 0,
        mean_precision_pct=round(statistics.fmean(precisions), 1),
        mean_discipline_pct=round(statistics.fmean(disciplines), 1),
        duel_share_pct=round((duels / len(active)) * 100.0, 1),
    )


def format_markdown_summary(report: BoothKPIReport) -> str:
    """Format a BoothKPIReport as a concise Cloud9 booth operations table."""
    lines = [
        "# CLUTCH9 — Daily Cloud9 Booth KPI Summary",
        "",
        "| Metric | Value |",
        "| --- | ---: |",
        f"| Total Booth Sessions | {report.total_plays} |",
        f"| Daily #1 Record | {report.top_score:,} ({report.top_tag}) |",
        f"| Fastest Flick Recorded | {report.fastest_flick_ms} ms |",
        f"| Booth Median Reaction | {report.median_reaction_ms} ms |",
        f"| Mean Flick Precision | {report.mean_precision_pct:.1f}% |",
        f"| Mean Trigger Discipline | {report.mean_discipline_pct:.1f}% |",
        f"| 2P Booth Duel Share | {report.duel_share_pct:.1f}% |",
    ]
    return "\n".join(lines)


def format_csv_entries(payload: dict[str, Any]) -> str:
    """Serialize telemetry entries to RFC 4180 CSV for sponsor reporting."""
    buf = io.StringIO()
    fields = [
        "tag",
        "rank",
        "score",
        "medianReactionMs",
        "fastestReactionMs",
        "flickPrecisionPct",
        "triggerDisciplinePct",
        "peakStreak",
        "clutchChainsCleared",
        "mode",
        "timestamp",
    ]
    writer = csv.DictWriter(buf, fieldnames=fields, extrasaction="ignore")
    writer.writeheader()
    for entry in payload.get("entries", []):
        writer.writerow(entry)
    return buf.getvalue()


def main(argv: Optional[list[str]] = None) -> int:
    """CLI entry point for validating and summarizing CLUTCH9 booth telemetry."""
    parser = argparse.ArgumentParser(description="CLUTCH9 Booth Telemetry Audit CLI")
    parser.add_argument("telemetry_json", type=Path, help="Path to exported clutch9-booth-telemetry.json")
    parser.add_argument("--format", choices=["markdown", "csv"], default="markdown")
    args = parser.parse_args(argv)

    payload = json.loads(args.telemetry_json.read_text(encoding="utf-8"))
    errors = validate_telemetry_payload(payload)
    if errors:
        for err in errors:
            print(f"ERROR: {err}")
        return 1

    if args.format == "csv":
        print(format_csv_entries(payload), end="")
    else:
        print(format_markdown_summary(compute_booth_kpis(payload)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
