//! The local-only lookup path, shared by CLI and MCP. Never open a document
//! through the Markdown reader: that would also enable URLs and conversion.
use std::fs::{self, File};
use std::io::Read;
use std::path::Path;

use crate::lean::{budget_from, estimate_tokens, MIN_MAX_TOKENS};
use crate::schema::Lookup;
use crate::source_access::SourceAccessPolicy;

const MAX_BYTES: u64 = 256 * 1024 * 1024;
const TOO_LARGE: &str = "Lookup source exceeds 256 MiB.";
const READ_ERROR: &str = "Could not read the local lookup file.";

pub(crate) fn run(
    source: &str,
    lookup: &Lookup,
    max_tokens: Option<u32>,
    policy: &SourceAccessPolicy,
) -> Result<String, String> {
    if max_tokens.is_some_and(|n| (n as usize) < MIN_MAX_TOKENS) {
        return Err(format!("max_tokens must be at least {MIN_MAX_TOKENS}."));
    }
    let path = Path::new(source);
    if source == "-"
        || source.starts_with("//")
        || source.starts_with(r"\\")
        || (!path.is_absolute() && url::Url::parse(source).is_ok())
    {
        return Err("Lookup requires a local file, not a URL or stdin.".into());
    }
    let extension = path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    if !matches!(extension.as_str(), "csv" | "tsv" | "xlsx") {
        return Err("Lookup requires a local CSV, TSV or XLSX file.".into());
    }
    let admitted = policy.admit_path(source).map_err(|_| {
        "Access denied: lookup file is outside the allowed directories or cannot be resolved."
    })?;
    // Reject special files (in particular blocking FIFOs) before opening,
    // and check the actual handle too. Metadata alone cannot bound growth.
    check_file(fs::metadata(&admitted))?;
    let file = File::open(admitted).map_err(|_| READ_ERROR)?;
    check_file(file.metadata())?;
    let bytes = read_bounded(file, MAX_BYTES)?;
    let text = anymd_formats::lookup(
        &bytes,
        &extension,
        &lookup.key_field,
        &lookup.key,
        &lookup.value_field,
    )
    .map_err(|error| error.to_string().chars().take(240).collect::<String>())?;
    if estimate_tokens(&text) > budget_from(max_tokens) {
        return Err("Lookup result exceeds max_tokens; increase the token budget.".into());
    }
    Ok(text)
}

fn check_file(metadata: std::io::Result<fs::Metadata>) -> Result<(), &'static str> {
    let metadata = metadata.map_err(|_| READ_ERROR)?;
    if !metadata.is_file() {
        return Err("Lookup requires a regular file.");
    }
    if metadata.len() > MAX_BYTES {
        return Err(TOO_LARGE);
    }
    Ok(())
}

fn read_bounded(mut reader: impl Read, limit: u64) -> Result<Vec<u8>, &'static str> {
    let mut bytes = Vec::new();
    reader
        .by_ref()
        .take(limit)
        .read_to_end(&mut bytes)
        .map_err(|_| READ_ERROR)?;
    // Probe separately so an over-limit file cannot double the buffer capacity.
    if bytes.len() as u64 == limit && reader.read(&mut [0]).map_err(|_| READ_ERROR)? != 0 {
        return Err(TOO_LARGE);
    }
    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fields() -> Lookup {
        Lookup {
            key_field: "id".into(),
            key: "42".into(),
            value_field: "name".into(),
        }
    }

    #[test]
    fn bounds_the_stream_even_when_metadata_understates_the_size() {
        assert_eq!(read_bounded(&b"abcd"[..], 4).unwrap(), b"abcd");
        let mut stream = &b"abcdef"[..];
        assert_eq!(read_bounded(&mut stream, 4), Err(TOO_LARGE));
        assert_eq!(stream, b"f");
    }

    #[test]
    fn requires_a_local_regular_allowed_file() {
        let temp = tempfile::tempdir().unwrap();
        let allowed = temp.path().join("dir.csv");
        fs::create_dir(&allowed).unwrap();
        fs::write(temp.path().join("outside.csv"), "id,name\n42,Secret\n").unwrap();
        let policy = SourceAccessPolicy::restricted_for_test(temp.path().into(), &allowed).unwrap();
        let failure = |source| run(source, &fields(), None, &policy).unwrap_err();
        assert!(failure("outside.csv").contains("Access denied"));
        assert!(failure("dir.csv").contains("regular file"));
        for source in [
            "https://example.test/t.csv",
            "file:///t.csv",
            "-",
            "//host/share/file.tsv",
            "x.xls",
        ] {
            assert!(failure(source).contains("local"));
        }
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink("../outside.csv", allowed.join("link.csv")).unwrap();
            assert!(failure("dir.csv/link.csv").contains("Access denied"));
        }
    }

    #[test]
    fn token_budget_applies_to_the_complete_json_without_partial_results() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("data.tsv");
        fs::write(&path, format!("id\tname\n42\tHidden{}\n", "!".repeat(700))).unwrap();
        let policy = SourceAccessPolicy::unrestricted();
        let lookup = |budget| run(path.to_str().unwrap(), &fields(), budget, &policy);
        let complete = lookup(None).unwrap();
        let tokens = estimate_tokens(&complete) as u32;
        assert!(tokens > MIN_MAX_TOKENS as u32);
        assert_eq!(lookup(Some(tokens)).unwrap(), complete);
        let error = lookup(Some(tokens - 1)).unwrap_err();
        assert!(error.contains("max_tokens") && !error.contains("Hidden"));
        assert!(lookup(Some(1)).is_err());
    }
}
