//! Markdown from OCR words: the same layout as a text PDF (reading order,
//! paragraphs, headings, tables), fed with word boxes instead of glyphs.

use std::collections::{BTreeMap, HashSet};

use crate::blocks::{layout_page, Block};
use crate::extract::{Glyph, RawPage};
use crate::render::{heading_levels, is_size_heading, render_blocks};

/// One word placed on a page image: its box in pixels (y grows downward),
/// the text line it belongs to (any key shared by the words of one line),
/// and its text.
#[derive(Debug, Clone, PartialEq)]
pub struct PlacedWord {
    pub x0: f64,
    pub top: f64,
    pub x1: f64,
    pub bottom: f64,
    pub line: u64,
    pub text: String,
}

/// Lay out the words OCR found on one page image. `height` is the image
/// height in pixels and `points_per_pixel` converts pixels to PDF points
/// (72 / dpi), so the layout's thresholds, which are in points, apply.
pub fn words_to_markdown(words: &[PlacedWord], height: f64, points_per_pixel: f64) -> String {
    let scale = if points_per_pixel.is_finite() && points_per_pixel > 0.0 {
        points_per_pixel
    } else {
        1.0
    };
    // A line's height stands in for its font size. Lines within a third of
    // the typical height are body text, so OCR's uneven boxes (a line of
    // capitals, a line with descenders) do not become headings.
    let mut lines: BTreeMap<u64, (f64, f64)> = BTreeMap::new();
    for word in words {
        let entry = lines.entry(word.line).or_insert((word.top, word.bottom));
        entry.0 = entry.0.min(word.top);
        entry.1 = entry.1.max(word.bottom);
    }
    let mut heights: Vec<f64> = lines
        .values()
        .map(|(t, b)| (b - t) * scale)
        .filter(|h| *h > 0.0)
        .collect();
    heights.sort_by(f64::total_cmp);
    let Some(&body) = heights.get(heights.len() / 2) else {
        return String::new();
    };
    let size_of = |line: u64| {
        let (top, bottom) = lines[&line];
        let size = (bottom - top) * scale;
        if size < body * 1.35 {
            body
        } else {
            size
        }
    };
    // Each word becomes evenly spaced glyphs, so the gaps between words are
    // the only gaps and word spaces are found as for a text PDF.
    let words = attach_item_markers(words);
    let mut glyphs = Vec::new();
    for word in &words {
        let chars: Vec<char> = word.text.chars().collect();
        if chars.is_empty() || word.x1.partial_cmp(&word.x0) != Some(std::cmp::Ordering::Greater) {
            continue;
        }
        let size = size_of(word.line);
        let (_, line_bottom) = lines[&word.line];
        let base = (height - line_bottom) * scale + size * 0.2;
        let step = (word.x1 - word.x0) * scale / chars.len() as f64;
        for (index, ch) in chars.iter().enumerate() {
            let x0 = word.x0 * scale + step * index as f64;
            glyphs.push(Glyph {
                x0,
                x1: x0 + step,
                base,
                size,
                text: ch.to_string(),
                space: false,
            });
        }
    }
    let page = RawPage {
        number: 1,
        bottom: 0.0,
        top: height * scale,
        glyphs: Ok(Vec::new()),
        rotated: Vec::new(),
        rules: Vec::new(),
        ocr: true,
        images: Vec::new(),
        area: 0.0,
        figures: Vec::new(),
        invisible_layer: false,
    };
    let mut blocks = layout_page(&glyphs, &page, body, &HashSet::new(), &[]);
    for block in &mut blocks {
        match block {
            Block::Paragraph { text, size, .. } => {
                end_with_period(text);
                // A taller OCR box on a long line is a smudge or a stamp,
                // not a heading.
                if text.chars().count() > 60 {
                    *size = body;
                }
            }
            Block::ListItem(text) => end_with_period(text),
            _ => {}
        }
    }
    let sizes: Vec<f64> = blocks
        .iter()
        .filter_map(|block| match block {
            Block::Paragraph { size, text, .. } if is_size_heading(*size, body, text) => {
                Some(*size)
            }
            _ => None,
        })
        .collect();
    let mut first_heading = None;
    render_blocks(&blocks, body, &heading_levels(&sizes), &mut first_heading)
}

/// A typed list prints its item number in the margin, so Tesseract returns
/// it as its own word (`1.` beside `Scientific`). Joining it there puts the
/// marker in the row's first cell instead of in a column of its own.
///
/// Only a marker of one or two digits, with its full stop, that sits within
/// a word space of the next word qualifies. A number with more digits, a
/// number that stands alone, and a marker far from the text stay put.
fn attach_item_markers(words: &[PlacedWord]) -> Vec<PlacedWord> {
    let mut absorbed = vec![None; words.len()];
    let mut removed = vec![false; words.len()];
    // Compare neighbors in geometric order rather than scanning every word
    // for every marker. The caller need not supply words in reading order.
    let mut order: Vec<usize> = (0..words.len()).collect();
    order.sort_by(|&left, &right| {
        words[left]
            .line
            .cmp(&words[right].line)
            .then_with(|| words[left].x0.total_cmp(&words[right].x0))
    });
    for pair in order.windows(2) {
        let index = pair[0];
        let next_index = pair[1];
        let marker = &words[index];
        let next = &words[next_index];
        if marker.line != next.line || !is_item_marker(&marker.text) {
            continue;
        }
        let marker_height = marker.bottom - marker.top;
        if marker_height.partial_cmp(&0.0) != Some(std::cmp::Ordering::Greater) {
            continue;
        }
        let gap = next.x0 - marker.x1;
        let same_row = (marker.top - next.top).abs() <= marker_height * 0.6;
        let starts_word = next
            .text
            .chars()
            .next()
            .is_some_and(|ch| ch.is_alphabetic());
        if same_row
            && starts_word
            && gap >= 0.0
            && gap <= marker_height * 1.5
            && absorbed[next_index].is_none()
        {
            absorbed[next_index] = Some(index);
            removed[index] = true;
        }
    }
    words
        .iter()
        .enumerate()
        .filter(|(index, _)| !removed[*index])
        .map(|(index, word)| {
            let Some(marker_index) = absorbed[index] else {
                return word.clone();
            };
            let marker = &words[marker_index];
            PlacedWord {
                x0: marker.x0.min(word.x0),
                text: format!("{} {}", marker.text, word.text),
                ..word.clone()
            }
        })
        .collect()
}

/// `1.`, `12.`, also when Tesseract read the stop as a comma.
fn is_item_marker(text: &str) -> bool {
    let text = text.trim();
    let Some(stop) = text.chars().last() else {
        return false;
    };
    if stop != '.' && stop != ',' {
        return false;
    }
    let digits = &text[..text.len() - stop.len_utf8()];
    !digits.is_empty() && digits.len() <= 2 && digits.chars().all(|ch| ch.is_ascii_digit())
}

/// OCR often reads a typewritten full stop as a comma. A paragraph never
/// ends with a comma, so a final comma after a word is a full stop.
fn end_with_period(text: &mut String) {
    let trimmed = text.trim_end();
    if trimmed.len() < 20 || !trimmed.ends_with(',') {
        return;
    }
    let before = trimmed[..trimmed.len() - 1].chars().last();
    if before.is_some_and(|c| c.is_alphanumeric() || c == ')' || c == '%') {
        let cut = trimmed.len() - 1;
        text.truncate(cut);
        text.push('.');
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn word(text: &str, x0: f64, line: u64) -> PlacedWord {
        PlacedWord {
            x0,
            x1: x0 + 10.0,
            top: 20.0,
            bottom: 30.0,
            line,
            text: text.into(),
        }
    }

    #[test]
    fn item_markers_join_the_nearest_label_in_geometric_order() {
        let words = vec![word("Science", 25.0, 1), word("12,", 0.0, 1)];
        let joined = attach_item_markers(&words);
        assert_eq!(joined.len(), 1);
        assert_eq!(joined[0].text, "12, Science");
        assert_eq!(joined[0].x0, 0.0);
        assert_eq!(joined[0].x1, 35.0);
    }

    #[test]
    fn item_markers_leave_numbers_distant_words_and_other_lines_alone() {
        let cases = [
            vec![word("1.", 0.0, 1)],
            vec![word("100.", 0.0, 1), word("Science", 20.0, 1)],
            vec![word("1.", 0.0, 1), word("100", 20.0, 1)],
            vec![word("1.", 0.0, 1), word("Science", 40.0, 1)],
            vec![word("1.", 0.0, 1), word("Science", 20.0, 2)],
            vec![word("1.", 0.0, 1), word("Science", 5.0, 1)],
            vec![
                word("1.", 0.0, 1),
                word("100", 12.0, 1),
                word("Science", 20.0, 1),
            ],
        ];
        for words in cases {
            assert_eq!(attach_item_markers(&words), words);
        }
    }
}
