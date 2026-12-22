"""Reject vacuous test runs and missing or failed production budget assertions."""

import hashlib
import re
import sys
import tomllib
from pathlib import Path

LEAN = Path(__file__).resolve().parent
FORMATS = LEAN.parents[1] / 'crates/anymd-formats'

# Logs identify assertions, not the code that produced their inputs. Review these
# small sources together before updating pins: both Kani and Trace -> Limits must
# call the same production Budget::charge. Exact bytes also catch cfg overrides,
# shadow implementations, unreachable calls and comments posing as live code.
BINDINGS = {
    'src/lib.rs': '20a115a5c9928e9feb3ef88ae3d352518ab2a9c398eaf593172f3451d6d43236',
    'src/limits.rs': '68bcd3f393401f7fe46f61fb52c94755129e59e897dce4df99f56711ebbef82c',
    'src/limits/budget.rs': 'dc6cd0c68de597fa7111e79e6f71111ee8bce7798f2ff8515e8ff192cf4fe3e2',
    'tests/kani_proofs.rs': 'cebeeea35b01e82bacdb2e562217fb3951085749844cdbf8c25edfffebedf5dd',
    'tests/lean_differential.rs': '99c790f53368e08f41a8ba1df5fde5b8268e1f74bec9fe95428422f451d8be75',
}

# Review the theorem statements and executable oracle together. Theorem names
# and axiom reports alone cannot distinguish a real bound from True.
LEAN_BINDINGS = {
    'Spec.lean': 'd357e418146aefeca56441e177cfd870d50ecb73ee8dceed6bcfa1d4c1d6fd6d',
    'Main.lean': 'e237e061bce943d35b8f0ef9ceabe9ec787dea5e29516e6967697e4535f47a44',
}

# Keep the contract independent of source pins so a proof refresh cannot
# silently change a quantifier, hypothesis or conclusion.
LEAN_SIGNATURES = {
    'bounded': '''(s : Budget) (a b n : Nat) (o : Bool) (h : Bounded s a b) :
    Bounded (charge s a b n o) a b''',
    'sticky': '''(s : Budget) (a b n : Nat) (o : Bool) (h : s.failure ≠ 0) :
    charge s a b n o = s''',
    'atomic': '''(s : Budget) (a b n : Nat) (o : Bool)
    (h : (charge s a b n o).failure ≠ 0) :
    (charge s a b n o).output = s.output ∧ (charge s a b n o).inflated = s.inflated''',
    'admitted': '''(s : Budget) (a b n : Nat) (o : Bool) :
    (charge s a b n o).failure = 0 ↔
    s.failure = 0 ∧ (if o then s.output + n ≤ a else s.inflated + n ≤ b)''',
}

OBLIGATIONS = {
    'budget.failure == failure.or(expected)',
    'budget.output <= out_cap && budget.inflated <= in_cap',
    'budget.output as u128 == next_output',
    'budget.inflated as u128 == next_inflated',
    'budget.output == output && budget.inflated == inflated',
}


def verify_bindings(root, bindings, label):
    for name, digest in bindings.items():
        path = root / name
        if path.resolve() != path or hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise ValueError(f'Unreviewed {label} binding: {name}')


def verify_sources(root, lean=LEAN):
    verify_bindings(root, BINDINGS, 'Budget::charge')
    verify_bindings(lean, LEAN_BINDINGS, 'Lean')
    spec = (lean / 'Spec.lean').read_text()
    for name, signature in LEAN_SIGNATURES.items():
        declarations = re.findall(rf'^theorem {name} (.*?) := by\b', spec, re.M | re.S)
        if declarations != [signature]:
            raise ValueError(f'Unexpected Lean signature: {name}')
    manifest = tomllib.loads((root / 'Cargo.toml').read_text())
    tests = [t.get('path', 'tests/lean_differential.rs') for t in manifest['test']
             if t['name'] == 'lean_differential']
    if manifest['lib']['path'] != 'src/lib.rs' or tests != ['tests/lean_differential.rs']:
        raise ValueError('Unexpected Budget::charge Cargo targets')


def verify(diff, kani, *, root=FORMATS, lean=LEAN):
    verify_sources(root, lean)
    if not {'12312 transitions matched (12288 seeded + 24 boundary)',
            'test conversion_limits ... ok'} <= set(diff.splitlines()):
        raise ValueError('Missing production differential test or transition count')
    if not {'Checking harness conversion_budget_transition...', 'VERIFICATION:- SUCCESSFUL',
            'Complete - 1 successfully verified harnesses, 0 failures, 1 total.'} <= set(kani.splitlines()):
        raise ValueError('Missing or unsuccessful Kani harness')
    statuses = re.findall(r'^\s*- Status: (\S+)', kani, re.M)
    if not statuses or set(statuses) != {'SUCCESS'} or f'** 0 of {len(statuses)} failed' not in kani:
        raise ValueError('Incomplete or failed Kani checks')
    proved = set(re.findall(
        r'^Check \d+: conversion_budget_transition\.assertion\.\d+\n\s*- Status: SUCCESS\n'
        r'\s*- Description: "assertion failed: (.+)"$', kani, re.M))
    if missing := OBLIGATIONS - proved:
        raise ValueError(f'Missing Kani obligations: {sorted(missing)}')


if __name__ == '__main__':
    if sys.argv[1:] == ["--check-sources"]:
        verify_sources(FORMATS)
        sys.exit(0)
    verify(*(Path(path).read_text() for path in sys.argv[1:]))
