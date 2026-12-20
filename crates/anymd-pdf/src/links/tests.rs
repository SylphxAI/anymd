fn render(uri: &str) -> String {
    let content = "BT /F1 14 Tf 72 700 Td (See Reference here) Tj ET";
    let objects: Vec<Vec<u8>> = vec![
        b"<< /Type /Catalog /Pages 2 0 R >>".to_vec(),
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>".to_vec(),
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Annots [6 0 R] /Resources << /Font << /F1 5 0 R >> >> >>".to_vec(),
        format!("<< /Length {} >>
stream
{content}
endstream", content.len()).into_bytes(),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".to_vec(),
        format!("<< /Type /Annot /Subtype /Link /Rect [100 697 168 713] /A << /S /URI /URI ({uri}) >> >>").into_bytes(),
    ];
    let mut out = b"%PDF-1.4\n".to_vec();
    let mut offsets = Vec::new();
    for (i, body) in objects.iter().enumerate() {
        offsets.push(out.len());
        out.extend(format!("{} 0 obj\n", i + 1).bytes());
        out.extend(body);
        out.extend(b"\nendobj\n");
    }
    let xref = out.len();
    out.extend(format!("xref\n0 {}\n0000000000 65535 f \n", objects.len() + 1).bytes());
    for offset in offsets {
        out.extend(format!("{offset:010} 00000 n \n").bytes());
    }
    out.extend(
        format!(
            "trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n",
            objects.len() + 1
        )
        .bytes(),
    );
    let doc = crate::load_document_bytes(&out).unwrap();
    crate::pdf_to_markdown(&doc, None)
        .unwrap()
        .pages
        .remove(0)
        .markdown
}

#[test]
fn uri_links_preserve_only_safe_destinations_and_only_wrap_the_label() {
    for uri in [
        "https://example.org/a",
        "http://example.org",
        "mailto:a@example.org",
    ] {
        assert_eq!(render(uri).trim(), format!("See [Reference]({uri}) here"));
    }
    for uri in ["javascript:alert(1)", "DaTa:text/html,bad"] {
        assert_eq!(render(uri).trim(), "See Reference here");
    }
}
