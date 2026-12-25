//! Complete, read-only record lookup, separate from the bounded Markdown view.

mod delimited;

use serde::Serialize;

use crate::ConvertError;

const MAX_RESULT: usize = 4096;
const START: &str = r#"{"complete":true,"matches":["#;
const END: &str = "]}";

/// Look up exact saved values by header name in CSV, TSV or XLSX. Returns
/// compact JSON only after scanning every record. An error is never a miss.
pub fn lookup(
    bytes: &[u8],
    extension: &str,
    key_field: &str,
    key: &str,
    value_field: &str,
) -> Result<String, ConvertError> {
    if key_field.is_empty() || value_field.is_empty() {
        return Err(ConvertError::Invalid("lookup needs named columns".into()));
    }
    let mut query = Query {
        key_field,
        key,
        value_field,
        found_header: false,
        json: START.to_owned(),
    };
    match extension {
        "csv" => delimited::scan(bytes, b',', &mut query)?,
        "tsv" => delimited::scan(bytes, b'\t', &mut query)?,
        "xlsx" => crate::xlsx::scan(bytes, &mut query)?,
        _ => {
            return Err(ConvertError::Unsupported(
                "lookup requires CSV, TSV or XLSX".into(),
            ))
        }
    }
    if !query.found_header {
        return Err(ConvertError::Invalid(
            "lookup columns not found in header".into(),
        ));
    }
    query.json.push_str(END);
    Ok(query.json)
}

pub(crate) struct Query<'a> {
    key_field: &'a str,
    pub(crate) key: &'a str,
    value_field: &'a str,
    found_header: bool,
    json: String,
}

impl Query<'_> {
    pub(crate) fn columns<'a>(
        &mut self,
        headers: impl Iterator<Item = (usize, &'a str)>,
    ) -> Result<Option<(usize, usize)>, ConvertError> {
        let (mut key, mut value) = (None, None);
        let mut duplicate = false;
        for (index, label) in headers {
            if label == self.key_field && key.replace(index).is_some() {
                duplicate = true;
            }
            if label == self.value_field && value.replace(index).is_some() {
                duplicate = true;
            }
        }
        let Some(key) = key else { return Ok(None) };
        if duplicate || value.is_none() {
            return Err(ConvertError::Invalid(
                "missing or ambiguous lookup column".into(),
            ));
        }
        self.found_header = true;
        Ok(value.map(|value| (key, value)))
    }

    fn record(&mut self, record: usize, value: &str) -> Result<(), ConvertError> {
        #[derive(Serialize)]
        struct Record<'a> {
            record: usize,
            value: &'a str,
        }
        self.append(Record { record, value })
    }

    pub(crate) fn cell(
        &mut self,
        sheet: &str,
        cell: &str,
        value: &str,
    ) -> Result<(), ConvertError> {
        #[derive(Serialize)]
        struct Cell<'a> {
            sheet: &'a str,
            cell: &'a str,
            value: &'a str,
        }
        self.append(Cell { sheet, cell, value })
    }

    fn append(&mut self, item: impl Serialize) -> Result<(), ConvertError> {
        if self.json.len() > START.len() {
            self.json.push(',');
        }
        // Bound escaped output too, without allocating a copy of a long field.
        let mut buf = [0; MAX_RESULT];
        let available = MAX_RESULT.saturating_sub(self.json.len() + END.len());
        let mut writer = &mut buf[..available];
        serde_json::to_writer(&mut writer, &item).map_err(|_| {
            ConvertError::Invalid("complete lookup result exceeds 4096 bytes".into())
        })?;
        let used = available - writer.len();
        self.json
            .push_str(std::str::from_utf8(&buf[..used]).expect("JSON is UTF-8"));
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn complete_miss_needs_an_unambiguous_table() {
        for input in ["", "id\n", "other,v\n", "id,id,v\n", "id,v,v\n"] {
            assert!(lookup(input.as_bytes(), "csv", "id", "X", "v").is_err());
        }
        assert_eq!(
            lookup(b"id,v\n", "csv", "id", "X", "v").unwrap(),
            r#"{"complete":true,"matches":[]}"#
        );
    }

    #[test]
    fn extra_match_after_an_exact_fit_is_an_error() {
        let base = lookup(b"k,v\nx,\n", "csv", "k", "x", "v").unwrap();
        let input = format!("k,v\nx,{}\n", "z".repeat(MAX_RESULT - base.len()));
        assert_eq!(
            lookup(input.as_bytes(), "csv", "k", "x", "v")
                .unwrap()
                .len(),
            MAX_RESULT
        );
        assert!(lookup(format!("{input}x,\n").as_bytes(), "csv", "k", "x", "v").is_err());
    }
}
