#!/usr/bin/env bash
# Run from a committed revision. Mutate only a disposable copy of that tree.
set -euo pipefail
cd "$(dirname "$0")/../.."
rev=$(git rev-parse HEAD)
echo "Wave2C layout revision=$rev"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
git archive "$rev" | tar -x -C "$work"
cd "$work"
lean --version | grep -F 'version 4.37.1,'
lean -DwarningAsError=true -c oracle.c formal/layout/Main.lean | tee proofs.log
if grep -q sorryAx proofs.log; then exit 1; fi
leanc -o oracle oracle.c
./oracle > cases.tsv
export LAYOUT_CASES="$work/cases.tsv"
mkdir -p crates/anymd-pdf/tests
cp formal/layout/layout.rs crates/anymd-pdf/tests/layout.rs
run() {
  cargo test --locked -p anymd-pdf --test layout -- --nocapture
}
run | tee baseline.log
grep -Fx 'pages=10000 discrepancies=0' baseline.log

mutate() {
  echo "Mutation: $1"
  python3 - "$2" "$3" <<'PY'
from pathlib import Path
import sys
path = Path('crates/anymd-pdf/src/reading.rs')
source = Path('original.rs').read_text()
old, new = sys.argv[1:]
if source.count(old) != 1:
    raise SystemExit('Mutation site changed')
path.write_text(source.replace(old, new))
PY
  if run > mutant.log 2>&1; then
    echo "Survived: $1" >&2
    exit 1
  fi
  # A build error, panic before completion or empty test selection is not a kill.
  grep -m1 'different=true$' mutant.log || { cat mutant.log; exit 1; }
  grep -Ex 'pages=10000 discrepancies=[1-9][0-9]*' mutant.log
  grep -Fx 'test authored_pages ... FAILED' mutant.log
}
cp crates/anymd-pdf/src/reading.rs original.rs
mutate 'reverse columns' 'for (left, right) in zones' 'for (right, left) in zones'
mutate 'reject minimum three-line columns' 'lines.len() < 3' 'lines.len() <= 3'
