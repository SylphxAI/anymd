//! External URI annotations in PDF page coordinates.
use crate::rows::Segment;
use pdf_extract::{Document, Object, ObjectId};

pub(crate) struct Link {
    rect: [f64; 4],
    url: String,
}

pub(crate) fn parse(doc: &Document, item: &Object) -> Option<Link> {
    let annot = doc.dereference(item).ok()?.1.as_dict().ok()?;
    if annot.get(b"Subtype").ok()?.as_name().ok()? != b"Link" {
        return None;
    }
    let action = annot.get_deref(b"A", doc).ok()?.as_dict().ok()?;
    if action.get(b"S").ok()?.as_name().ok()? != b"URI" {
        return None;
    }
    let bytes = action.get_deref(b"URI", doc).ok()?.as_str().ok()?;
    if bytes.len() > 8192 {
        return None;
    }
    let uri = std::str::from_utf8(bytes).ok()?;
    let (scheme, rest) = uri.split_once(':')?;
    let allowed = match scheme.to_ascii_lowercase().as_str() {
        "http" | "https" => rest.starts_with("//") && rest.len() > 2,
        "mailto" => !rest.is_empty(),
        _ => false,
    };
    if !allowed || uri.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return None;
    }
    let coords = annot.get_deref(b"Rect", doc).ok()?.as_array().ok()?;
    if coords.len() != 4 {
        return None;
    }
    let mut rect = [0.; 4];
    for (out, coord) in rect.iter_mut().zip(coords) {
        *out = f64::from(doc.dereference(coord).ok()?.1.as_float().ok()?);
    }
    let url = uri
        .replace('\\', "%5C")
        .replace('(', "%28")
        .replace(')', "%29")
        .replace('<', "%3C")
        .replace('>', "%3E");
    Some(Link { rect, url })
}

pub(crate) fn on_page(doc: &Document, id: ObjectId) -> Vec<Link> {
    let Ok(items) = doc
        .get_dictionary(id)
        .and_then(|page| page.get_deref(b"Annots", doc))
        .and_then(Object::as_array)
    else {
        return Vec::new();
    };
    items
        .iter()
        .take(4096)
        .filter_map(|item| parse(doc, item))
        .collect()
}

/// Group consecutive words under the same annotation, leaving surrounding text alone.
pub(crate) fn apply(links: &[Link], segments: &mut [Segment]) {
    if links.is_empty() {
        return;
    }
    for segment in segments {
        let y = segment.base + segment.size * 0.3;

        let mut changed = false;
        let targets = segment
            .words
            .iter()
            .map(|word| {
                let x = (word.x0 + word.x1) * 0.5;
                links
                    .iter()
                    .find(|link| {
                        let [a, b, c, d] = link.rect;
                        a.min(c) <= x && x <= a.max(c) && b.min(d) <= y && y <= b.max(d)
                    })
                    .map(|link| link.url.as_str())
            })
            .collect::<Vec<_>>();
        for (i, word) in segment.words.iter_mut().enumerate() {
            let Some(url) = targets[i] else { continue };
            changed = true;
            word.text = word
                .text
                .replace('\\', "\\\\")
                .replace('[', "\\[")
                .replace(']', "\\]");
            if i == 0 || targets[i - 1] != Some(url) {
                word.text.insert(0, '[');
            }
            if targets.get(i + 1) != Some(&Some(url)) {
                word.text.push_str(&format!("]({url})"));
            }
        }
        if changed {
            segment.text = segment
                .words
                .iter()
                .map(|w| w.text.as_str())
                .collect::<Vec<_>>()
                .join(" ");
        }
    }
}
#[cfg(test)]
mod tests;
