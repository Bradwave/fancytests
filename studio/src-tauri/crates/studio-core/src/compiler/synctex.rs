use flate2::read::GzDecoder;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::File;
use std::io::Read;
use std::path::{Path, PathBuf};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum SyncTexError {
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("SyncTeX file not found: {0}")]
    NotFound(PathBuf),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncTexPdfTarget {
    pub page: u32,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncTexSourceTarget {
    pub file: String,
    pub line: u32,
}

#[derive(Debug, Clone)]
struct SyncBox {
    tag: u32,
    line: u32,
    page: u32,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

/// Pure-Rust SyncTeX parser (handles both `.synctex.gz` and uncompressed `.synctex`).
#[derive(Debug, Default)]
pub struct SyncTexIndex {
    inputs: HashMap<u32, String>,
    boxes: Vec<SyncBox>,
}

impl SyncTexIndex {
    pub fn load(path: &Path) -> Result<Self, SyncTexError> {
        if !path.is_file() {
            return Err(SyncTexError::NotFound(path.to_path_buf()));
        }
        let mut content = String::new();
        let file = File::open(path)?;
        if path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.eq_ignore_ascii_case("gz"))
            .unwrap_or(false)
        {
            let mut gz = GzDecoder::new(file);
            gz.read_to_string(&mut content)?;
        } else {
            let mut f = file;
            f.read_to_string(&mut content)?;
        }
        Ok(Self::parse(&content))
    }

    pub fn parse(raw: &str) -> Self {
        let mut idx = Self::default();
        let mut unit: f64 = 1.0;
        let mut magnification: f64 = 1000.0;
        let mut current_page: u32 = 0;

        for line in raw.lines() {
            let line = line.trim_end_matches('\r');
            if let Some(rest) = line.strip_prefix("Input:") {
                if let Some((tag_str, path_str)) = rest.split_once(':') {
                    if let Ok(tag) = tag_str.parse::<u32>() {
                        idx.inputs.insert(tag, path_str.trim().to_string());
                    }
                }
            } else if let Some(rest) = line.strip_prefix("Unit:") {
                if let Ok(u) = rest.trim().parse::<f64>() {
                    if u > 0.0 {
                        unit = u;
                    }
                }
            } else if let Some(rest) = line.strip_prefix("Magnification:") {
                if let Ok(m) = rest.trim().parse::<f64>() {
                    if m > 0.0 {
                        magnification = m;
                    }
                }
            } else if let Some(rest) = line.strip_prefix('{') {
                if let Ok(p) = rest.trim().parse::<u32>() {
                    current_page = p;
                }
            } else if current_page > 0 {
                // Scale factor from TeX scaled points to PDF points (bp ≈ 72/72.27 pt)
                let scale = (unit * magnification / 1000.0) / 65536.0 * (72.0 / 72.27);
                if let Some(b) = parse_synctex_record(line, current_page, scale) {
                    idx.boxes.push(b);
                }
            }
        }
        idx
    }

    /// Forward search: find the closest PDF highlight box for `(source_file, line)`.
    pub fn forward(&self, source_file: &str, target_line: u32) -> Option<SyncTexPdfTarget> {
        let needle_name = Path::new(source_file)
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or(source_file);
        let matching_tags: Vec<u32> = self
            .inputs
            .iter()
            .filter(|(_, p)| {
                p.ends_with(source_file)
                    || Path::new(p.as_str())
                        .file_name()
                        .and_then(|n| n.to_str())
                        == Some(needle_name)
            })
            .map(|(t, _)| *t)
            .collect();

        if matching_tags.is_empty() {
            return None;
        }

        let best = self
            .boxes
            .iter()
            .filter(|b| matching_tags.contains(&b.tag))
            .min_by_key(|b| (b.line as i64 - target_line as i64).unsigned_abs())?;

        Some(SyncTexPdfTarget {
            page: best.page,
            x: best.x,
            y: best.y,
            width: best.width.max(40.0),
            height: best.height.max(14.0),
        })
    }

    /// Inverse search: find the closest source `(file, line)` for a click at `(page, pdf_x, pdf_y)`.
    pub fn inverse(&self, page: u32, pdf_x: f64, pdf_y: f64) -> Option<SyncTexSourceTarget> {
        let best = self
            .boxes
            .iter()
            .filter(|b| b.page == page)
            .min_by(|a, b| {
                let da = dist_sq_to_box(pdf_x, pdf_y, a);
                let db = dist_sq_to_box(pdf_x, pdf_y, b);
                da.partial_cmp(&db).unwrap_or(std::cmp::Ordering::Equal)
            })?;
        let file = self.inputs.get(&best.tag)?.clone();
        Some(SyncTexSourceTarget {
            file,
            line: best.line,
        })
    }
}

fn dist_sq_to_box(px: f64, py: f64, b: &SyncBox) -> f64 {
    let cx = px.clamp(b.x, b.x + b.width.max(1.0));
    let top = (b.y - b.height.max(10.0)).max(0.0);
    let cy = py.clamp(top, b.y);
    let dx = px - cx;
    let dy = py - cy;
    // Weight vertical proximity more strongly so clicking anywhere on a line hits that line
    dx * dx * 0.25 + dy * dy
}

fn parse_synctex_record(line: &str, page: u32, scale: f64) -> Option<SyncBox> {
    let first = line.as_bytes().first().copied()?;
    if !matches!(first, b'[' | b'(' | b'h' | b'v' | b'x' | b'k' | b'$') {
        return None;
    }
    let rest = &line[1..];
    let mut parts = rest.split(':');
    let tag_line = parts.next()?;
    let coords = parts.next()?;
    let dims = parts.next();

    let (tag_s, line_s) = tag_line.split_once(',')?;
    let tag: u32 = tag_s.parse().ok()?;
    let line_no: u32 = line_s.split(',').next()?.parse().ok()?;
    if line_no == 0 {
        return None;
    }

    let (h_s, v_s) = coords.split_once(',')?;
    let h: f64 = h_s.parse().ok()?;
    let v: f64 = v_s.parse().ok()?;

    let (w, ht) = if let Some(d) = dims {
        let mut dp = d.split(',');
        let w_val: f64 = dp.next().and_then(|s| s.parse().ok()).unwrap_or(0.0);
        let h_val: f64 = dp.next().and_then(|s| s.parse().ok()).unwrap_or(0.0);
        (w_val.abs() * scale, h_val.abs() * scale)
    } else {
        (0.0, 0.0)
    };

    Some(SyncBox {
        tag,
        line: line_no,
        page,
        x: h * scale,
        y: v * scale,
        width: w,
        height: ht,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use flate2::write::GzEncoder;
    use flate2::Compression;
    use std::io::Write;

    #[test]
    fn synctex_parses_gzipped_file_and_performs_bidirectional_lookup() {
        let sample = "\
SyncTeX Version:1
Input:1:/school/verifiche/fisica.tex
Unit:1
Magnification:1000
{1
(1,14:4736286,9472573:26214400,786432,0
(1,28:4736286,18945146:26214400,786432,0
}
";
        let tmp = std::env::temp_dir().join(format!("ft-synctex-{}.synctex.gz", std::process::id()));
        {
            let f = File::create(&tmp).unwrap();
            let mut enc = GzEncoder::new(f, Compression::default());
            enc.write_all(sample.as_bytes()).unwrap();
            enc.finish().unwrap();
        }

        let idx = SyncTexIndex::load(&tmp).unwrap();
        let fwd = idx.forward("/school/verifiche/fisica.tex", 28).unwrap();
        assert_eq!(fwd.page, 1);
        assert!(fwd.y > 250.0 && fwd.y < 320.0);

        let inv = idx.inverse(1, fwd.x + 10.0, fwd.y - 2.0).unwrap();
        assert_eq!(inv.line, 28);
        assert!(inv.file.ends_with("fisica.tex"));

        let _ = std::fs::remove_file(&tmp);
    }
}
