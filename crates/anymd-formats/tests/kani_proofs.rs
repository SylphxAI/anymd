#![cfg(kani)]

#[path = "../src/limits/budget.rs"]
mod budget;
use budget::{Budget, Resource};

// One inductive step from every bounded state, including both prior failures.
// Widen the spec to match Lean's Nat addition even when usize would wrap.
#[kani::proof]
fn conversion_budget_transition() {
    let (out_cap, in_cap, output, inflated, bytes, out): (usize, usize, usize, usize, usize, bool) =
        kani::any();
    kani::assume(output <= out_cap && inflated <= in_cap);
    let failure = if kani::any() {
        None
    } else if kani::any() {
        Some(Resource::Output)
    } else {
        Some(Resource::Inflated)
    };
    let mut budget = Budget {
        output,
        inflated,
        failure,
    };
    budget.charge(bytes, out, out_cap, in_cap);

    let next_output = output as u128 + if out { bytes as u128 } else { 0 };
    let next_inflated = inflated as u128 + if out { 0 } else { bytes as u128 };
    let expected = if next_output > out_cap as u128 {
        Some(Resource::Output)
    } else if next_inflated > in_cap as u128 {
        Some(Resource::Inflated)
    } else {
        None
    };
    assert!(budget.failure == failure.or(expected));
    assert!(budget.output <= out_cap && budget.inflated <= in_cap);
    if budget.failure.is_none() {
        assert!(budget.output as u128 == next_output);
        assert!(budget.inflated as u128 == next_inflated);
    } else {
        assert!(budget.output == output && budget.inflated == inflated);
    }
}
