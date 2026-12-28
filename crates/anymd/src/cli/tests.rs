use super::{args::parse, mode, Mode};
use crate::lean::{read_text, ReadRender};
use crate::schema::ReadArgs;
use crate::source_access::SourceAccessPolicy;

fn args(list: &[&str]) -> Vec<String> {
    list.iter().map(|s| s.to_string()).collect()
}

#[test]
fn server_flags_and_subcommands_select_mcp() {
    assert!(matches!(mode(&args(&["mcp"])), Mode::Mcp));
    assert!(matches!(mode(&args(&["--allow-dir=/tmp"])), Mode::Mcp));
    assert!(matches!(mode(&args(&["doctor"])), Mode::Doctor));
    assert!(matches!(mode(&args(&["paper.pdf"])), Mode::Cli(_)));
}

#[test]
fn parses_named_ocr_without_consuming_a_filename() {
    use crate::ocr_vlm::{OcrEngine, OcrSelection};
    assert_eq!(
        parse(&args(&["--ocr", "vlm", "scan.png"])).unwrap().ocr,
        Some(OcrSelection::Engine(OcrEngine::Vlm))
    );
    let legacy = parse(&args(&["--ocr", "scan.png"])).unwrap();
    assert_eq!(legacy.inputs, ["scan.png"]);
    assert_eq!(legacy.ocr, Some(OcrSelection::Enabled(true)));
    assert_eq!(
        parse(&args(&["scan.png", "--ocr=tesseract"])).unwrap().ocr,
        Some(OcrSelection::Engine(OcrEngine::Tesseract))
    );
    assert!(parse(&args(&["--ocr=remote", "scan.png"])).is_err());
}

#[test]
fn parses_read_and_search_options() {
    let parsed = parse(&args(&[
        "a.pdf",
        "-p",
        "1-3",
        "--max-tokens=500",
        "--no-ocr",
    ]))
    .unwrap();
    assert_eq!(parsed.inputs, ["a.pdf"]);
    assert_eq!(parsed.pages.as_deref(), Some("1-3"));
    assert_eq!(parsed.max_tokens, Some(500));
    assert_eq!(
        parsed.ocr,
        Some(crate::ocr_vlm::OcrSelection::Enabled(false))
    );
    let parsed = parse(&args(&["attention", "docs", "--mode", "ranked", "-w"])).unwrap();
    assert_eq!(parsed.inputs, ["attention", "docs"]);
    assert_eq!(parsed.mode.as_deref(), Some("ranked"));
    assert!(parsed.whole_word);
    assert!(parse(&args(&["--bogus"])).is_err());
    let parsed = parse(&args(&["a.docx", "--images", "none"])).unwrap();
    assert_eq!(parsed.images.as_deref(), Some("none"));
    assert!(parse(&args(&["a.docx", "--images=all"])).is_err());
    let parsed = parse(&args(&["a.docx", "--revisions", "accept"])).unwrap();
    assert_eq!(parsed.revisions.as_deref(), Some("accept"));
    let parsed = parse(&args(&["a.docx", "--revisions=reject"])).unwrap();
    assert_eq!(parsed.revisions.as_deref(), Some("reject"));
    assert!(parse(&args(&["a.docx", "--revisions", "all"])).is_err());
    let parsed = parse(&args(&["talk.mp4", "--download-asr-model"])).unwrap();
    assert!(parsed.download_asr_model);
    let parsed = parse(&args(&["talk.mp4", "--download-whisper-model"])).unwrap();
    assert!(parsed.download_asr_model);
    assert_eq!(parsed.inputs, ["talk.mp4"]);
}

#[test]
fn presence_switches_reject_inline_values() {
    for flag in [
        "--download-asr-model",
        "--download-whisper-model",
        "--json",
        "--no-ocr",
        "--transcript",
        "--front-matter",
        "--case-sensitive",
        "--whole-word",
    ] {
        for value in ["false", "true", "invalid", "", "0", "1"] {
            assert!(parse(&args(&["talk.mp4", &format!("{flag}={value}")])).is_err());
        }
    }
    let parsed = parse(&args(&["talk.mp4", "--transcript"])).unwrap();
    assert!(!parsed.download_asr_model);
}

#[test]
fn converts_a_file_to_stdout_text() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("t.csv");
    std::fs::write(&path, "a,b\n1,2\n").unwrap();
    let (text, failed) = read_text(
        &ReadArgs {
            timeline: None,
            source: path.display().to_string(),
            node: None,
            pages: None,
            max_tokens: None,
            cursor: None,
            ocr: None,
            transcript: None,
            download_asr_model: None,
            images: None,
            revisions: None,
        },
        &SourceAccessPolicy::unrestricted(),
        &ReadRender {
            front_matter: false,
            unlimited: true,
        },
    )
    .unwrap();
    assert!(!failed);
    assert!(text.starts_with("|a|b|"), "{text}");
}

#[tokio::test]
async fn lookup_flag_key_returns_identical_json_on_cli_and_read_without_pro_checks() {
    let temp = tempfile::tempdir().unwrap();
    let path = temp.path().join("data.CSV");
    std::fs::write(&path, "id,name\n--help,Apricot\nother,Carrot\n").unwrap();
    let policy = SourceAccessPolicy::restricted_for_test(temp.path().into(), temp.path()).unwrap();
    let parsed = super::args::parse_lookup(&args(&[
        "--allow-dir",
        temp.path().to_str().unwrap(),
        "data.CSV",
        "id",
        "--max-tokens=500",
        "--",
        "--help",
        "name",
    ]))
    .unwrap();
    let cli = super::discovery::lookup(&parsed, &policy).unwrap();
    assert!(!cli.failed && cli.evidence.is_none());
    assert!(cli.text.contains("Apricot"));
    assert!(!cli.text.contains("Carrot"));
    serde_json::from_str::<serde_json::Value>(&cli.text).unwrap();

    let server = crate::PdfReaderMcp::with_source_access(policy)
        .with_pro_check(|| panic!("lookup must not check entitlement"));
    let read = serde_json::from_value(serde_json::json!({
        "source":"data.CSV", "max_tokens":500,
        "lookup":{"key_field":"id", "key":"--help", "value_field":"name"}
    }))
    .unwrap();
    let result = server
        .read_tool(rmcp::handler::server::wrapper::Parameters(read))
        .await
        .unwrap();
    assert_ne!(result.is_error, Some(true));
    assert_eq!(crate::lean::result_text(&result), cli.text);
}

#[test]
fn lookup_rejects_conversion_flags_and_wrong_arity() {
    use super::args::parse_lookup;
    for flag in [
        "--json",
        "--images=none",
        "--no-ocr",
        "--download-asr-model",
        "--output=result",
        "--allow-dir-extra",
        "--cursor=1",
        "--mode=literal",
    ] {
        assert!(
            parse_lookup(&args(&["file.tsv", "id", "x", "name", flag])).is_err(),
            "{flag}"
        );
    }
    let parsed = parse_lookup(&args(&[
        "--allow-dir=.",
        "--max-tokens",
        "500",
        "file.tsv",
        "id",
        "x",
    ]))
    .unwrap();
    assert_eq!(parsed.max_tokens, Some(500));
    assert_eq!(parsed.inputs, ["file.tsv", "id", "x"]);
    assert!(super::discovery::lookup(&parsed, &SourceAccessPolicy::unrestricted()).is_err());
}
