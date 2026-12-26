#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
if [[ -n $(find formal -type l -print -quit) ]]; then
  echo 'Symlink under formal/' >&2
  exit 1
fi
cd formal/limits
python3 -B evidence.py --check-sources
# Exact bytes also reject duplicate keys, alternate package roots and dependencies.
sha256sum -c <<'HASHES'
cf08348ccea4c84af386555b8c67903f959d0668d2c1dc0b5cdfa91a1dc246cd  lake-manifest.json
a7bac110e2595e86b105ff0d1488ff648edd46b38b76e6f0790ac3ceb4f7b5a1  lakefile.toml
8fb7c58358b1b6d48fcc33c9b1346e0b3e1e0fca517e1e3c0f8d36860b75c205  lean-toolchain
HASHES
python3 - <<'PY'
import pathlib, re
root = pathlib.Path('.')
if (root/'lakefile.lean').exists() or {p.name for p in root.glob('*.lean')} != {'Main.lean','Spec.lean'}:
    raise SystemExit('Unexpected Lean source')
s = (root/'Spec.lean').read_text()
# Deliberately small grammar: no strings, escaped identifiers or comments.
if any(x in s for x in ['"','«','--','/-','`','@']) or re.search(
    r'\b(axiom|sorry|admit|native_decide|unsafe|partial|opaque|IO|dbg_trace|meta|extern|elab|macro|syntax|set_option|lemma|example)\b', s):
    raise SystemExit('Unexpected proof syntax')
if re.findall(r'\bimport\s+(\S+)', s) != ['Std']:
    raise SystemExit('Unexpected import')
names = ['bounded','sticky','atomic','admitted']
if re.findall(r'\btheorem\s+(\S+)',s) != names or re.findall(r'#print axioms (\S+)',s) != names:
    raise SystemExit('Unexpected theorem set')
PY
lean --version | grep -F 'version 4.37.1,'
log=$(mktemp)
trap 'rm -f "$log"' EXIT
lean -DwarningAsError=true Spec.lean | tee "$log"
python3 - "$log" <<'PY'
import re, sys
lines = open(sys.argv[1]).read().splitlines()
names = ['bounded','sticky','atomic','admitted']
if len(lines) != len(names):
    raise SystemExit('Incomplete or extra proof output')
for name, line in zip(names, lines):
    if line == f"'{name}' does not depend on any axioms":
        continue
    match = re.fullmatch(rf"'{name}' depends on axioms: \[(.+)\]", line)
    if not match or set(match[1].split(', ')) - {'propext','Quot.sound','Classical.choice'}:
        raise SystemExit('Unexpected axiom output: ' + line)
PY
lake build limits-oracle
export LIMITS_ORACLE="$PWD/.lake/build/bin/limits-oracle"
test -x "$LIMITS_ORACLE"
cd ../..
cargo test --locked -p anymd-formats --no-default-features --features lean-oracle --test lean_differential -- --nocapture
