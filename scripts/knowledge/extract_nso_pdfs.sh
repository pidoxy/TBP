#!/usr/bin/env bash
# Extract the FULL National Standing Orders (CHEW, CHO, JCHEW) from the original PDFs that were committed to git history
# (Engine 7e1053b, 2025-05-21) into plain text under data/knowledge/raw/ (git-ignored: permission is UNVERIFIED, docs/14 A1).
# Requires poppler's pdftotext. Re-runnable and deterministic.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; OUT="$ROOT/data/knowledge/raw"; REV="${NSO_REV:-7e1053b}"
mkdir -p "$OUT"; cd "$ROOT"
command -v pdftotext >/dev/null || { echo "pdftotext not found (brew install poppler)"; exit 1; }
file_for() {  # portable (bash 3.2 has no associative arrays)
  case "$1" in
    chew)  echo "CHEW-NATIONAL-STANDING-ORDERS-Section-1-7-Protrait-CHEW.pdf" ;;
    cho)   echo "CHO-NATIONAL-STANDING-ORDERS-Section-1-8-Protrait-UPDATED.pdf" ;;
    jchew) echo "JCHEW-Text-only-1-7-Sections.pdf" ;;
  esac
}
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
for k in chew cho jchew; do
  f="$(file_for "$k")"
  git show "$REV:$f" > "$tmp/$k.pdf"
  pdftotext "$tmp/$k.pdf" "$OUT/$k.txt"          # reading order (not -layout): better for multi-column tables
  echo "$k: $(pdfinfo "$tmp/$k.pdf" | awk '/Pages/{print $2}') pages -> $(wc -c < "$OUT/$k.txt") chars"
done
echo "Wrote $OUT (git-ignored)."
