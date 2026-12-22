"""Reject vacuous test runs and missing or failed production budget assertions."""

import re
import sys
from pathlib import Path

OBLIGATIONS = {
    'budget.failure == failure.or(expected)',
    'budget.output <= out_cap && budget.inflated <= in_cap',
    'budget.output as u128 == next_output',
    'budget.inflated as u128 == next_inflated',
    'budget.output == output && budget.inflated == inflated',
}


def verify(diff, kani):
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
    verify(*(Path(path).read_text() for path in sys.argv[1:]))
