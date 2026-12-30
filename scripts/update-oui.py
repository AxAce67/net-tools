"""Refresh the browser-only IEEE MA-L vendor index from an IEEE CSV."""
import csv
import json
import re
import sys
from pathlib import Path

with open(sys.argv[1], encoding="utf-8-sig", newline="") as source:
    vendors = {
        row["Assignment"]: row["Organization Name"]
        for row in csv.DictReader(source)
        if row["Registry"] == "MA-L" and re.fullmatch("[A-F0-9]{6}", row["Assignment"])
    }
if len(vendors) < 30000:
    raise ValueError("Incomplete MA-L data")
output = Path(__file__).resolve().parents[1] / "public" / "oui.json"
output.write_text(json.dumps(vendors, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
