/// Where Pro is explained and sold.
pub const PRO_URL: &str = "https://anymd.sylphx.com/pricing";

include!(concat!(env!("OUT_DIR"), "/prices.rs"));

/// Look up the formatted one-time price for a supported 3-letter currency code.
pub fn format_currency_price(code: &str) -> Option<(&'static str, &'static str)> {
    let trimmed = code.trim();
    PRO_CURRENCIES
        .iter()
        .copied()
        .find(|(c, _)| c.eq_ignore_ascii_case(trimmed))
}

/// Pre-checkout price, currency, and post-checkout CLI activation disclosure shown BEFORE
/// requesting the statutory 14-day immediate-supply waiver consent.
pub fn pre_checkout_disclosure(currency_code: &str) -> String {
    let default = format_currency_price(DEFAULT_CURRENCY).unwrap();
    let (code, formatted) = format_currency_price(currency_code).unwrap_or(default);
    let reference = default.1;
    let currencies = PRO_CURRENCIES
        .iter()
        .map(|(c, p)| format!("{c} ({p})"))
        .collect::<Vec<_>>()
        .join(", ");
    format!(
        "anymd Pro — {formatted} ({code}) one-time payment ({reference} once; 100-year offline licence for 1 person, applicable tax included).\n\
         Supported currencies (--currency <CODE>): {currencies}\n\
         Post-checkout activation: keep this terminal open and `anymd pro buy` saves your licence automatically as soon as payment completes; \
         or copy the token from the browser checkout confirmation page and run `anymd pro activate '<token>'`."
    )
}

/// Crisp, non-blocking Aha hint for CLI conversion/doctor/setup discovery.
pub fn discovery_hint() -> String {
    let price = format_currency_price(DEFAULT_CURRENCY).unwrap().1;
    let short = price
        .strip_prefix("US$")
        .map_or_else(|| price.to_owned(), |amount| format!("${amount}"));
    format!(
        "anymd Pro ({short} once): verify PDF quotes (`cite_check`) and extract SHA-256 video frames offline — run `anymd pro buy` or visit {PRO_URL}"
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalogue_prices_match_cli_in_display_order() {
        let expected = &[
            ("USD", "US$29"),
            ("HKD", "HK$229"),
            ("TWD", "NT$959"),
            ("GBP", "£21.99"),
            ("EUR", "€26.99"),
            ("JPY", "¥4,639"),
            ("KRW", "₩38,900"),
            ("MYR", "RM118.99"),
            ("SGD", "S$37.99"),
            ("CAD", "CA$41.99"),
            ("AUD", "A$42.99"),
            ("NZD", "NZ$52.99"),
            ("THB", "฿989"),
            ("PHP", "₱1,859"),
            ("IDR", "Rp529,000"),
            ("VND", "₫749,000"),
        ];
        assert_eq!(PRO_CURRENCIES, expected);
        for &(code, price) in expected {
            assert_eq!(
                format_currency_price(&code.to_lowercase()),
                Some((code, price))
            );
            assert!(pre_checkout_disclosure(code).contains(&format!("{price} ({code})")));
        }
        assert_eq!(pre_checkout_disclosure("?"), pre_checkout_disclosure("USD"));
    }
    #[test]
    fn all_displayed_amounts_round_trip_to_catalogue_minor_units() {
        let raw = std::fs::read_to_string("../../config/money-catalogue.json")
            .or_else(|_| std::fs::read_to_string("src/pro/money-catalogue.json"))
            .unwrap();
        let catalogue: serde_json::Value = serde_json::from_str(&raw).unwrap();
        let price = &catalogue["spec"]["products"][0]["prices"][0];
        assert_eq!(price["default_currency"], DEFAULT_CURRENCY);
        let amounts = price["unit_amounts"].as_object().unwrap();
        assert_eq!(amounts.len(), PRO_CURRENCIES.len());
        for &(code, display) in PRO_CURRENCIES {
            let mut digits: String = display.chars().filter(char::is_ascii_digit).collect();
            if !display.contains('.') && !matches!(code, "JPY" | "KRW" | "VND") {
                digits.push_str("00");
            }
            assert_eq!(amounts[code], digits, "{code}");
        }
    }
}
