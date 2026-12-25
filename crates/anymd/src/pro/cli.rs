use mcp_kit::licence::{self, LicencePolicy, MoneyCheckout};

use super::license::{policy, test_policy};
use super::pricing::{format_currency_price, pre_checkout_disclosure, DEFAULT_CURRENCY};

pub(super) fn checkout() -> MoneyCheckout {
    MoneyCheckout::from_docs_toml(include_str!("../money_docs.toml"), "pro")
        .expect("anymd's embedded Keel Money configuration must be valid")
}

/// `anymd pro status | activate <token> | buy`; returns the exit code.
pub fn run(arguments: &[String]) -> i32 {
    if arguments.first().is_some_and(|arg| arg == "--test") {
        let arguments = &arguments[1..];
        if !matches!(
            arguments.first().map(String::as_str),
            Some("status" | "activate")
        ) {
            eprintln!("usage: anymd pro --test status | anymd pro --test activate <token>");
            return 2;
        }
        return run_with(&test_policy(), None, arguments);
    }
    let checkout = arguments
        .first()
        .filter(|command| command.as_str() == "buy")
        .map(|_| checkout());
    run_with(&policy(), checkout.as_ref(), arguments)
}

fn parse_buy_currency(arguments: &[String]) -> Result<(Option<&'static str>, Vec<String>), ()> {
    let mut currency: Option<&'static str> = None;
    let mut forwarded = Vec::with_capacity(arguments.len() + 1);
    forwarded.push("buy".into());
    let mut index = 0;
    while index < arguments.len() {
        let arg = arguments[index].as_str();
        if let Some(code) = arg.strip_prefix("--currency=") {
            let (canonical, _) = format_currency_price(code).ok_or(())?;
            if currency.replace(canonical).is_some() {
                return Err(());
            }
            index += 1;
            continue;
        }
        match arg {
            "--no-browser" | "--json" | "--accept-terms" => {
                forwarded.push(arguments[index].clone());
                index += 1;
            }
            "--email" => {
                let Some(next) = arguments.get(index + 1).filter(|v| !v.starts_with("--")) else {
                    return Err(());
                };
                forwarded.push(arguments[index].clone());
                forwarded.push(next.clone());
                index += 2;
            }
            "--currency" => {
                let Some(next) = arguments.get(index + 1).filter(|v| !v.starts_with("--")) else {
                    return Err(());
                };
                let (canonical, _) = format_currency_price(next).ok_or(())?;
                if currency.replace(canonical).is_some() {
                    return Err(());
                }
                index += 2;
            }
            // anymd sells one licence; seat packs and quantities do not apply.
            "--pack" | "--qty" => return Err(()),
            _ => return Err(()),
        }
    }
    Ok((currency, forwarded))
}

pub(super) fn run_with(
    policy: &LicencePolicy,
    checkout: Option<&MoneyCheckout>,
    arguments: &[String],
) -> i32 {
    let parsed = match arguments.first().map(String::as_str) {
        Some("status") if arguments.len() == 1 => return licence::run_cli(policy, arguments),
        Some("activate") if arguments.len() == 2 => return licence::run_cli(policy, arguments),
        Some("buy") => parse_buy_currency(&arguments[1..]),
        _ => Err(()),
    };
    let Ok((mut selected_currency, mut forwarded)) = parsed else {
        eprintln!(
            "usage: anymd pro status | anymd pro activate <token> | anymd pro buy [--currency <code>] [--email <address>] [--accept-terms] [--no-browser] [--json]"
        );
        return 2;
    };
    let Some(checkout) = checkout else {
        return licence::run_cli(policy, &forwarded);
    };
    let is_json = forwarded.iter().any(|a| a == "--json");
    if !is_json {
        use std::io::{IsTerminal, Write};
        let interactive = std::io::stdin().is_terminal() && std::io::stdout().is_terminal();
        eprintln!(
            "{}",
            pre_checkout_disclosure(selected_currency.unwrap_or(DEFAULT_CURRENCY))
        );
        if interactive
            && selected_currency.is_none()
            && !forwarded.iter().any(|a| a == "--accept-terms")
        {
            eprint!("Currency [{DEFAULT_CURRENCY}]: ");
            let _ = std::io::stderr().flush();
            let mut input = String::new();
            if !matches!(std::io::stdin().read_line(&mut input), Ok(n) if n > 0) {
                eprintln!("anymd pro buy: could not read currency");
                return 2;
            }
            let trimmed = input.trim();
            if !trimmed.is_empty() {
                let Some((canonical, formatted)) = format_currency_price(trimmed) else {
                    eprintln!("anymd pro buy: unsupported currency `{trimmed}`");
                    return 2;
                };
                selected_currency = Some(canonical);
                eprintln!("Selected price: {formatted} ({canonical}) one-time (tax included).");
            }
        }
    }
    // Keep an implicit default absent so existing pending requests still match.
    if let Some(code) = selected_currency {
        forwarded.extend(["--currency".into(), code.into()]);
    }
    licence::run_money_cli(policy, checkout, &forwarded)
}
