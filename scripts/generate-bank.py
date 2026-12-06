#!/usr/bin/env python3
"""Generate src/shared/bank.ts from ../content/bank.md (single source of truth).

Usage (from app/):  python3 scripts/generate-bank.py

Rules enforced here, not silently fixed:
- exactly 160 cards, 80 REAL / 80 FAKE, 20 days x 8
- all 160 names unique
- split per day is 3, 4 or 5 real
- difficulty order per day is 2 warm-up / 4 core / 2 boss
- every description 8-14 words (fails loudly otherwise — polish bank.md, do not pad here)
- every card carries a non-empty Fact (fails loudly on an empty fact).
  REAL facts starting with "PENDING-GROUNDING:" are placeholders awaiting
  live grounding: they are counted and warned about, never failed, and the
  server's factText() fallback keeps them away from players. A FAKE fact
  still marked PENDING-GROUNDING fails — fake facts are final-draft copy.
  Neither descriptions nor facts may contain a "|" character (table syntax).

The generated file carries each card's verification status so the server
can refuse to serve UNVERIFIED cards as verified content; see bank.ts.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BANK_MD = ROOT.parent / "content" / "bank.md"
OUT = ROOT / "src" / "shared" / "bank.ts"

DAY_RE = re.compile(r"^## Day (\d+)")
# Columns: # | Name | Real/Fake | Difficulty | Description | Fact | Verification
# Groups:  1=number, 2=name, 3=REAL/FAKE, 4=difficulty, 5=description,
#          6=fact, 7=verification. Description and fact are non-greedy and
# must not contain "|" — the first "|" after each field is its delimiter,
# so the groups settle on the real field boundaries.
ROW_RE = re.compile(
    r"^\|\s*(\d+)\s*\|\s*(r/[A-Za-z0-9_]+)\s*\|\s*(REAL|FAKE)\s*\|\s*(warm-up|core|boss)\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*(LIVE-VERIFIED-2026-12-06|VERIFIED-SEARCH|SEARCH-NO-HIT|UNVERIFIED)\s*\|$"
)


def word_count(text: str) -> int:
    return len(text.split())


def main() -> int:
    days: dict[int, list[dict]] = {}
    current_day: int | None = None
    for line in BANK_MD.read_text(encoding="utf-8").splitlines():
        day = DAY_RE.match(line)
        if day:
            current_day = int(day.group(1))
            days[current_day] = []
            continue
        row = ROW_RE.match(line)
        if row and current_day is not None:
            _, name, real_fake, difficulty, description, fact, verification = (
                row.groups()
            )
            days[current_day].append(
                {
                    "name": name,
                    "isReal": real_fake == "REAL",
                    "difficulty": difficulty,
                    "description": description.strip(),
                    "fact": fact.strip(),
                    "verification": verification,
                }
            )

    errors: list[str] = []
    if sorted(days) != list(range(1, 21)):
        errors.append(f"expected days 1-20, got {sorted(days)}")
    names: set[str] = set()
    total_real = 0
    for day_no in range(1, 21):
        cards = days.get(day_no, [])
        if len(cards) != 8:
            errors.append(f"day {day_no}: expected 8 cards, got {len(cards)}")
            continue
        real_count = sum(1 for c in cards if c["isReal"])
        total_real += real_count
        if real_count not in (3, 4, 5):
            errors.append(f"day {day_no}: split {real_count} real, must be 3/4/5")
        # Storage order per day: 2 warm-up, 4 core, 2 boss. Play order is
        # different: dailyCards() keeps the warm-ups first and shuffles
        # the remaining six with a per-date seed, so boss position varies
        # by day and is never leaked by slot.
        want_order = ["warm-up", "warm-up", "core", "core", "core", "core", "boss", "boss"]
        got_order = [c["difficulty"] for c in cards]
        if got_order != want_order:
            errors.append(f"day {day_no}: difficulty order {got_order}, want {want_order}")
        for c in cards:
            if c["name"] in names:
                errors.append(f"duplicate name {c['name']}")
            names.add(c["name"])
            wc = word_count(c["description"])
            if not 8 <= wc <= 14:
                errors.append(
                    f"day {day_no} {c['name']}: description is {wc} words, must be 8-14: "
                    f"\"{c['description']}\""
                )
            if not c["fact"]:
                errors.append(f"day {day_no} {c['name']}: fact is empty, every card needs a fact")
            elif not c["isReal"] and c["fact"].startswith("PENDING-GROUNDING:"):
                errors.append(
                    f"day {day_no} {c['name']}: FAKE fact is still PENDING-GROUNDING, "
                    "fake facts are final-draft copy and never need grounding"
                )
    if total_real != 80:
        errors.append(f"total REAL is {total_real}, must be 80")
    if len(names) != 160:
        errors.append(f"total unique names is {len(names)}, must be 160")

    if errors:
        print(f"bank.md FAILED validation ({len(errors)} errors):", file=sys.stderr)
        for e in errors:
            print(f"  - {e}", file=sys.stderr)
        return 1

    all_days = [days[d] for d in range(1, 21)]
    live_verified = sum(
        1 for d in all_days for c in d if c["verification"] == "LIVE-VERIFIED-2026-12-06"
    )
    verified = sum(1 for d in all_days for c in d if c["verification"] == "VERIFIED-SEARCH")
    no_hit = sum(1 for d in all_days for c in d if c["verification"] == "SEARCH-NO-HIT")
    unverified = sum(1 for d in all_days for c in d if c["verification"] == "UNVERIFIED")
    pending_facts = sum(
        1 for d in all_days for c in d if c["fact"].startswith("PENDING-GROUNDING:")
    )
    body = json.dumps(all_days, indent=2)
    OUT.write_text(
        "// GENERATED from ../content/bank.md — do not edit by hand.\n"
        "// Regenerate with: python3 scripts/generate-bank.py\n"
        "// Verification status is data, not a claim: LIVE-VERIFIED-2026-12-06\n"
        "// means the name was checked live on Reddit on Dec 6, 2026 (REAL exists\n"
        "// and is publicly viewable; FAKE exact name does not exist). Older\n"
        "// tokens: VERIFIED-SEARCH means a web search named it as a subreddit;\n"
        "// SEARCH-NO-HIT means an exact-name search returned nothing (NOT proof\n"
        "// it does not exist); UNVERIFIED means not individually checked. A Dec 8\n"
        "// live re-check remains scheduled before the Dec 9 deadline.\n"
        "// Facts: every card carries a fact. FAKE facts are final-draft call-outs\n"
        "// of the invented premise. REAL facts are grounded in the live-verified\n"
        "// topic lines; any fact still starting with \"PENDING-GROUNDING:\" is a\n"
        "// placeholder — factText() serves a generic fallback line for it, so\n"
        "// placeholders never reach players.\n"
        f"// Counts at generation: 160 cards, 80 REAL / 80 FAKE, "
        f"{live_verified} LIVE-VERIFIED-2026-12-06, {verified} VERIFIED-SEARCH, "
        f"{no_hit} SEARCH-NO-HIT, {unverified} UNVERIFIED, "
        f"{pending_facts} PENDING-GROUNDING facts.\n"
        "import type { BankCard } from './game.ts';\n\n"
        f"export const BANK: BankCard[][] = {body};\n",
        encoding="utf-8",
    )
    if pending_facts:
        print(
            f"WARNING: {pending_facts} REAL facts are PENDING-GROUNDING and will "
            "serve the generic fallback line until live grounding lands."
        )
    print(
        f"OK: 160 cards, 80 REAL / 80 FAKE, {live_verified} LIVE-VERIFIED-2026-12-06, "
        f"{verified} VERIFIED-SEARCH, {no_hit} SEARCH-NO-HIT, {unverified} UNVERIFIED, "
        f"{pending_facts} PENDING-GROUNDING facts -> {OUT.relative_to(ROOT)}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
