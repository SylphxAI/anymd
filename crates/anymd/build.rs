use serde_json::Value;
use std::{env, fs, path::Path};

// Only display order and symbols live here. The publish script stages the
// catalogue inside the crate for standalone crates.io builds.
const DISPLAY: [(&str, &str); 16] = [
    ("USD", "US$"),
    ("HKD", "HK$"),
    ("TWD", "NT$"),
    ("GBP", "£"),
    ("EUR", "€"),
    ("JPY", "¥"),
    ("KRW", "₩"),
    ("MYR", "RM"),
    ("SGD", "S$"),
    ("CAD", "CA$"),
    ("AUD", "A$"),
    ("NZD", "NZ$"),
    ("THB", "฿"),
    ("PHP", "₱"),
    ("IDR", "Rp"),
    ("VND", "₫"),
];

fn main() {
    let source = Path::new("../../config/money-catalogue.json");
    let path = if source.is_file() {
        source
    } else {
        Path::new("money-catalogue.json")
    };
    println!("cargo:rerun-if-changed={}", path.display());
    let catalogue: Value = serde_json::from_slice(&fs::read(path).unwrap()).unwrap();
    let pro = |items: &Value| {
        items
            .as_array()
            .unwrap()
            .iter()
            .find(|item| item["key"] == "anymd_pro")
            .expect("missing anymd_pro")
            .clone()
    };
    let product = pro(&catalogue["spec"]["products"]);
    let price = pro(&product["prices"]);
    let amounts = price["unit_amounts"].as_object().unwrap();
    assert_eq!(amounts.len(), DISPLAY.len(), "update CLI currency symbols");
    let default = price["default_currency"].as_str().unwrap();
    assert!(amounts.contains_key(default));
    let prices = DISPLAY.map(|(code, symbol)| {
        let minor: u64 = amounts[code]
            .as_str()
            .unwrap()
            .parse()
            .expect("invalid minor units");
        assert!(minor > 0);
        let scale = match code {
            "JPY" | "KRW" | "VND" => 1,
            _ => 100,
        };
        let mut whole = (minor / scale).to_string();
        for i in (1..whole.len()).rev().skip(2).step_by(3) {
            whole.insert(i, ',');
        }
        let cents = minor % scale;
        if cents != 0 {
            whole.push_str(&format!(".{cents:02}"));
        }
        (code, format!("{symbol}{whole}"))
    });
    let (_, display) = prices.iter().find(|(code, _)| *code == default).unwrap();
    // Also needed by static CLI help and MCP instructions (concat! takes literals).
    println!("cargo:rustc-env=ANYMD_PRO_PRICE={display}");
    println!(
        "cargo:rustc-env=ANYMD_PRO_SHORT_PRICE={}",
        display.strip_prefix("US").unwrap_or(display)
    );
    let out = env::var_os("OUT_DIR").unwrap();
    fs::write(Path::new(&out).join("prices.rs"),format!("pub const PRO_CURRENCIES: &[(&str, &str)] = &{prices:?};\npub(super) const DEFAULT_CURRENCY: &str = {default:?};")).unwrap();
}
