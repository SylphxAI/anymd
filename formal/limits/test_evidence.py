import unittest

from evidence import OBLIGATIONS, verify

DIFF = '''12312 transitions matched (12288 seeded + 24 boundary)
test conversion_limits ... ok'''
KANI = 'Checking harness conversion_budget_transition...\n' + ''.join(
    f'Check {i}: conversion_budget_transition.assertion.{i}\n'
    f' - Status: SUCCESS\n - Description: "assertion failed: {claim}"\n'
    for i, claim in enumerate(sorted(OBLIGATIONS), 1)
) + ''' ** 0 of 5 failed
VERIFICATION:- SUCCESSFUL
Complete - 1 successfully verified harnesses, 0 failures, 1 total.'''


class EvidenceTest(unittest.TestCase):
    def test_complete(self):
        verify(DIFF, KANI)

    def test_failed_or_missing(self):
        for evidence in ['', KANI.replace('SUCCESS', 'FAILURE', 1),
                         KANI.replace('0 of 5', '0 of 6'),
                         *(KANI.replace(claim, 'other') for claim in OBLIGATIONS)]:
            with self.assertRaises(ValueError):
                verify(DIFF, evidence)
        for diff in ['', DIFF.replace('12312', '9999'), DIFF.replace('ok', 'ignored')]:
            with self.assertRaises(ValueError):
                verify(diff, KANI)
