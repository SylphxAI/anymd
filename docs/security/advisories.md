# Published security advisories

Checked against the [repository advisories](https://github.com/SylphxAI/anymd/security/advisories) on 2026-12-22. Use the GHSA identifier even when no CVE is listed.

## Restricting local files

Configure `--allow-dir` or `MCP_PDF_ALLOWED_DIRS` as described in the
[security guide](../guide/security.md). Without a configured directory list,
local access is unrestricted by default. With a list, `pdf_compare` checks
both inputs and refuses the comparison if either lies outside the allowed
roots. The comparison fix shipped in 8.5.5. For media files, the later 8.5.10
fix also confines subtitle sidecars. Use a current release rather than treating
an earlier fix as covering every file access path.

## Canonical records

Versions are package-specific. Each row gives the published affected range
and patch for that package, not a range for every distribution.

| Advisory | Scope | Package | Affected | Patch |
| --- | --- | --- | --- | --- |
| [GHSA-8xpx-j7h9-4fpf](https://github.com/SylphxAI/anymd/security/advisories/GHSA-8xpx-j7h9-4fpf) | EPUB output limits | npm `@sylphx/anymd` | `<= 8.5.9` | `8.5.10` |
| [GHSA-8xpx-j7h9-4fpf](https://github.com/SylphxAI/anymd/security/advisories/GHSA-8xpx-j7h9-4fpf) | EPUB output limits | rust `anymd-formats` | `<= 8.5.9` | `8.5.10` |
| [GHSA-q9m2-7wwm-j3f5](https://github.com/SylphxAI/anymd/security/advisories/GHSA-q9m2-7wwm-j3f5) | Subtitle file confinement | npm `@sylphx/anymd` | `>= 7.0.0, <= 8.5.9` | `8.5.10` |
| [GHSA-q9m2-7wwm-j3f5](https://github.com/SylphxAI/anymd/security/advisories/GHSA-q9m2-7wwm-j3f5) | Subtitle file confinement | rust `anymd-formats` | `<= 8.5.9` | `8.5.10` |
| [GHSA-xrc8-gj3q-m8vm](https://github.com/SylphxAI/anymd/security/advisories/GHSA-xrc8-gj3q-m8vm) | PDF comparison confinement | npm `@sylphx/anymd` | `>= 7.0.0, <= 8.5.4` | `8.5.5` |
| [GHSA-xrc8-gj3q-m8vm](https://github.com/SylphxAI/anymd/security/advisories/GHSA-xrc8-gj3q-m8vm) | PDF comparison confinement | npm `@sylphx/citra` | `>= 5.0.4, <= 8.5.4` | `8.5.5` |
| [GHSA-xrc8-gj3q-m8vm](https://github.com/SylphxAI/anymd/security/advisories/GHSA-xrc8-gj3q-m8vm) | PDF comparison confinement | npm `@sylphx/pdf-reader-mcp` | `>= 7.0.0, <= 8.5.4` | `8.5.5` |
| [GHSA-5r2f-7788-qp8v](https://github.com/SylphxAI/anymd/security/advisories/GHSA-5r2f-7788-qp8v) | DNS rebinding | npm `@sylphx/pdf-reader-mcp` | `>= 3.1.2, <= 3.1.4` | `3.2.0` |
| [GHSA-qr3f-g5wf-225w](https://github.com/SylphxAI/anymd/security/advisories/GHSA-qr3f-g5wf-225w) | Rust filesystem confinement | npm `@sylphx/citra` | `>= 4.0.0, < 5.0.2` | `5.0.2` |
| [GHSA-qr3f-g5wf-225w](https://github.com/SylphxAI/anymd/security/advisories/GHSA-qr3f-g5wf-225w) | Rust filesystem confinement | npm `@sylphx/pdf-reader-mcp` | `>= 4.0.0, <= 4.1.3` | `8.0.0` |
| [GHSA-f3xw-ff5r-rj7c](https://github.com/SylphxAI/anymd/security/advisories/GHSA-f3xw-ff5r-rj7c) | IPv6 address filtering | npm `@sylphx/pdf-reader-mcp` | `<= 3.0.14` | `3.0.15` |
| [GHSA-q344-5v34-gm84](https://github.com/SylphxAI/anymd/security/advisories/GHSA-q344-5v34-gm84) (CVE-2026-62264) | HTTP authentication | npm `@sylphx/pdf-reader-mcp` | `>= 2.2.0, < 3.0.1` | `3.0.1` |
| [GHSA-34gp-w56h-r2mv](https://github.com/SylphxAI/anymd/security/advisories/GHSA-34gp-w56h-r2mv) (CVE-2026-75519) | URL source confinement | npm `@sylphlab/pdf-reader-mcp` | `< 2.4.1` | `2.4.1` |
| [GHSA-34gp-w56h-r2mv](https://github.com/SylphxAI/anymd/security/advisories/GHSA-34gp-w56h-r2mv) (CVE-2026-75519) | URL source confinement | npm `@sylphx/pdf-reader-mcp` | `< 2.4.1` | `2.4.1` |

## Published duplicates

These records remain public for reference. Count each pair once and use the
canonical record for package coverage and upgrade guidance.

- PDF comparison: [GHSA-f8xf-6vpc-6hpj](https://github.com/SylphxAI/anymd/security/advisories/GHSA-f8xf-6vpc-6hpj) duplicates [GHSA-xrc8-gj3q-m8vm](https://github.com/SylphxAI/anymd/security/advisories/GHSA-xrc8-gj3q-m8vm).
- DNS rebinding: [GHSA-rgg9-pwc3-jg39](https://github.com/SylphxAI/anymd/security/advisories/GHSA-rgg9-pwc3-jg39) identifies the same defect as [GHSA-5r2f-7788-qp8v](https://github.com/SylphxAI/anymd/security/advisories/GHSA-5r2f-7788-qp8v).
