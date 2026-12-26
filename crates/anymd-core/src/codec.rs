//! Zero-dependency lowercase hex and RFC 4648 Base64/Base64URL codecs replacing
//! the `hex` and `base64` crates across the `anymd` workspace.

const HEX: &[u8; 16] = b"0123456789abcdef";
const B64_STD: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64_URL: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

/// Lowercase hexadecimal encoding.
pub fn hex_encode(bytes: impl AsRef<[u8]>) -> String {
    let bytes = bytes.as_ref();
    let mut out = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

/// RFC 4648 standard Base64 encoding with `=` padding.
pub fn b64_encode(bytes: impl AsRef<[u8]>) -> String {
    b64_encode_with(bytes.as_ref(), B64_STD, true)
}

/// RFC 4648 URL-safe Base64 encoding without padding.
pub fn b64url_encode_nopad(bytes: impl AsRef<[u8]>) -> String {
    b64_encode_with(bytes.as_ref(), B64_URL, false)
}

/// Strict RFC 4648 standard Base64 decoding (requires `=` padding).
pub fn b64_decode(input: &str) -> Result<Vec<u8>, &'static str> {
    let raw = input.as_bytes();
    if !raw.len().is_multiple_of(4) {
        return Err("invalid base64 length");
    }
    let mut out = Vec::with_capacity(raw.len() / 4 * 3);
    for chunk in raw.as_chunks::<4>().0 {
        let a = b64_std_val(chunk[0]).ok_or("invalid base64 byte")?;
        let b = b64_std_val(chunk[1]).ok_or("invalid base64 byte")?;
        out.push((a << 2) | (b >> 4));
        match (chunk[2], chunk[3]) {
            (b'=', b'=') => {
                if b & 0x0f != 0 {
                    return Err("non-canonical base64 padding");
                }
            }
            (c_byte, b'=') => {
                let c = b64_std_val(c_byte).ok_or("invalid base64 byte")?;
                if c & 0x03 != 0 {
                    return Err("non-canonical base64 padding");
                }
                out.push(((b & 0x0f) << 4) | (c >> 2));
            }
            (b'=', _) => return Err("invalid base64 padding"),
            (c_byte, d_byte) => {
                let c = b64_std_val(c_byte).ok_or("invalid base64 byte")?;
                let d = b64_std_val(d_byte).ok_or("invalid base64 byte")?;
                out.push(((b & 0x0f) << 4) | (c >> 2));
                out.push(((c & 0x03) << 6) | d);
            }
        }
    }
    Ok(out)
}

/// Strict RFC 4648 URL-safe Base64 decoding without padding.
pub fn b64url_decode_nopad(input: &str) -> Result<Vec<u8>, &'static str> {
    let bytes = input.as_bytes();
    if bytes.len() % 4 == 1 {
        return Err("invalid base64url length");
    }
    let mut out = Vec::with_capacity(bytes.len() * 3 / 4);
    let mut i = 0;
    while i < bytes.len() {
        let rem = bytes.len() - i;
        let a = b64_url_val(bytes[i]).ok_or("invalid base64url byte")?;
        let b = b64_url_val(bytes[i + 1]).ok_or("invalid base64url byte")?;
        out.push((a << 2) | (b >> 4));
        if rem == 2 {
            if b & 0x0f != 0 {
                return Err("non-canonical base64url padding");
            }
            break;
        }
        let c = b64_url_val(bytes[i + 2]).ok_or("invalid base64url byte")?;
        out.push(((b & 0x0f) << 4) | (c >> 2));
        if rem == 3 {
            if c & 0x03 != 0 {
                return Err("non-canonical base64url padding");
            }
            break;
        }
        let d = b64_url_val(bytes[i + 3]).ok_or("invalid base64url byte")?;
        out.push(((c & 0x03) << 6) | d);
        i += 4;
    }
    Ok(out)
}

fn b64_encode_with(bytes: &[u8], alphabet: &[u8; 64], pad: bool) -> String {
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0];
        let b1 = chunk.get(1).copied().unwrap_or(0);
        let b2 = chunk.get(2).copied().unwrap_or(0);
        out.push(alphabet[(b0 >> 2) as usize] as char);
        out.push(alphabet[(((b0 & 0x03) << 4) | (b1 >> 4)) as usize] as char);
        if chunk.len() > 1 {
            out.push(alphabet[(((b1 & 0x0f) << 2) | (b2 >> 6)) as usize] as char);
        } else if pad {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(alphabet[(b2 & 0x3f) as usize] as char);
        } else if pad {
            out.push('=');
        }
    }
    out
}

fn b64_std_val(c: u8) -> Option<u8> {
    match c {
        b'A'..=b'Z' => Some(c - b'A'),
        b'a'..=b'z' => Some(c - b'a' + 26),
        b'0'..=b'9' => Some(c - b'0' + 52),
        b'+' => Some(62),
        b'/' => Some(63),
        _ => None,
    }
}

fn b64_url_val(c: u8) -> Option<u8> {
    match c {
        b'A'..=b'Z' => Some(c - b'A'),
        b'a'..=b'z' => Some(c - b'a' + 26),
        b'0'..=b'9' => Some(c - b'0' + 52),
        b'-' => Some(62),
        b'_' => Some(63),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rfc4648_vectors_and_canonical_rejects() {
        assert_eq!(hex_encode([0x00, 0x0f, 0xa5, 0xff]), "000fa5ff");
        for (raw, std_b64, url_b64) in [
            ("", "", ""),
            ("f", "Zg==", "Zg"),
            ("fo", "Zm8=", "Zm8"),
            ("foo", "Zm9v", "Zm9v"),
            ("foobar", "Zm9vYmFy", "Zm9vYmFy"),
        ] {
            assert_eq!(b64_encode(raw), std_b64);
            assert_eq!(b64_decode(std_b64).unwrap(), raw.as_bytes());
            assert_eq!(b64url_encode_nopad(raw), url_b64);
            assert_eq!(b64url_decode_nopad(url_b64).unwrap(), raw.as_bytes());
        }
        assert!(b64_decode("Zh==").is_err());
        assert!(b64_decode("Zm9=").is_err());
        assert!(b64_decode("Zm=v").is_err());
        assert!(b64url_decode_nopad("Zh").is_err());
        assert!(b64url_decode_nopad("a").is_err());
    }
}
