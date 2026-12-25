//! Exact CSV/TSV lookup over logical records, independent of the Markdown row cap.

use crate::ConvertError;

// Bound the field-offset array even for records consisting only of delimiters.
const MAX_COLUMNS: usize = 16_384;

pub(super) fn scan(
    bytes: &[u8],
    delimiter: u8,
    q: &mut super::Query<'_>,
) -> Result<(), ConvertError> {
    let bytes = crate::encoding::decode(bytes, "delimited text")?;
    validate(&bytes, delimiter)?;
    let mut reader = ::csv::ReaderBuilder::new()
        .delimiter(delimiter)
        .from_reader(bytes.as_ref());
    let invalid = |e| ConvertError::Invalid(format!("malformed delimited text: {e}"));
    let headers = reader.headers().map_err(invalid)?;
    let Some((key, value)) = q.columns(headers.iter().enumerate())? else {
        return Ok(());
    };

    // String records validate every field, including nonmatches. The reader's
    // default fixed width guarantees both header indexes exist in each row.
    let mut row = ::csv::StringRecord::new();
    let mut record = 0;
    while reader.read_record(&mut row).map_err(invalid)? {
        record += 1;
        if &row[key] == q.key {
            q.record(record, &row[value])?;
        }
    }
    Ok(())
}

/// The csv reader tolerates broken quoting and grows its field-offset array
/// before returning a record. Check both in constant space before parsing.
fn validate(bytes: &[u8], delimiter: u8) -> Result<(), ConvertError> {
    enum Field {
        Start,
        Bare,
        Quoted,
        Closed,
    }
    use Field::*;

    // decode already consumed the encoding marker. The reader would silently
    // discard a second one and potentially change the first column name.
    if bytes.starts_with(b"\xef\xbb\xbf") {
        return Err(ConvertError::Invalid("multiple delimited text BOMs".into()));
    }
    let mut columns = 1;
    let mut field = Start;
    for &byte in bytes {
        if crate::encoding::binary_control(char::from(byte)) {
            return Err(ConvertError::Invalid(
                "binary control character in delimited text".into(),
            ));
        }
        field = match (field, byte) {
            (Start | Closed, b'"') => Quoted,
            (Quoted, b'"') => Closed,
            (Quoted, _) => Quoted,
            (_, b'\r' | b'\n') => {
                columns = 1;
                Start
            }
            (_, b) if b == delimiter => {
                columns += 1;
                if columns > MAX_COLUMNS {
                    return Err(ConvertError::Invalid(format!(
                        "delimited record exceeds {MAX_COLUMNS} columns"
                    )));
                }
                Start
            }
            (Bare, b'"') | (Closed, _) => {
                return Err(ConvertError::Invalid(
                    "malformed delimited text quoting".into(),
                ));
            }
            _ => Bare,
        };
    }
    if matches!(field, Quoted) {
        return Err(ConvertError::Invalid(
            "unterminated quoted field in delimited text".into(),
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use crate::lookup;

    #[test]
    fn exact_keys_and_values_use_logical_records() {
        let csv = "\u{feff}id,note\r\nÉ,\"multi\r\nline\"\r\nE\u{301},other\r\n É,space\r\nÉ,\" a,\"\"b\"\" \"";
        assert_eq!(
            lookup(csv.as_bytes(), "csv", "id", "É", "note").unwrap(),
            r#"{"complete":true,"matches":[{"record":1,"value":"multi\r\nline"},{"record":4,"value":" a,\"b\" "}]}"#
        );
    }

    #[test]
    fn utf16_tsv_preserves_quoted_tabs_beyond_the_display_cap() {
        let tsv = format!(
            "\u{feff}note\tid\n{}\"茶\t🍵\"\t007\n",
            "no\t7\n".repeat(2000)
        );
        for encode in [u16::to_le_bytes, u16::to_be_bytes] {
            let bytes: Vec<_> = tsv.encode_utf16().flat_map(encode).collect();
            assert_eq!(
                lookup(&bytes, "tsv", "id", "007", "note").unwrap(),
                r#"{"complete":true,"matches":[{"record":2001,"value":"茶\t🍵"}]}"#
            );
        }
    }

    #[test]
    fn malformed_tail_never_returns_an_earlier_match() {
        for tail in [
            &b"other,\"unfinished\n"[..],
            b"other,\"closed\"junk",
            b"other,ba\"re",
            b"other",
            b"other,too,many",
            b"other,\xff",
            b"other,\0",
        ] {
            let bytes = [&b"id,note\nx,ok\n"[..], tail].concat();
            assert!(lookup(&bytes, "csv", "id", "x", "note").is_err());
        }
    }

    #[test]
    fn column_ceiling_counts_only_unquoted_delimiters() {
        let commas = ",".repeat(super::MAX_COLUMNS);
        let csv = format!("id,note\nother,\"{commas}\"\nx,ok");
        assert!(lookup(csv.as_bytes(), "csv", "id", "x", "note").is_ok());
        let csv = format!("{csv}\n{commas}");
        let err = lookup(csv.as_bytes(), "csv", "id", "x", "note").unwrap_err();
        assert!(err.to_string().contains("columns"));
    }
}
