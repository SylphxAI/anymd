use schemars::JsonSchema;
use serde::{de::Error, Deserialize, Deserializer, Serialize};
use serde_json::Value;

use super::ReadArgs;

#[derive(Debug, Clone, Deserialize, Serialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub(crate) struct Lookup {
    pub key_field: String,
    /// Exact text to match, not a number or a pattern.
    pub key: String,
    pub value_field: String,
}

/// Keep `ReadArgs` source-compatible for callers of the Markdown reader.
/// MCP advertises one object, not a union of competing tool schemas.
#[derive(Debug, Clone, Serialize, JsonSchema)]
pub(crate) struct ReadToolArgs {
    #[serde(flatten)]
    pub read: ReadArgs,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[schemars(
        schema_with = "Lookup::json_schema",
        description = "Exact lookup in a local CSV, TSV or XLSX file (up to 256 MiB). Use only with source and optional max_tokens. Returns compact JSON or an error, never a partial answer or cursor."
    )]
    pub lookup: Option<Lookup>,
}

impl<'de> Deserialize<'de> for ReadToolArgs {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let mut args = Value::deserialize(deserializer)?;
        let object = args
            .as_object_mut()
            .ok_or_else(|| D::Error::custom("read expects an object"))?;
        // Check key presence before serde drops unknown, null or defaulted
        // fields. A malformed lookup must never fall back to a normal read.
        let lookup = match object.remove("lookup") {
            None => None,
            Some(value) => {
                if object
                    .keys()
                    .any(|key| !matches!(key.as_str(), "source" | "max_tokens"))
                {
                    return Err(D::Error::custom(
                        "lookup only accepts source and optional max_tokens",
                    ));
                }
                const INVALID: &str =
                    "lookup requires an object with string key_field, key and value_field";
                if !value.is_object() {
                    return Err(D::Error::custom(INVALID));
                }
                Some(serde_json::from_value(value).map_err(|_| D::Error::custom(INVALID))?)
            }
        };
        let read = serde_json::from_value(args).map_err(|error| {
            if lookup.is_some() {
                D::Error::custom("lookup requires a source path and optional integer max_tokens")
            } else {
                D::Error::custom(error)
            }
        })?;
        Ok(Self { read, lookup })
    }
}
