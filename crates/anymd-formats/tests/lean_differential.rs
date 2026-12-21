//! Compare each decision and both counters over independent conversion traces.
use anymd_formats::limits::{Trace, MAX_INFLATED_BYTES as B, MAX_OUTPUT_BYTES as A};
use anymd_formats::ConvertError;
use std::io::{BufRead, BufReader, Write};
use std::process::{Command, Stdio};

#[test]
fn conversion_limits() {
    let mut child =
        Command::new(std::env::var_os("LIMITS_ORACLE").expect("run formal/limits/verify.sh"))
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
    let mut input = child.stdin.take().unwrap();
    let mut lines = BufReader::new(child.stdout.take().unwrap()).lines();
    let mut seed = 0x692f_0162_b48a_930du64;
    let mut random = || {
        seed ^= seed << 13;
        seed ^= seed >> 7;
        seed ^= seed << 17;
        seed as usize
    };
    let mut count = 0;
    for trace in 0..=1025 {
        let mut rust = Trace::default();
        let mut state = [0usize; 3];
        for step in 0..12 {
            let (n, out) = if trace < 2 {
                let output = trace == 0;
                let cap = if output { A } else { B };
                (
                    [cap - 1, 1, 0, 1, usize::MAX, 0, 1, 2, 3, 4, 5, 6][step],
                    if step < 4 { output } else { !output },
                )
            } else {
                let out = random() & 1 == 0;
                let remaining = if out { A - state[0] } else { B - state[1] };
                let n = match random() % 16 {
                    0 => usize::MAX,
                    1 => remaining + 1,
                    2 => remaining,
                    3 => 0,
                    4 => random(),
                    _ => random() % (remaining + 1),
                };
                (n, out)
            };
            let [x, y, f] = state;
            writeln!(input, "[{A},{B},{x},{y},{f},{n},{}]", u8::from(out)).unwrap();
            state = serde_json::from_str(&lines.next().unwrap().unwrap()).unwrap();
            let decision = match state[2] {
                0 => Ok(()),
                1 => Err(ConvertError::Invalid(format!(
                    "conversion output exceeds {A} bytes"
                ))),
                2 => Err(ConvertError::Invalid(format!(
                    "conversion inflated input exceeds {B} bytes"
                ))),
                _ => panic!("unknown decision"),
            };
            assert_eq!(
                rust.step(n, out),
                (state[0], state[1], decision),
                "trace={trace} step={step} n={n} output={out}"
            );
            count += 1;
        }
    }
    drop(input);
    assert!(lines.next().is_none());
    assert!(child.wait().unwrap().success());
    assert_eq!(count, 12312);
    eprintln!("{count} transitions matched (12288 seeded + 24 boundary)");
}
