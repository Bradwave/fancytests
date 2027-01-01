use crate::parser::latex_ast::{scan_braced, scan_bracketed};
use crate::parser::{
    BlockKind, BlockNode, Diagnostic, DiagnosticSeverity, ScoreSummary, Utf16Mapper,
};
use std::collections::{HashMap, HashSet};

pub fn analyze_scores_and_lints(
    src: &str,
    mapper: &Utf16Mapper,
    blocks: &[BlockNode],
    initial_diags: &[Diagnostic],
) -> (ScoreSummary, Vec<Diagnostic>) {
    let mut summary = ScoreSummary::default();
    let mut diags = initial_diags.to_vec();

    // Build reverse UTF-16 -> UTF-8 byte lookup for slicing item source safely when checking \randint.
    let utf16_to_byte = build_utf16_to_byte(src);

    for block in blocks {
        if let BlockKind::Exercise {
            bonus,
            explicit_pts,
            noreduced: ex_noreduced,
            ..
        } = &block.kind
        {
            summary.exercise_count += 1;
            let mut has_items = false;
            let mut ex_full = 0.0f64;
            let mut ex_reduced = 0.0f64;

            visit_exercise_children(
                src,
                &utf16_to_byte,
                mapper,
                &block.children,
                *bonus,
                *ex_noreduced,
                &mut has_items,
                &mut ex_full,
                &mut ex_reduced,
                &mut summary,
                &mut diags,
            );

            if *bonus {
                let pts = explicit_pts.unwrap_or(ex_full);
                summary.bonus_pts += pts;
            } else if let Some(pts) = explicit_pts {
                summary.full_pts += *pts;
                if !*ex_noreduced {
                    summary.reduced_pts += *pts;
                }
            } else if has_items {
                summary.full_pts += ex_full;
                summary.reduced_pts += ex_reduced;
            }
        }
    }

    // Round floating point noise to 4 decimals
    summary.full_pts = (summary.full_pts * 10_000.0).round() / 10_000.0;
    summary.reduced_pts = (summary.reduced_pts * 10_000.0).round() / 10_000.0;
    summary.bonus_pts = (summary.bonus_pts * 10_000.0).round() / 10_000.0;

    (summary, diags)
}

#[allow(clippy::too_many_arguments)]
fn visit_exercise_children(
    src: &str,
    utf16_to_byte: &[usize],
    mapper: &Utf16Mapper,
    children: &[BlockNode],
    is_bonus: bool,
    ex_noreduced: bool,
    has_items: &mut bool,
    ex_full: &mut f64,
    ex_reduced: &mut f64,
    summary: &mut ScoreSummary,
    diags: &mut Vec<Diagnostic>,
) {
    for child in children {
        match &child.kind {
            BlockKind::Parts { .. } => {
                visit_exercise_children(
                    src,
                    utf16_to_byte,
                    mapper,
                    &child.children,
                    is_bonus,
                    ex_noreduced,
                    has_items,
                    ex_full,
                    ex_reduced,
                    summary,
                    diags,
                );
            }
            BlockKind::Item {
                pts,
                pts_raw,
                noreduced,
                ..
            } => {
                *has_items = true;
                summary.item_count += 1;
                let reduced_excluded = *noreduced || ex_noreduced;
                if !reduced_excluded && !is_bonus {
                    summary.reduced_item_count += 1;
                }

                // Check comma decimal typo e.g. pts=0,5
                if let Some(raw) = pts_raw {
                    if raw.contains(',') && pts.is_none() {
                        diags.push(Diagnostic {
                            code: "pts-comma".to_string(),
                            severity: DiagnosticSeverity::Error,
                            message: format!(
                                "Use a decimal dot in pts (e.g. pts={}) instead of a comma.",
                                raw.replace(',', ".")
                            ),
                            span: child.head_span,
                        });
                    }
                }

                if let Some(p) = pts {
                    *ex_full += *p;
                    if !reduced_excluded {
                        *ex_reduced += *p;
                    }
                }

                // Validate choices + \randint collisions inside this item
                let item_slice = slice_by_utf16(src, utf16_to_byte, child.span.start, child.span.end);
                let randints = extract_randints(item_slice);

                for sub in &child.children {
                    if matches!(sub.kind, BlockKind::Choices { .. }) {
                        summary.mcq_count += 1;
                        validate_choices(sub, &randints, mapper, diags);
                    }
                }
            }
            BlockKind::Choices { .. } => {
                summary.mcq_count += 1;
                validate_choices(child, &[], mapper, diags);
            }
            _ => {}
        }
    }
}

fn validate_choices(
    choices_node: &BlockNode,
    randints: &[(String, i64, i64)],
    _mapper: &Utf16Mapper,
    diags: &mut Vec<Diagnostic>,
) {
    let opts: Vec<_> = choices_node
        .children
        .iter()
        .filter_map(|c| match &c.kind {
            BlockKind::Choice {
                correct,
                condition,
                text_preview,
                ..
            } => Some((c, *correct, condition.as_deref(), text_preview.as_str())),
            _ => None,
        })
        .collect();

    if opts.is_empty() {
        return;
    }

    let total_correct = opts.iter().filter(|(_, c, _, _)| *c).count();
    let unconditional_correct = opts
        .iter()
        .filter(|(_, c, cond, _)| *c && cond.is_none())
        .count();

    if total_correct == 0 {
        diags.push(Diagnostic {
            code: "mcq-no-correct".to_string(),
            severity: DiagnosticSeverity::Error,
            message: "Multiple-choice block has no \\correct option.".to_string(),
            span: choices_node.head_span,
        });
    } else if unconditional_correct > 1 {
        diags.push(Diagnostic {
            code: "mcq-multiple-correct".to_string(),
            severity: DiagnosticSeverity::Error,
            message: format!(
                "Multiple-choice block has {unconditional_correct} unconditional \\correct options."
            ),
            span: choices_node.head_span,
        });
    }

    // Static exact-string duplicates
    let mut seen = HashSet::new();
    for (node, _, _, text) in &opts {
        let norm = normalize_choice_text(text);
        if !norm.is_empty() && !seen.insert(norm) {
            diags.push(Diagnostic {
                code: "mcq-duplicate-choice".to_string(),
                severity: DiagnosticSeverity::Warning,
                message: format!("Duplicate multiple-choice option: {text}"),
                span: node.span,
            });
        }
    }

    // Dynamic \randint domain collision check (for 1 or 2 variables, capped safely at 200 states)
    if !randints.is_empty() {
        check_randint_collisions(choices_node, &opts, randints, diags);
    }
}

fn normalize_choice_text(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn extract_randints(tex: &str) -> Vec<(String, i64, i64)> {
    let mut out = Vec::new();
    let mut pos = 0;
    while let Some(found) = tex[pos..].find("\\randint") {
        let abs = pos + found + 8;
        let bytes = tex.as_bytes();
        let mut cur = abs;
        while cur < bytes.len() && bytes[cur].is_ascii_whitespace() {
            cur += 1;
        }
        let var_name = if cur < bytes.len() && bytes[cur] == b'[' {
            if let Some(end_opt) = scan_bracketed(tex, cur) {
                let n = tex[cur + 1..end_opt - 1].trim().to_string();
                cur = end_opt;
                n
            } else {
                pos = abs;
                continue;
            }
        } else {
            "last".to_string()
        };

        while cur < bytes.len() && bytes[cur].is_ascii_whitespace() {
            cur += 1;
        }
        let min_end = match scan_braced(tex, cur) {
            Some(e) => e,
            None => {
                pos = abs;
                continue;
            }
        };
        let min_val = tex[cur + 1..min_end - 1].trim().parse::<i64>();
        cur = min_end;
        while cur < bytes.len() && bytes[cur].is_ascii_whitespace() {
            cur += 1;
        }
        let max_end = match scan_braced(tex, cur) {
            Some(e) => e,
            None => {
                pos = abs;
                continue;
            }
        };
        let max_val = tex[cur + 1..max_end - 1].trim().parse::<i64>();

        if let (Ok(lo), Ok(hi)) = (min_val, max_val) {
            let (lo, hi) = if lo <= hi { (lo, hi) } else { (hi, lo) };
            out.push((var_name, lo, hi));
        }
        pos = max_end;
    }
    out
}

fn check_randint_collisions(
    choices_node: &BlockNode,
    opts: &[(&BlockNode, bool, Option<&str>, &str)],
    randints: &[(String, i64, i64)],
    diags: &mut Vec<Diagnostic>,
) {
    // Only test when choices actually use \useval or \inteval or \fpeval
    if !opts
        .iter()
        .any(|(_, _, _, t)| t.contains("\\useval") || t.contains("\\inteval") || t.contains("\\fpeval"))
    {
        return;
    }

    // Build cartesian product capped at 200 assignments
    let mut assignments: Vec<HashMap<String, f64>> = vec![HashMap::new()];
    for (name, lo, hi) in randints {
        let range_len = (hi - lo + 1).max(0) as usize;
        if range_len == 0 || assignments.len().saturating_mul(range_len) > 200 {
            return;
        }
        let mut next = Vec::with_capacity(assignments.len() * range_len);
        for env in &assignments {
            for v in *lo..=*hi {
                let mut e = env.clone();
                e.insert(name.clone(), v as f64);
                next.push(e);
            }
        }
        assignments = next;
    }

    for env in &assignments {
        let mut evaluated: HashMap<String, usize> = HashMap::new();
        for (idx, (_, _, _, text)) in opts.iter().enumerate() {
            let rendered = evaluate_choice_template(text, env);
            if let Some(&prev_idx) = evaluated.get(&rendered) {
                let assign_str = env
                    .iter()
                    .map(|(k, v)| format!("{k}={}", *v as i64))
                    .collect::<Vec<_>>()
                    .join(", ");
                diags.push(Diagnostic {
                    code: "randint-collision".to_string(),
                    severity: DiagnosticSeverity::Warning,
                    message: format!(
                        "Duplicate choices when {assign_str}: options {} and {} both evaluate to '{}'.",
                        prev_idx + 1,
                        idx + 1,
                        rendered
                    ),
                    span: choices_node.head_span,
                });
                return; // Report first colliding assignment to avoid noise
            }
            evaluated.insert(rendered, idx);
        }
    }
}

fn evaluate_choice_template(text: &str, env: &HashMap<String, f64>) -> String {
    // First substitute \useval{name}
    let mut s = substitute_useval(text, env);

    // Then evaluate \inteval{...} and \fpeval{...}
    for macro_name in ["\\inteval", "\\fpeval"] {
        loop {
            let Some(pos) = s.find(macro_name) else {
                break;
            };
            let arg_start = pos + macro_name.len();
            let rest = &s[arg_start..];
            let trimmed_offset = rest.len() - rest.trim_start().len();
            let brace_pos = arg_start + trimmed_offset;
            let Some(end_brace) = scan_braced(&s, brace_pos) else {
                break;
            };
            let expr = &s[brace_pos + 1..end_brace - 1];
            let replaced = match eval_math_expr(expr) {
                Some(val) => format_number(val),
                None => break,
            };
            s.replace_range(pos..end_brace, &replaced);
        }
    }

    normalize_choice_text(&s)
}

fn substitute_useval(text: &str, env: &HashMap<String, f64>) -> String {
    let mut s = text.to_string();
    let mut search_from = 0;
    while let Some(rel) = s[search_from..].find("\\useval") {
        let pos = search_from + rel;
        let arg_start = pos + 7;
        let rest = &s[arg_start..];
        let trimmed_offset = rest.len() - rest.trim_start().len();
        let brace_pos = arg_start + trimmed_offset;
        if let Some(end_brace) = scan_braced(&s, brace_pos) {
            let name = s[brace_pos + 1..end_brace - 1].trim();
            if let Some(&val) = env.get(name) {
                let rep = format_number(val);
                s.replace_range(pos..end_brace, &rep);
                search_from = pos + rep.len();
                continue;
            }
        }
        search_from = arg_start;
    }
    s
}

fn format_number(val: f64) -> String {
    if (val - val.round()).abs() < 1e-9 {
        format!("{}", val.round() as i64)
    } else {
        let rounded = (val * 1_000_000.0).round() / 1_000_000.0;
        format!("{rounded}")
    }
}

/// Tiny recursive-descent evaluator for LaTeX `\inteval` / `\fpeval` expressions (`+ - * / ^ ( )`).
fn eval_math_expr(expr: &str) -> Option<f64> {
    let mut p = ExprParser {
        bytes: expr.as_bytes(),
        pos: 0,
    };
    let val = p.parse_add()?;
    p.skip_ws();
    if p.pos == p.bytes.len() && val.is_finite() {
        Some(val)
    } else {
        None
    }
}

struct ExprParser<'a> {
    bytes: &'a [u8],
    pos: usize,
}

impl<'a> ExprParser<'a> {
    fn skip_ws(&mut self) {
        while self.pos < self.bytes.len() && self.bytes[self.pos].is_ascii_whitespace() {
            self.pos += 1;
        }
    }

    fn parse_add(&mut self) -> Option<f64> {
        let mut lhs = self.parse_mul()?;
        loop {
            self.skip_ws();
            if self.pos >= self.bytes.len() {
                break;
            }
            match self.bytes[self.pos] {
                b'+' => {
                    self.pos += 1;
                    lhs += self.parse_mul()?;
                }
                b'-' => {
                    self.pos += 1;
                    lhs -= self.parse_mul()?;
                }
                _ => break,
            }
        }
        Some(lhs)
    }

    fn parse_mul(&mut self) -> Option<f64> {
        let mut lhs = self.parse_unary()?;
        loop {
            self.skip_ws();
            if self.pos >= self.bytes.len() {
                break;
            }
            match self.bytes[self.pos] {
                b'*' => {
                    self.pos += 1;
                    lhs *= self.parse_unary()?;
                }
                b'/' => {
                    self.pos += 1;
                    let rhs = self.parse_unary()?;
                    if rhs.abs() < 1e-12 {
                        return None;
                    }
                    lhs /= rhs;
                }
                _ => break,
            }
        }
        Some(lhs)
    }

    fn parse_unary(&mut self) -> Option<f64> {
        self.skip_ws();
        if self.pos < self.bytes.len() && self.bytes[self.pos] == b'-' {
            self.pos += 1;
            return Some(-self.parse_unary()?);
        }
        if self.pos < self.bytes.len() && self.bytes[self.pos] == b'+' {
            self.pos += 1;
            return self.parse_unary();
        }
        self.parse_pow()
    }

    fn parse_pow(&mut self) -> Option<f64> {
        let base = self.parse_primary()?;
        self.skip_ws();
        if self.pos < self.bytes.len() && self.bytes[self.pos] == b'^' {
            self.pos += 1;
            let exp = self.parse_unary()?;
            return Some(base.powf(exp));
        }
        Some(base)
    }

    fn parse_primary(&mut self) -> Option<f64> {
        self.skip_ws();
        if self.pos >= self.bytes.len() {
            return None;
        }
        if self.bytes[self.pos] == b'(' {
            self.pos += 1;
            let v = self.parse_add()?;
            self.skip_ws();
            if self.pos < self.bytes.len() && self.bytes[self.pos] == b')' {
                self.pos += 1;
                return Some(v);
            }
            return None;
        }
        // Function call e.g. abs(...), sqrt(...), round(...)
        if self.bytes[self.pos].is_ascii_alphabetic() {
            let start = self.pos;
            while self.pos < self.bytes.len() && self.bytes[self.pos].is_ascii_alphabetic() {
                self.pos += 1;
            }
            let ident = std::str::from_utf8(&self.bytes[start..self.pos]).ok()?;
            self.skip_ws();
            if self.pos < self.bytes.len() && self.bytes[self.pos] == b'(' {
                self.pos += 1;
                let arg = self.parse_add()?;
                self.skip_ws();
                // Optional 2nd arg for round(x, n)
                let arg2 = if self.pos < self.bytes.len() && self.bytes[self.pos] == b',' {
                    self.pos += 1;
                    Some(self.parse_add()?)
                } else {
                    None
                };
                self.skip_ws();
                if self.pos < self.bytes.len() && self.bytes[self.pos] == b')' {
                    self.pos += 1;
                    return match ident {
                        "abs" => Some(arg.abs()),
                        "sqrt" => Some(arg.sqrt()),
                        "floor" => Some(arg.floor()),
                        "ceil" => Some(arg.ceil()),
                        "trunc" | "int" => Some(arg.trunc()),
                        "round" => {
                            let d = arg2.unwrap_or(0.0).round() as i32;
                            let factor = 10f64.powi(d);
                            Some((arg * factor).round() / factor)
                        }
                        _ => None,
                    };
                }
            }
            return None;
        }

        // Number literal
        let start = self.pos;
        while self.pos < self.bytes.len()
            && (self.bytes[self.pos].is_ascii_digit() || self.bytes[self.pos] == b'.')
        {
            self.pos += 1;
        }
        if self.pos == start {
            return None;
        }
        std::str::from_utf8(&self.bytes[start..self.pos])
            .ok()?
            .parse::<f64>()
            .ok()
    }
}

fn build_utf16_to_byte(src: &str) -> Vec<usize> {
    let mut map = Vec::with_capacity(src.len() + 1);
    for (byte_idx, ch) in src.char_indices() {
        for _ in 0..ch.len_utf16() {
            map.push(byte_idx);
        }
    }
    map.push(src.len());
    map
}

fn slice_by_utf16<'a>(src: &'a str, utf16_to_byte: &[usize], start: usize, end: usize) -> &'a str {
    let b_start = *utf16_to_byte.get(start).unwrap_or(&src.len());
    let b_end = *utf16_to_byte.get(end).unwrap_or(&src.len());
    let s = b_start.min(b_end).min(src.len());
    let e = b_end.max(b_start).min(src.len());
    &src[s..e]
}
