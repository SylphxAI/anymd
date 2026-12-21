//! Per-conversion accounting, independent of the reader's display budget.

use std::io::Read;

use crate::ConvertError;

/// Cumulative Markdown bytes in one non-PDF conversion (256 MiB).
pub const MAX_OUTPUT_BYTES: usize = 256 * 1024 * 1024;
/// Cumulative inflated container bytes, counting every read (512 MiB).
pub const MAX_INFLATED_BYTES: usize = 512 * 1024 * 1024;

pub(crate) struct Limits {
    output_limit: usize,
    inflated_limit: usize,
    inflated: usize,
    output: usize,
    // Optional metadata/media reads may ignore malformed data, but never a limit.
    failure: Option<ConvertError>,
}

impl Default for Limits {
    fn default() -> Self {
        Self {
            output_limit: MAX_OUTPUT_BYTES,
            inflated_limit: MAX_INFLATED_BYTES,
            inflated: 0,
            output: 0,
            failure: None,
        }
    }
}

impl Limits {
    #[cfg(test)]
    pub(crate) fn with_output_limit(output_limit: usize) -> Self {
        Self {
            output_limit,
            ..Self::default()
        }
    }

    #[cfg(test)]
    pub(crate) fn with_inflated_limit(inflated_limit: usize) -> Self {
        Self {
            inflated_limit,
            ..Self::default()
        }
    }

    pub(crate) fn check(&self) -> Result<(), ConvertError> {
        self.failure.clone().map_or(Ok(()), Err)
    }

    fn charge(&mut self, bytes: usize, output: bool) -> Result<(), ConvertError> {
        self.check()?;
        let (used, limit, resource) = if output {
            (&mut self.output, self.output_limit, "output")
        } else {
            (&mut self.inflated, self.inflated_limit, "inflated input")
        };
        if bytes > limit.saturating_sub(*used) {
            let error = ConvertError::limit(resource, limit);
            self.failure = Some(error.clone());
            return Err(error);
        }
        *used += bytes;
        Ok(())
    }

    pub(crate) fn inflated(&mut self, bytes: usize) -> Result<(), ConvertError> {
        self.charge(bytes, false)
    }

    pub(crate) fn output(&mut self, markdown: &str) -> Result<(), ConvertError> {
        self.charge(markdown.len(), true)
    }

    /// Read actual decompressor output in fixed chunks, not the declared size.
    /// Stop before appending bytes which would cross the cumulative ceiling.
    pub(crate) fn read(&mut self, mut reader: impl Read) -> Result<Vec<u8>, ConvertError> {
        self.check()?;
        let mut out = Vec::new();
        let mut chunk = [0; 16 * 1024];
        loop {
            let count = reader.read(&mut chunk).map_err(|error| {
                ConvertError::Invalid(format!("cannot inflate container entry: {error}"))
            })?;
            if count == 0 {
                break;
            }
            self.charge(count, false)?;
            out.extend_from_slice(&chunk[..count]);
        }
        Ok(out)
    }
}

/// Validate one unit before retaining it. Converters with multiple units also
/// account for their sum with `Limits::output`.
pub(crate) fn check_output(markdown: &str) -> Result<(), ConvertError> {
    Limits::default().output(markdown)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cumulative_boundaries_and_sticky_refusal() {
        let mut limits = Limits::with_inflated_limit(0);
        let error = limits.inflated(1).unwrap_err();
        assert_eq!(limits.read(&b""[..]), Err(error));
    }

    #[test]
    fn output_counts_utf8_bytes() {
        let mut limits = Limits::with_output_limit(2);
        limits.output("é").unwrap();
        assert_eq!(limits.output("b"), Err(ConvertError::limit("output", 2)));
    }

    #[test]
    fn actual_reads_are_charged_again_and_do_not_trust_headers() {
        let mut limits = Limits::default();
        limits.charge(MAX_INFLATED_BYTES - 3, false).unwrap();
        assert_eq!(limits.read(&b"ab"[..]).unwrap(), b"ab");
        assert_eq!(
            limits.read(&b"ab"[..]),
            Err(ConvertError::limit("inflated input", MAX_INFLATED_BYTES))
        );
    }
}

/// Test bridge: expose counters without making the accounting API public.
#[cfg(feature = "lean-oracle")]
#[doc(hidden)]
#[derive(Default)]
pub struct Trace(Limits);

#[cfg(feature = "lean-oracle")]
impl Trace {
    pub fn step(&mut self, n: usize, output: bool) -> (usize, usize, Result<(), ConvertError>) {
        let result = self.0.charge(n, output);
        assert_eq!(self.0.check(), result);
        (self.0.output, self.0.inflated, result)
    }
}
