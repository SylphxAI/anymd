use anymd_pdf::{PlacedWord, words_to_markdown};

#[test]
fn authored_pages() {
    let mut count = 0;
    let mut failures = 0;
    for case in std::fs::read_to_string(std::env::var("LAYOUT_CASES").unwrap())
        .unwrap()
        .lines()
    {
        let fields: Vec<_> = case.split('\t').collect();
        let rows: usize = fields[0].parse().unwrap();
        let expected = fields[2].replace("\\n", "\n");
        for variant in 0..1000 {
            let mut words = Vec::new();
            for (i, label) in fields[1].split(',').enumerate() {
                let x0 = (variant % 10 + (i / rows) * (160 + variant / 10 % 10 * 5)) as f64;
                let top = (variant / 100 + (i % rows) * 12) as f64;
                words.push(PlacedWord {
                    x0,
                    x1: x0 + 116. + (variant / 10 % 10) as f64,
                    top,
                    bottom: top + 10.,
                    line: (100 - i) as u64,
                    text: label.into(),
                });
            }
            words.reverse();
            let actual = words_to_markdown(&words, 200., 1.);
            let different = actual != expected;
            if variant == 0 || (different && failures == 0) {
                println!(
                    "page={count} expected={expected:?} actual={actual:?} different={different}"
                );
            }
            failures += usize::from(different);
            count += 1;
        }
    }
    println!("pages={count} discrepancies={failures}");
    assert_eq!(count, 10000);
    assert_eq!(failures, 0);
}
