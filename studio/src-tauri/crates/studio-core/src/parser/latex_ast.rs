use crate::parser::{
    BlockKind, BlockNode, Diagnostic, DiagnosticSeverity, FigureKind, Span, TestSetupMeta,
    Utf16Mapper,
};
use std::collections::HashMap;

pub struct ParsedStructure {
    pub preamble_span: Option<Span>,
    pub preamble_byte_end: Option<usize>,
    pub setup: TestSetupMeta,
    pub blocks: Vec<BlockNode>,
    pub raw_diagnostics: Vec<Diagnostic>,
}

/// Skip a balanced `{...}` group starting at `bytes[pos] == b'{'`. Returns index *after* closing `}`.
pub fn scan_braced(src: &str, start: usize) -> Option<usize> {
    let bytes = src.as_bytes();
    if start >= bytes.len() || bytes[start] != b'{' {
        return None;
    }
    let mut i = start;
    let mut depth = 0usize;
    while i < bytes.len() {
        match bytes[i] {
            b'\\' => {
                i += 2;
                continue;
            }
            b'%' => {
                while i < bytes.len() && bytes[i] != b'\n' {
                    i += 1;
                }
            }
            b'{' => depth += 1,
            b'}' => {
                depth = depth.saturating_sub(1);
                if depth == 0 {
                    return Some(i + 1);
                }
            }
            _ => {}
        }
        i += 1;
    }
    None
}

/// Skip a balanced `[...]` optional argument starting at `bytes[pos] == b'['`, respecting nested `{...}`.
pub fn scan_bracketed(src: &str, start: usize) -> Option<usize> {
    let bytes = src.as_bytes();
    if start >= bytes.len() || bytes[start] != b'[' {
        return None;
    }
    let mut i = start + 1;
    let mut brace_depth = 0usize;
    let mut bracket_depth = 1usize;
    while i < bytes.len() {
        match bytes[i] {
            b'\\' => {
                i += 2;
                continue;
            }
            b'%' => {
                while i < bytes.len() && bytes[i] != b'\n' {
                    i += 1;
                }
            }
            b'{' => brace_depth += 1,
            b'}' => brace_depth = brace_depth.saturating_sub(1),
            b'[' if brace_depth == 0 => bracket_depth += 1,
            b']' if brace_depth == 0 => {
                bracket_depth -= 1;
                if bracket_depth == 0 {
                    return Some(i + 1);
                }
            }
            _ => {}
        }
        i += 1;
    }
    None
}

fn skip_ws_and_comments(src: &str, mut pos: usize) -> usize {
    let bytes = src.as_bytes();
    while pos < bytes.len() {
        match bytes[pos] {
            b' ' | b'\t' | b'\r' | b'\n' => pos += 1,
            b'%' => {
                while pos < bytes.len() && bytes[pos] != b'\n' {
                    pos += 1;
                }
            }
            _ => break,
        }
    }
    pos
}

/// Parse LaTeX key-value lists like `pts=1.5, diff=2, noreduced, figure={...}, title={A, B}`.
/// Also tracks raw byte spans relative to `inner` for values.
pub fn parse_kv_list(inner: &str) -> Vec<(String, Option<String>, usize, usize)> {
    let mut result = Vec::new();
    let bytes = inner.as_bytes();
    let mut i = 0usize;
    let mut depth = 0usize;
    let mut entry_start = 0usize;

    let push_entry = |slice: &str, base: usize, out: &mut Vec<(String, Option<String>, usize, usize)>| {
        // Strip inline LaTeX comments line-by-line while preserving braces
        let cleaned = strip_comments(slice);
        let trimmed = cleaned.trim();
        if trimmed.is_empty() {
            return;
        }
        // Find top-level '='
        let mut eq_pos = None;
        let mut d = 0usize;
        let tb = trimmed.as_bytes();
        let mut k = 0;
        while k < tb.len() {
            match tb[k] {
                b'\\' => {
                    k += 2;
                    continue;
                }
                b'{' => d += 1,
                b'}' => d = d.saturating_sub(1),
                b'=' if d == 0 => {
                    eq_pos = Some(k);
                    break;
                }
                _ => {}
            }
            k += 1;
        }

        let rel_end = base + slice.len();
        if let Some(eq) = eq_pos {
            let key = trimmed[..eq].trim().to_string();
            let raw_val = trimmed[eq + 1..].trim();
            let val = strip_outer_braces(raw_val).to_string();
            if !key.is_empty() {
                out.push((key, Some(val), base, rel_end));
            }
        } else {
            out.push((trimmed.to_string(), None, base, rel_end));
        }
    };

    while i < bytes.len() {
        match bytes[i] {
            b'\\' => {
                i += 2;
                continue;
            }
            b'%' => {
                while i < bytes.len() && bytes[i] != b'\n' {
                    i += 1;
                }
            }
            b'{' => depth += 1,
            b'}' => depth = depth.saturating_sub(1),
            b',' if depth == 0 => {
                // Guard against Italian decimal comma inside `pts=0,5`!
                let prev_segment = &inner[entry_start..i];
                let after = inner[i + 1..].trim_start();
                let is_decimal_comma_typo = prev_segment
                    .trim_end()
                    .chars()
                    .last()
                    .is_some_and(|c| c.is_ascii_digit())
                    && after.chars().next().is_some_and(|c| c.is_ascii_digit())
                    && prev_segment.contains("pts");

                if !is_decimal_comma_typo {
                    push_entry(&inner[entry_start..i], entry_start, &mut result);
                    entry_start = i + 1;
                }
            }
            _ => {}
        }
        i += 1;
    }
    if entry_start < inner.len() {
        push_entry(&inner[entry_start..], entry_start, &mut result);
    }
    result
}

fn strip_comments(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'\\' && i + 1 < bytes.len() {
            let ch_len = s[i + 1..].chars().next().map(|c| c.len_utf8()).unwrap_or(1);
            out.push_str(&s[i..i + 1 + ch_len]);
            i += 1 + ch_len;
        } else if bytes[i] == b'%' {
            while i < bytes.len() && bytes[i] != b'\n' {
                i += 1;
            }
        } else {
            let ch = s[i..].chars().next().unwrap();
            out.push(ch);
            i += ch.len_utf8();
        }
    }
    out
}

fn strip_outer_braces(s: &str) -> &str {
    let t = s.trim();
    if t.starts_with('{') && t.ends_with('}') && scan_braced(t, 0) == Some(t.len()) {
        &t[1..t.len() - 1]
    } else {
        t
    }
}

fn kv_map(inner: &str) -> HashMap<String, Option<String>> {
    parse_kv_list(inner)
        .into_iter()
        .map(|(k, v, _, _)| (k, v))
        .collect()
}

fn read_command_name(src: &str, backslash_pos: usize) -> (&str, usize) {
    let bytes = src.as_bytes();
    let start = backslash_pos + 1;
    if start >= bytes.len() {
        return ("", start);
    }
    let mut end = start;
    if bytes[end].is_ascii_alphabetic() || bytes[end] == b'@' {
        while end < bytes.len() && (bytes[end].is_ascii_alphabetic() || bytes[end] == b'@' || bytes[end] == b'*') {
            end += 1;
        }
    } else {
        let ch = src[start..].chars().next().unwrap();
        end += ch.len_utf8();
    }
    (&src[start..end], end)
}

#[derive(Debug, Clone)]
struct EnvFrame {
    name: String,
    start_byte: usize,
    head_end_byte: usize,
}

pub fn parse_latex_structure(src: &str, mapper: &Utf16Mapper) -> ParsedStructure {
    let mut setup = TestSetupMeta {
        subject: "math".to_string(),
        ..Default::default()
    };
    let mut raw_diagnostics = Vec::new();
    let mut preamble_byte_end: Option<usize> = None;
    let mut fold_end_byte: Option<usize> = None;
    let mut body_start_byte: usize = 0;

    // Pass 1: locate preamble metadata (\usepackage, \testsetup, \begin{document}, \newcommand{\verifica}, \copies)
    let bytes = src.as_bytes();
    let mut i = 0usize;
    let mut in_document = false;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            while i < bytes.len() && bytes[i] != b'\n' {
                i += 1;
            }
            continue;
        }
        if bytes[i] == b'\\' {
            let cmd_start = i;
            let (name, mut after) = read_command_name(src, i);
            match name {
                "usepackage" => {
                    let p = skip_ws_and_comments(src, after);
                    let opts = if p < bytes.len() && bytes[p] == b'[' {
                        if let Some(end_opt) = scan_bracketed(src, p) {
                            let inner = &src[p + 1..end_opt - 1];
                            after = end_opt;
                            Some(inner)
                        } else {
                            None
                        }
                    } else {
                        None
                    };
                    let p2 = skip_ws_and_comments(src, after);
                    if let Some(end_pkg) = scan_braced(src, p2) {
                        let pkg = src[p2 + 1..end_pkg - 1].trim();
                        if pkg == "fancytests" {
                            setup.usepackage_span = Some(mapper.span(cmd_start, end_pkg));
                            if let Some(opt_str) = opts {
                                let map = kv_map(opt_str);
                                if let Some(Some(subj)) = map.get("subject") {
                                    setup.subject = subj.clone();
                                }
                                if let Some(Some(seed)) = map.get("seed") {
                                    setup.seed = Some(seed.clone());
                                }
                            }
                        }
                        i = end_pkg;
                        continue;
                    }
                }
                "testsetup" => {
                    let p = skip_ws_and_comments(src, after);
                    if let Some(end_arg) = scan_braced(src, p) {
                        setup.testsetup_span = Some(mapper.span(cmd_start, end_arg));
                        apply_setup_keys(&src[p + 1..end_arg - 1], &mut setup);
                        i = end_arg;
                        continue;
                    }
                }
                "testheader" => {
                    let p = skip_ws_and_comments(src, after);
                    if p < bytes.len() && bytes[p] == b'[' {
                        if let Some(end_opt) = scan_bracketed(src, p) {
                            setup.testheader_span = Some(mapper.span(cmd_start, end_opt));
                            apply_setup_keys(&src[p + 1..end_opt - 1], &mut setup);
                            i = end_opt;
                            continue;
                        }
                    } else {
                        setup.testheader_span = Some(mapper.span(cmd_start, after));
                    }
                }
                "copies" => {
                    let mut p = skip_ws_and_comments(src, after);
                    if p < bytes.len() && bytes[p] == b'[' {
                        if let Some(end_opt) = scan_bracketed(src, p) {
                            let map = kv_map(&src[p + 1..end_opt - 1]);
                            if let Some(Some(seed)) = map.get("seed") {
                                setup.seed = Some(seed.clone());
                            }
                            p = skip_ws_and_comments(src, end_opt);
                        }
                    }
                    if let Some(end_num) = scan_braced(src, p) {
                        if let Ok(n) = src[p + 1..end_num - 1].trim().parse::<u32>() {
                            setup.copies = Some(n);
                        }
                        let p2 = skip_ws_and_comments(src, end_num);
                        let end_total = scan_braced(src, p2).unwrap_or(end_num);
                        setup.copies_span = Some(mapper.span(cmd_start, end_total));
                        i = end_total;
                        continue;
                    }
                }
                "begin" => {
                    let p = skip_ws_and_comments(src, after);
                    if let Some(end_env) = scan_braced(src, p) {
                        let env_name = src[p + 1..end_env - 1].trim();
                        if env_name == "document" && !in_document {
                            in_document = true;
                            preamble_byte_end = Some(cmd_start);
                            fold_end_byte = Some(end_env);
                            body_start_byte = end_env;
                        }
                        i = end_env;
                        continue;
                    }
                }
                "newcommand" | "renewcommand" => {
                    // Detect `\newcommand{\verifica}{%` wrapping the exam body
                    let p = skip_ws_and_comments(src, after);
                    if let Some(end_cmd) = scan_braced(src, p) {
                        let macro_name = src[p + 1..end_cmd - 1].trim();
                        if matches!(macro_name, "\\verifica" | "\\prova" | "\\test" | "\\exam") {
                            let p2 = skip_ws_and_comments(src, end_cmd);
                            if p2 < bytes.len() && bytes[p2] == b'{' {
                                // Body starts right after `{` (and optional `%` + newline)
                                let mut start = p2 + 1;
                                if start < bytes.len() && bytes[start] == b'%' {
                                    while start < bytes.len() && bytes[start] != b'\n' {
                                        start += 1;
                                    }
                                    if start < bytes.len() && bytes[start] == b'\n' {
                                        start += 1;
                                    }
                                }
                                fold_end_byte = Some(start);
                                body_start_byte = start;
                                i = start;
                                continue;
                            }
                        }
                    }
                }
                _ => {}
            }
            i = after;
            continue;
        }
        i += 1;
    }

    let preamble_span = fold_end_byte.map(|end| mapper.span(0, end));

    // Pass 2: parse body structural blocks (\testheader, \exercise, \bonusexercise, parts, itemx, choices, solution, figures, footer)
    let blocks = parse_body_blocks(src, body_start_byte, mapper, &mut raw_diagnostics);

    ParsedStructure {
        preamble_span,
        preamble_byte_end,
        setup,
        blocks,
        raw_diagnostics,
    }
}

fn apply_setup_keys(inner: &str, setup: &mut TestSetupMeta) {
    for (k, v, _, _) in parse_kv_list(inner) {
        match k.as_str() {
            "class" => setup.class_name = v,
            "subject" => {
                if let Some(s) = v {
                    setup.subject = s;
                }
            }
            "date" => setup.date = v,
            "title" => setup.title = v,
            "dsa" => setup.dsa = v,
            "style" => setup.style = v,
            "labels" => setup.labels = v,
            "mcq" => setup.mcq = v,
            "diff-marks" => setup.diff_marks = v,
            "recovery" => setup.recovery = v,
            "seed" => setup.seed = v,
            _ => {}
        }
    }
}

/// Internal builder node keeping byte offsets until we finalize into `BlockNode` with UTF-16 `Span`s.
#[derive(Debug)]
struct RawBlock {
    id: String,
    kind: BlockKind,
    start_byte: usize,
    end_byte: usize,
    head_start: usize,
    head_end: usize,
    tail_start: Option<usize>,
    tail_end: Option<usize>,
    children: Vec<RawBlock>,
}

impl RawBlock {
    fn into_node(self, mapper: &Utf16Mapper) -> BlockNode {
        BlockNode {
            id: self.id,
            kind: self.kind,
            span: mapper.span(self.start_byte, self.end_byte),
            head_span: mapper.span(self.head_start, self.head_end),
            tail_span: match (self.tail_start, self.tail_end) {
                (Some(s), Some(e)) => Some(mapper.span(s, e)),
                _ => None,
            },
            children: self
                .children
                .into_iter()
                .map(|c| c.into_node(mapper))
                .collect(),
        }
    }
}

fn parse_body_blocks(
    src: &str,
    start_offset: usize,
    mapper: &Utf16Mapper,
    diags: &mut Vec<Diagnostic>,
) -> Vec<BlockNode> {
    let bytes = src.as_bytes();
    let mut top_blocks: Vec<RawBlock> = Vec::new();

    let mut exercise_counter = 0usize;
    let mut bonus_counter = 0usize;
    let mut current_exercise: Option<RawBlock> = None;
    let mut current_parts: Option<RawBlock> = None;
    let mut current_item: Option<RawBlock> = None;
    let mut current_choices: Option<RawBlock> = None;
    let mut current_choice: Option<RawBlock> = None;
    let mut item_counter_in_parts = 0usize;
    let mut choice_counter = 0usize;
    let mut fig_counter = 0usize;

    let mut env_stack: Vec<EnvFrame> = Vec::new();

    let close_choice = |cur_choice: &mut Option<RawBlock>,
                        cur_choices: &mut Option<RawBlock>,
                        end_byte: usize| {
        if let Some(mut ch) = cur_choice.take() {
            ch.end_byte = trim_trailing_ws_byte(src, ch.start_byte, end_byte);
            if let BlockKind::Choice {
                ref mut text_preview,
                ..
            } = ch.kind
            {
                let body = &src[ch.head_end.min(ch.end_byte)..ch.end_byte];
                *text_preview = strip_comments(body).trim().to_string();
            }
            if let Some(choices) = cur_choices.as_mut() {
                choices.children.push(ch);
            }
        }
    };

    let close_item = |cur_item: &mut Option<RawBlock>,
                      cur_parts: &mut Option<RawBlock>,
                      cur_choice: &mut Option<RawBlock>,
                      cur_choices: &mut Option<RawBlock>,
                      end_byte: usize| {
        close_choice(cur_choice, cur_choices, end_byte);
        if let Some(mut chs) = cur_choices.take() {
            chs.end_byte = trim_trailing_ws_byte(src, chs.start_byte, end_byte);
            if let Some(item) = cur_item.as_mut() {
                item.children.push(chs);
            }
        }
        if let Some(mut item) = cur_item.take() {
            item.end_byte = trim_trailing_ws_byte(src, item.start_byte, end_byte);
            if let Some(parts) = cur_parts.as_mut() {
                parts.children.push(item);
            }
        }
    };

    let close_parts = |cur_parts: &mut Option<RawBlock>,
                       cur_ex: &mut Option<RawBlock>,
                       cur_item: &mut Option<RawBlock>,
                       cur_choice: &mut Option<RawBlock>,
                       cur_choices: &mut Option<RawBlock>,
                       end_byte: usize,
                       tail: Option<(usize, usize)>| {
        let content_end = tail.map(|(s, _)| s).unwrap_or(end_byte);
        close_item(cur_item, cur_parts, cur_choice, cur_choices, content_end);
        if let Some(mut parts) = cur_parts.take() {
            parts.end_byte = end_byte;
            if let Some((ts, te)) = tail {
                parts.tail_start = Some(ts);
                parts.tail_end = Some(te);
            }
            if let Some(ex) = cur_ex.as_mut() {
                ex.children.push(parts);
            }
        }
    };

    let close_exercise = |cur_ex: &mut Option<RawBlock>,
                          top: &mut Vec<RawBlock>,
                          cur_parts: &mut Option<RawBlock>,
                          cur_item: &mut Option<RawBlock>,
                          cur_choice: &mut Option<RawBlock>,
                          cur_choices: &mut Option<RawBlock>,
                          end_byte: usize| {
        close_parts(cur_parts, cur_ex, cur_item, cur_choice, cur_choices, end_byte, None);
        if let Some(mut ex) = cur_ex.take() {
            ex.end_byte = trim_trailing_ws_byte(src, ex.start_byte, end_byte);
            top.push(ex);
        }
    };

    let mut i = start_offset;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            while i < bytes.len() && bytes[i] != b'\n' {
                i += 1;
            }
            continue;
        }

        if bytes[i] == b'\\' {
            let cmd_start = i;
            let (name, after) = read_command_name(src, i);

            match name {
                "testheader" => {
                    let p = skip_ws_and_comments(src, after);
                    let end = if p < bytes.len() && bytes[p] == b'[' {
                        scan_bracketed(src, p).unwrap_or(after)
                    } else {
                        after
                    };
                    top_blocks.push(RawBlock {
                        id: "header".to_string(),
                        kind: BlockKind::Header,
                        start_byte: cmd_start,
                        end_byte: end,
                        head_start: cmd_start,
                        head_end: end,
                        tail_start: None,
                        tail_end: None,
                        children: Vec::new(),
                    });
                    i = end;
                    continue;
                }
                "exercise" | "bonusexercise" => {
                    close_exercise(
                        &mut current_exercise,
                        &mut top_blocks,
                        &mut current_parts,
                        &mut current_item,
                        &mut current_choice,
                        &mut current_choices,
                        cmd_start,
                    );
                    let is_bonus = name == "bonusexercise";
                    let p = skip_ws_and_comments(src, after);
                    let (opts_str, head_end) = if p < bytes.len() && bytes[p] == b'[' {
                        if let Some(end_opt) = scan_bracketed(src, p) {
                            (Some(&src[p + 1..end_opt - 1]), end_opt)
                        } else {
                            (None, after)
                        }
                    } else {
                        (None, after)
                    };

                    let mut diff = None;
                    let mut title = None;
                    let mut motivation = None;
                    let mut explicit_pts = None;
                    let mut noreduced = false;
                    let mut bonus = is_bonus;

                    if let Some(o) = opts_str {
                        for (k, v, _, _) in parse_kv_list(o) {
                            match k.as_str() {
                                "bonus" => bonus = true,
                                "diff" => diff = v.and_then(|s| s.parse().ok()),
                                "title" => title = v,
                                "motivation" => motivation = v.and_then(|s| s.parse().ok()),
                                "pts" => explicit_pts = v.and_then(|s| s.parse().ok()),
                                "noreduced" => noreduced = true,
                                _ => {}
                            }
                        }
                    }

                    let (id, index) = if bonus {
                        bonus_counter += 1;
                        (format!("bonus-{bonus_counter}"), bonus_counter)
                    } else {
                        exercise_counter += 1;
                        (format!("ex-{exercise_counter}"), exercise_counter)
                    };

                    current_exercise = Some(RawBlock {
                        id,
                        kind: BlockKind::Exercise {
                            index,
                            bonus,
                            diff,
                            title,
                            motivation,
                            explicit_pts,
                            noreduced,
                        },
                        start_byte: cmd_start,
                        end_byte: head_end,
                        head_start: cmd_start,
                        head_end,
                        tail_start: None,
                        tail_end: None,
                        children: Vec::new(),
                    });
                    i = head_end;
                    continue;
                }
                "exercisescore" | "bonusexercisescore" => {
                    let p = skip_ws_and_comments(src, after);
                    let (pts_val, end) = if p < bytes.len() && bytes[p] == b'[' {
                        if let Some(end_opt) = scan_bracketed(src, p) {
                            let raw = src[p + 1..end_opt - 1].trim();
                            (raw.parse::<f64>().ok(), end_opt)
                        } else {
                            (None, after)
                        }
                    } else {
                        (None, after)
                    };
                    if let (Some(pts), Some(ex)) = (pts_val, current_exercise.as_mut()) {
                        if let BlockKind::Exercise {
                            ref mut explicit_pts,
                            ..
                        } = ex.kind
                        {
                            *explicit_pts = Some(pts);
                        }
                    }
                    i = end;
                    continue;
                }
                "itemx" if current_parts.is_some() => {
                    close_item(
                        &mut current_item,
                        &mut current_parts,
                        &mut current_choice,
                        &mut current_choices,
                        cmd_start,
                    );
                    item_counter_in_parts += 1;
                    let letter = (b'a' + ((item_counter_in_parts - 1) % 26) as u8) as char;
                    let parent_id = current_exercise
                        .as_ref()
                        .map(|e| e.id.as_str())
                        .unwrap_or("doc");
                    let item_id = format!("{parent_id}.item-{item_counter_in_parts}");

                    let p = skip_ws_and_comments(src, after);
                    let (opts_slice, opts_base, head_end) = if p < bytes.len() && bytes[p] == b'[' {
                        if let Some(end_opt) = scan_bracketed(src, p) {
                            (Some(&src[p + 1..end_opt - 1]), p + 1, end_opt)
                        } else {
                            (None, after, after)
                        }
                    } else {
                        (None, after, after)
                    };

                    let mut pts = None;
                    let mut pts_raw = None;
                    let mut diff = None;
                    let mut noreduced = false;
                    let mut motivation = None;
                    let mut fig_children = Vec::new();

                    if let Some(o) = opts_slice {
                        for (k, v, rel_s, rel_e) in parse_kv_list(o) {
                            match k.as_str() {
                                "pts" => {
                                    if let Some(raw) = v {
                                        pts = raw.parse::<f64>().ok();
                                        pts_raw = Some(raw);
                                    }
                                }
                                "diff" => diff = v.and_then(|s| s.parse().ok()),
                                "noreduced" => noreduced = true,
                                "motivation" => motivation = v.and_then(|s| s.parse().ok()),
                                "figure" => {
                                    if let Some(fig_tex) = v {
                                        let kind = classify_figure(&fig_tex);
                                        let label = summarize_figure(&fig_tex, &kind);
                                        let line_count = fig_tex.lines().count().max(1);
                                        let fig_s = opts_base + rel_s;
                                        let fig_e = opts_base + rel_e;
                                        fig_children.push(RawBlock {
                                            id: format!("{item_id}.figure"),
                                            kind: BlockKind::Figure {
                                                figure_kind: kind,
                                                label,
                                                line_count,
                                                inline_option: true,
                                            },
                                            start_byte: fig_s,
                                            end_byte: fig_e,
                                            head_start: fig_s,
                                            head_end: fig_e,
                                            tail_start: None,
                                            tail_end: None,
                                            children: Vec::new(),
                                        });
                                    }
                                }
                                _ => {}
                            }
                        }
                    }

                    current_item = Some(RawBlock {
                        id: item_id,
                        kind: BlockKind::Item {
                            letter,
                            pts,
                            pts_raw,
                            diff,
                            noreduced,
                            motivation,
                        },
                        start_byte: cmd_start,
                        end_byte: head_end,
                        head_start: cmd_start,
                        head_end,
                        tail_start: None,
                        tail_end: None,
                        children: fig_children,
                    });
                    i = head_end;
                    continue;
                }
                "item" if current_parts.is_some() => {
                    // Common fancytests gotcha: \item used inside parts instead of \itemx
                    let inside_other_list = env_stack
                        .iter()
                        .rev()
                        .take_while(|f| f.name != "parts")
                        .any(|f| matches!(f.name.as_str(), "itemize" | "enumerate" | "description"));
                    if !inside_other_list {
                        diags.push(Diagnostic {
                            code: "item-not-itemx".to_string(),
                            severity: DiagnosticSeverity::Warning,
                            message: "Use \\itemx instead of \\item inside parts.".to_string(),
                            span: mapper.span(cmd_start, after),
                        });
                    }
                    i = after;
                    continue;
                }
                "correct" | "choice" if current_choices.is_some() => {
                    close_choice(&mut current_choice, &mut current_choices, cmd_start);
                    choice_counter += 1;
                    let p = skip_ws_and_comments(src, after);
                    let (opts_str, head_end) = if p < bytes.len() && bytes[p] == b'[' {
                        if let Some(end_opt) = scan_bracketed(src, p) {
                            (Some(&src[p + 1..end_opt - 1]), end_opt)
                        } else {
                            (None, after)
                        }
                    } else {
                        (None, after)
                    };

                    let mut fixed = false;
                    let mut condition = None;
                    if let Some(o) = opts_str {
                        for (k, v, _, _) in parse_kv_list(o) {
                            match k.as_str() {
                                "fixed" => fixed = true,
                                "if" => condition = v,
                                _ => {}
                            }
                        }
                    }

                    let parent_id = current_choices
                        .as_ref()
                        .map(|c| c.id.as_str())
                        .unwrap_or("choices");
                    current_choice = Some(RawBlock {
                        id: format!("{parent_id}.opt-{choice_counter}"),
                        kind: BlockKind::Choice {
                            correct: name == "correct",
                            fixed,
                            condition,
                            text_preview: String::new(),
                        },
                        start_byte: cmd_start,
                        end_byte: head_end,
                        head_start: cmd_start,
                        head_end,
                        tail_start: None,
                        tail_end: None,
                        children: Vec::new(),
                    });
                    i = head_end;
                    continue;
                }
                "verb" if current_parts.is_some() => {
                    diags.push(Diagnostic {
                        code: "verb-in-parts".to_string(),
                        severity: DiagnosticSeverity::Warning,
                        message: "\\verb is not supported inside parts environments.".to_string(),
                        span: mapper.span(cmd_start, after),
                    });
                    i = after;
                    continue;
                }
                "newpage" if current_exercise.is_some() => {
                    diags.push(Diagnostic {
                        code: "newpage-in-body".to_string(),
                        severity: DiagnosticSeverity::Info,
                        message: "\\newpage after \\finalscore inside \\copies is automatic; avoid redundant page breaks.".to_string(),
                        span: mapper.span(cmd_start, after),
                    });
                    i = after;
                    continue;
                }
                "answergrid" | "finalscore" => {
                    close_exercise(
                        &mut current_exercise,
                        &mut top_blocks,
                        &mut current_parts,
                        &mut current_item,
                        &mut current_choice,
                        &mut current_choices,
                        cmd_start,
                    );
                    let p = skip_ws_and_comments(src, after);
                    let (style, end) = if p < bytes.len() && bytes[p] == b'[' {
                        if let Some(end_opt) = scan_bracketed(src, p) {
                            let map = kv_map(&src[p + 1..end_opt - 1]);
                            let st = map.get("style").and_then(|v| v.clone());
                            (st, end_opt)
                        } else {
                            (None, after)
                        }
                    } else {
                        (None, after)
                    };
                    top_blocks.push(RawBlock {
                        id: format!("footer-{name}"),
                        kind: BlockKind::Footer {
                            macro_name: name.to_string(),
                            style,
                        },
                        start_byte: cmd_start,
                        end_byte: end,
                        head_start: cmd_start,
                        head_end: end,
                        tail_start: None,
                        tail_end: None,
                        children: Vec::new(),
                    });
                    i = end;
                    continue;
                }
                "begin" => {
                    let p = skip_ws_and_comments(src, after);
                    if let Some(end_env) = scan_braced(src, p) {
                        let env_name = src[p + 1..end_env - 1].trim().to_string();
                        let p2 = skip_ws_and_comments(src, end_env);
                        let (opts_raw, head_end) = if p2 < bytes.len() && bytes[p2] == b'[' {
                            if let Some(end_opt) = scan_bracketed(src, p2) {
                                (Some(src[p2 + 1..end_opt - 1].to_string()), end_opt)
                            } else {
                                (None, end_env)
                            }
                        } else {
                            (None, end_env)
                        };

                        env_stack.push(EnvFrame {
                            name: env_name.clone(),
                            start_byte: cmd_start,
                            head_end_byte: head_end,
                        });

                        match env_name.as_str() {
                            "parts" => {
                                item_counter_in_parts = 0;
                                let mut cols = 1u8;
                                let mut stretch = None;
                                let mut shuffle = false;
                                if let Some(o) = &opts_raw {
                                    for (k, v, _, _) in parse_kv_list(o) {
                                        match k.as_str() {
                                            "cols" => cols = v.and_then(|s| s.parse().ok()).unwrap_or(1),
                                            "stretch" => stretch = v.and_then(|s| s.parse().ok()),
                                            "shuffle" => shuffle = v.as_deref() != Some("false"),
                                            _ => {}
                                        }
                                    }
                                }
                                let parent_id = current_exercise
                                    .as_ref()
                                    .map(|e| e.id.as_str())
                                    .unwrap_or("doc");
                                current_parts = Some(RawBlock {
                                    id: format!("{parent_id}.parts"),
                                    kind: BlockKind::Parts {
                                        cols,
                                        stretch,
                                        shuffle,
                                    },
                                    start_byte: cmd_start,
                                    end_byte: head_end,
                                    head_start: cmd_start,
                                    head_end,
                                    tail_start: None,
                                    tail_end: None,
                                    children: Vec::new(),
                                });
                            }
                            "choices" => {
                                choice_counter = 0;
                                let mut cols = 1u8;
                                let mut shuffle = true;
                                if let Some(o) = &opts_raw {
                                    for (k, v, _, _) in parse_kv_list(o) {
                                        match k.as_str() {
                                            "cols" => cols = v.and_then(|s| s.parse().ok()).unwrap_or(1),
                                            "shuffle" => shuffle = v.as_deref() != Some("false"),
                                            _ => {}
                                        }
                                    }
                                }
                                let parent_id = current_item
                                    .as_ref()
                                    .map(|it| it.id.as_str())
                                    .unwrap_or("item");
                                current_choices = Some(RawBlock {
                                    id: format!("{parent_id}.choices"),
                                    kind: BlockKind::Choices { cols, shuffle },
                                    start_byte: cmd_start,
                                    end_byte: head_end,
                                    head_start: cmd_start,
                                    head_end,
                                    tail_start: None,
                                    tail_end: None,
                                    children: Vec::new(),
                                });
                            }
                            _ => {}
                        }
                        i = head_end;
                        continue;
                    }
                }
                "end" => {
                    let p = skip_ws_and_comments(src, after);
                    if let Some(end_env) = scan_braced(src, p) {
                        let env_name = src[p + 1..end_env - 1].trim();
                        if env_name == "document" {
                            close_exercise(
                                &mut current_exercise,
                                &mut top_blocks,
                                &mut current_parts,
                                &mut current_item,
                                &mut current_choice,
                                &mut current_choices,
                                cmd_start,
                            );
                            i = end_env;
                            continue;
                        }

                        // Match against env_stack
                        let popped = if let Some(pos) =
                            env_stack.iter().rposition(|f| f.name == env_name)
                        {
                            Some(env_stack.remove(pos))
                        } else {
                            None
                        };

                        match env_name {
                            "parts" => {
                                close_parts(
                                    &mut current_parts,
                                    &mut current_exercise,
                                    &mut current_item,
                                    &mut current_choice,
                                    &mut current_choices,
                                    end_env,
                                    Some((cmd_start, end_env)),
                                );
                            }
                            "choices" => {
                                close_choice(&mut current_choice, &mut current_choices, cmd_start);
                                if let Some(mut chs) = current_choices.take() {
                                    chs.end_byte = end_env;
                                    chs.tail_start = Some(cmd_start);
                                    chs.tail_end = Some(end_env);
                                    if let Some(item) = current_item.as_mut() {
                                        item.children.push(chs);
                                    } else if let Some(ex) = current_exercise.as_mut() {
                                        ex.children.push(chs);
                                    }
                                }
                            }
                            "solution" => {
                                if let Some(frame) = popped {
                                    let parent_id = current_item
                                        .as_ref()
                                        .map(|it| it.id.as_str())
                                        .or_else(|| current_exercise.as_ref().map(|e| e.id.as_str()))
                                        .unwrap_or("doc");
                                    let sol_block = RawBlock {
                                        id: format!("{parent_id}.solution"),
                                        kind: BlockKind::Solution,
                                        start_byte: frame.start_byte,
                                        end_byte: end_env,
                                        head_start: frame.start_byte,
                                        head_end: frame.head_end_byte,
                                        tail_start: Some(cmd_start),
                                        tail_end: Some(end_env),
                                        children: Vec::new(),
                                    };
                                    if let Some(item) = current_item.as_mut() {
                                        item.children.push(sol_block);
                                    } else if let Some(ex) = current_exercise.as_mut() {
                                        ex.children.push(sol_block);
                                    } else {
                                        top_blocks.push(sol_block);
                                    }
                                }
                            }
                            "ftplot" | "tikzpicture" => {
                                if let Some(frame) = popped {
                                    fig_counter += 1;
                                    let fig_tex = &src[frame.start_byte..end_env];
                                    let figure_kind = if env_name == "ftplot" {
                                        FigureKind::FtPlot
                                    } else {
                                        FigureKind::TikzPicture
                                    };
                                    let label = summarize_figure(fig_tex, &figure_kind);
                                    let line_count = fig_tex.lines().count().max(1);
                                    let parent_id = current_item
                                        .as_ref()
                                        .map(|it| it.id.as_str())
                                        .or_else(|| current_exercise.as_ref().map(|e| e.id.as_str()))
                                        .unwrap_or("doc");
                                    let fig_block = RawBlock {
                                        id: format!("{parent_id}.fig-{fig_counter}"),
                                        kind: BlockKind::Figure {
                                            figure_kind,
                                            label,
                                            line_count,
                                            inline_option: false,
                                        },
                                        start_byte: frame.start_byte,
                                        end_byte: end_env,
                                        head_start: frame.start_byte,
                                        head_end: frame.head_end_byte,
                                        tail_start: Some(cmd_start),
                                        tail_end: Some(end_env),
                                        children: Vec::new(),
                                    };
                                    if let Some(item) = current_item.as_mut() {
                                        item.children.push(fig_block);
                                    } else if let Some(ex) = current_exercise.as_mut() {
                                        ex.children.push(fig_block);
                                    } else {
                                        top_blocks.push(fig_block);
                                    }
                                }
                            }
                            _ => {}
                        }
                        i = end_env;
                        continue;
                    }
                }
                _ => {}
            }
            i = after;
            continue;
        }

        i += 1;
    }

    // Close any trailing open exercise
    close_exercise(
        &mut current_exercise,
        &mut top_blocks,
        &mut current_parts,
        &mut current_item,
        &mut current_choice,
        &mut current_choices,
        src.len(),
    );

    // Report unclosed key environments
    for frame in env_stack {
        if matches!(
            frame.name.as_str(),
            "parts" | "choices" | "solution" | "ftplot" | "tikzpicture" | "minipage"
        ) {
            diags.push(Diagnostic {
                code: "unclosed-env".to_string(),
                severity: DiagnosticSeverity::Error,
                message: format!("Unclosed environment \\begin{{{}}}.", frame.name),
                span: mapper.span(frame.start_byte, frame.head_end_byte),
            });
        }
    }

    top_blocks.into_iter().map(|b| b.into_node(mapper)).collect()
}

fn trim_trailing_ws_byte(src: &str, min_start: usize, mut end: usize) -> usize {
    let bytes = src.as_bytes();
    while end > min_start && matches!(bytes[end - 1], b' ' | b'\t' | b'\r' | b'\n') {
        end -= 1;
    }
    end
}

fn classify_figure(tex: &str) -> FigureKind {
    if tex.contains("\\begin{ftplot}") || tex.contains("\\fplot") {
        FigureKind::FtPlot
    } else if tex.contains("\\begin{tikzpicture}") {
        FigureKind::TikzPicture
    } else {
        FigureKind::Custom
    }
}

fn summarize_figure(tex: &str, kind: &FigureKind) -> String {
    match kind {
        FigureKind::FtPlot => {
            // Pull first \fplot{...} formula if present
            if let Some(pos) = tex.find("\\fplot") {
                let rest = &tex[pos + 6..];
                let mut p = skip_ws_and_comments(rest, 0);
                if p < rest.len() && rest.as_bytes()[p] == b'[' {
                    if let Some(end_opt) = scan_bracketed(rest, p) {
                        p = skip_ws_and_comments(rest, end_opt);
                    }
                }
                if let Some(end_expr) = scan_braced(rest, p) {
                    let expr = rest[p + 1..end_expr - 1].trim();
                    return format!("ftplot: {expr}");
                }
            }
            "ftplot".to_string()
        }
        FigureKind::TikzPicture => "TikZ diagram".to_string(),
        FigureKind::Custom => "Figure".to_string(),
    }
}
