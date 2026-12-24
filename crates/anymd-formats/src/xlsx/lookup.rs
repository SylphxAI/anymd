//! Read saved values in worksheet order. Never materialize the rectangle
//! between distant cells or use the preview's trimmed row and column indexes.

use std::borrow::Cow;
use std::collections::HashSet;

use calamine::{Data, DataRef, Reader, SheetType, Xlsx, XlsxError};

use super::{render, workbook};
use crate::limits::Limits;
use crate::lookup::Query;
use crate::ooxml::invalid;
use crate::ConvertError;

pub(crate) fn scan(bytes: &[u8], q: &mut Query<'_>) -> Result<(), ConvertError> {
    workbook::with_input(bytes, Limits::default(), |input, _, _, _| {
        let mut book = Xlsx::new(input).map_err(unreadable)?;
        let mut names = HashSet::new();
        for sheet in book.sheets_metadata().to_vec() {
            let name = &sheet.name;
            if name.is_empty() || !names.insert(name.to_lowercase()) {
                return Err(invalid("missing or duplicate sheet name"));
            }
            if sheet.typ != SheetType::WorkSheet {
                continue;
            }
            let mut cells = book.worksheet_cells_reader(name).map_err(unreadable)?;
            let mut previous = None;
            let mut table = Table::default();
            while let Some(cell) = cells.next_cell().map_err(unreadable)? {
                let (row, col) = cell.get_position();
                if row >= 1_048_576 || col >= 16_384 || previous >= Some((row, col)) {
                    return Err(invalid("invalid or unordered worksheet coordinates"));
                }
                if let Some((last, _)) = previous {
                    if row != last {
                        table.finish_row(last, name, q)?;
                    }
                }
                previous = Some((row, col));
                table.push(col as usize, cell.get_value())?;
            }
            if let Some((last, _)) = previous {
                table.finish_row(last, name, q)?;
            }
        }
        Ok(())
    })
}

fn unreadable(_: XlsxError) -> ConvertError {
    invalid("cannot read complete XLSX workbook")
}

#[derive(Default)]
enum Table<'a> {
    #[default]
    Empty,
    Headers(Vec<(usize, Cow<'a, str>)>),
    Unrelated,
    Records {
        key: usize,
        value: usize,
        fields: Vec<(usize, Cow<'a, str>)>,
    },
}

impl<'a> Table<'a> {
    fn push(&mut self, col: usize, data: &DataRef<'a>) -> Result<(), ConvertError> {
        if matches!(data, DataRef::Empty) {
            return Ok(());
        }
        match self {
            Self::Empty | Self::Headers(_) => {
                let text = saved(data)?;
                if !text.is_empty() {
                    if let Self::Headers(headers) = self {
                        headers.push((col, text));
                    } else {
                        *self = Self::Headers(vec![(col, text)]);
                    }
                }
            }
            Self::Records { key, value, fields } if col == *key || col == *value => {
                fields.push((col, saved(data)?));
            }
            _ => (),
        }
        Ok(())
    }

    fn finish_row(&mut self, row: u32, sheet: &str, q: &mut Query<'_>) -> Result<(), ConvertError> {
        match self {
            Self::Empty | Self::Unrelated => (),
            Self::Headers(headers) => {
                *self = match q.columns(headers.iter().map(|(i, s)| (*i, s.as_ref())))? {
                    Some((key, value)) => Self::Records {
                        key,
                        value,
                        fields: Vec::new(),
                    },
                    None => Self::Unrelated,
                };
            }
            Self::Records { key, value, fields } => {
                let get = |col| {
                    fields
                        .iter()
                        .find(|(i, _)| *i == col)
                        .map_or("", |(_, s)| s.as_ref())
                };
                if get(*key) == q.key {
                    q.cell(sheet, &address(*value, row), get(*value))?;
                }
                fields.clear();
            }
        }
        Ok(())
    }
}

fn address(col: usize, row: u32) -> String {
    let mut col = col + 1;
    let mut address = (row + 1).to_string();
    while col > 0 {
        col -= 1;
        address.insert(0, char::from(b'A' + (col % 26) as u8));
        col /= 26;
    }
    address
}

fn saved<'a>(data: &DataRef<'a>) -> Result<Cow<'a, str>, ConvertError> {
    Ok(match data {
        DataRef::SharedString(s) => Cow::Borrowed(*s),
        DataRef::Float(f) if !f.is_finite() => return Err(invalid("invalid worksheet number")),
        DataRef::Float(f) => Cow::Owned(f.to_string()),
        DataRef::DateTime(dt) => {
            if !dt.as_f64().is_finite() {
                return Err(invalid("invalid worksheet date"));
            }
            // Avoid merging keys that differ only by a fraction of a second.
            if dt.is_duration() {
                let ms = dt
                    .as_duration()
                    .ok_or_else(|| invalid("invalid worksheet duration"))?
                    .num_milliseconds();
                let sign = if ms < 0 { "-" } else { "" };
                let ms = ms.unsigned_abs();
                let seconds = ms / 1000;
                let text = format!(
                    "{sign}{}:{:02}:{:02}",
                    seconds / 3600,
                    seconds / 60 % 60,
                    seconds % 60
                );
                Cow::Owned(with_millis(text, ms % 1000))
            } else {
                let millis = dt.to_ymd_hms_milli().6;
                Cow::Owned(with_millis(
                    render::cell(&Data::DateTime(*dt)),
                    millis.into(),
                ))
            }
        }
        _ => Cow::Owned(render::cell(&Data::from(data.clone()))),
    })
}

fn with_millis(text: String, ms: u64) -> String {
    if ms == 0 {
        text
    } else {
        format!("{text}.{ms:03}")
    }
}
