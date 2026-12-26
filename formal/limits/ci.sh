#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
python3 -B formal/limits/evidence.py --check-sources
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
(
  cd "$work"
  curl --retry 3 -fsSL https://github.com/leanprover/lean4/releases/download/v4.37.1/lean-4.37.1-linux.tar.zst -o lean.tar.zst
  echo 'dd354d8f12414de3ca9c53290c70c38f4272bd6d6c9b659da24fd3438873bea1  lean.tar.zst' | sha256sum -c -
  tar --zstd -xf lean.tar.zst
)
export PATH="$work/lean-4.37.1-linux/bin:$PATH"
formal/limits/verify.sh 2>&1 | tee "$work/differential.log"
formal/layout/verify.sh
cargo install --locked --version 0.68.0 kani-verifier
cargo kani setup
kani crates/anymd-formats/tests/kani_proofs.rs --harness conversion_budget_transition 2>&1 | tee "$work/kani.log"
python3 formal/limits/evidence.py "$work/differential.log" "$work/kani.log"
