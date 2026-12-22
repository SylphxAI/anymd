import hashlib
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from evidence import BINDINGS, FORMATS, LEAN, LEAN_BINDINGS, OBLIGATIONS, verify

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

    def test_disconnected_proofs_rejected_even_with_success_logs(self):
        mutations = [
            ('tests/kani_proofs.rs', '../src/limits/budget.rs', 'model.rs'),
            ('tests/kani_proofs.rs', 'budget.charge(', '// budget.charge('),
            ('tests/lean_differential.rs', 'rust.step(n, out)',
             '(state[0], state[1], decision.clone())'),
            ('src/limits.rs', 'self.0.charge(n, output)', 'self.0.check()'),
            ('src/limits.rs', 'self.budget\n            .charge', 'model.charge'),
            ('src/limits/budget.rs', 'impl Budget', '#[cfg(not(kani))]\nimpl Budget'),
            ('src/lib.rs', 'pub mod limits;', '#[path = "model.rs"]\npub mod limits;'),
            ('Cargo.toml', 'name = "lean_differential"',
             'name = "lean_differential"\npath = "tests/model.rs"'),
        ]
        with TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            for name in [*BINDINGS, 'Cargo.toml']:
                (root / name).parent.mkdir(parents=True, exist_ok=True)
                (root / name).write_bytes((FORMATS / name).read_bytes())
            verify(DIFF, KANI, root=root)
            for name, old, new in mutations:
                with self.subTest(name=name, old=old):
                    path = root / name
                    original = path.read_text()
                    self.assertIn(old, original)
                    path.write_text(original.replace(old, new, 1))
                    with self.assertRaisesRegex(ValueError, 'Budget::charge'):
                        verify(DIFF, KANI, root=root)
                    path.write_text(original)

    def test_repinning_cannot_replace_any_proposition_with_true(self):
        spec = (LEAN / 'Spec.lean').read_text()
        with TemporaryDirectory() as tmp:
            lean = Path(tmp).resolve()
            (lean / 'Main.lean').write_bytes((LEAN / 'Main.lean').read_bytes())
            for name in ('bounded', 'sticky', 'atomic', 'admitted'):
                with self.subTest(theorem=name):
                    # Keep every binder, theorem name and axiom query intact.
                    start = spec.index(' :\n', spec.index(f'theorem {name} '))
                    end = spec.index('\n\n', start) if name != 'admitted' else spec.index('\n#print')
                    weakened = spec[:start] + ' : True := by trivial' + spec[end:]
                    path = lean / 'Spec.lean'
                    path.write_text(weakened)
                    digest = hashlib.sha256(path.read_bytes()).hexdigest()
                    with patch.dict(LEAN_BINDINGS, {'Spec.lean': digest}):
                        with self.assertRaisesRegex(ValueError, f'Unexpected Lean signature: {name}'):
                            verify(DIFF, KANI, lean=lean)

    def test_weakened_theorem_or_disconnected_oracle_rejected(self):
        with TemporaryDirectory() as tmp:
            lean = Path(tmp).resolve()
            spec = (LEAN / 'Spec.lean').read_text()
            main = (LEAN / 'Main.lean').read_text()
            (lean / 'Spec.lean').write_text(spec)
            (lean / 'Main.lean').write_text(main)
            verify(DIFF, KANI, lean=lean)

            start = spec.index('theorem bounded')
            end = spec.index('theorem sticky')
            (lean / 'Spec.lean').write_text(
                spec[:start] + 'theorem bounded : True := by trivial\n\n' + spec[end:])
            with self.assertRaisesRegex(ValueError, 'Unreviewed Lean binding: Spec.lean'):
                verify(DIFF, KANI, lean=lean)

            (lean / 'Spec.lean').write_text(spec)
            (lean / 'Main.lean').write_text(main.replace('a b n (o == 1)', 'a b 0 (o == 1)'))
            with self.assertRaisesRegex(ValueError, 'Unreviewed Lean binding: Main.lean'):
                verify(DIFF, KANI, lean=lean)
