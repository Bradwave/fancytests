use crate::parser::{
    AiComment, BlockKind, BlockNode, Diagnostic, DiagnosticSeverity, ScopeTarget, Span, Utf16Mapper,
};

/// Resolve every `% @ai` comment (both automatic AST-scoped and optional explicit `% @ai { ... % @ai }`).
pub fn resolve_ai_comments(
    src: &str,
    mapper: &Utf16Mapper,
    blocks: &[BlockNode],
) -> (Vec<AiComment>, Vec<Diagnostic>) {
    let mut comments = Vec::new();
    let mut diags = Vec::new();

    let doc_span = mapper.span(0, src.len());
    let doc_target = ScopeTarget {
        block_id: "document".to_string(),
        label: "Whole document".to_string(),
        span: doc_span,
    };

    // Pending open `% @ai { ...`
    struct OpenBlock {
        id: String,
        prompt: String,
        open_span: Span,
        body_start_byte: usize,
    }
    let mut open_block: Option<OpenBlock> = None;
    let mut counter = 0usize;

    let mut byte_offset = 0usize;
    for raw_line in src.split_inclusive('\n') {
        let line_len = raw_line.len();
        let line_end = byte_offset + line_len;
        let trimmed = raw_line.trim();

        if let Some(after_pct) = trimmed.strip_prefix('%') {
            let after_ws = after_pct.trim_start();
            if let Some(after_tag) = after_ws.strip_prefix("@ai") {
                // Must be followed by end-of-line, whitespace, or ':'
                let valid_boundary = after_tag.is_empty()
                    || after_tag
                        .chars()
                        .next()
                        .is_some_and(|c| c.is_whitespace() || c == ':');

                if valid_boundary {
                    let rest = after_tag.trim_start_matches(':').trim();
                    let line_span = mapper.span(
                        byte_offset,
                        line_end.saturating_sub(if raw_line.ends_with('\n') { 1 } else { 0 }),
                    );

                    if rest == "}" {
                        if let Some(ob) = open_block.take() {
                            let target_span = mapper.span(ob.body_start_byte, byte_offset);
                            let explicit_target = ScopeTarget {
                                block_id: format!("range:{}:{}", target_span.start_line, target_span.end_line),
                                label: format!("Lines {}–{}", target_span.start_line, target_span.end_line),
                                span: target_span,
                            };
                            let mut chain = vec![explicit_target.clone()];
                            chain.extend(compute_scope_chain(ob.open_span, blocks, &doc_target));
                            dedup_chain(&mut chain);

                            comments.push(AiComment {
                                id: ob.id,
                                prompt: ob.prompt,
                                comment_span: ob.open_span,
                                close_comment_span: Some(line_span),
                                explicit_block: true,
                                default_target: explicit_target,
                                scope_chain: chain,
                            });
                        } else {
                            diags.push(Diagnostic {
                                code: "ai-unmatched-close".to_string(),
                                severity: DiagnosticSeverity::Warning,
                                message: "Unmatched `% @ai }` without an opening `% @ai {`."
                                    .to_string(),
                                span: line_span,
                            });
                        }
                    } else if let Some(after_brace) = rest.strip_prefix('{') {
                        // Flat/non-nested guardrail: if a previous `% @ai {` is unclosed, close it with a fallback warning
                        if let Some(prev) = open_block.take() {
                            push_unclosed_fallback(
                                prev.id,
                                prev.prompt,
                                prev.open_span,
                                blocks,
                                &doc_target,
                                &mut comments,
                                &mut diags,
                            );
                        }
                        counter += 1;
                        open_block = Some(OpenBlock {
                            id: format!("ai-{counter}"),
                            prompt: after_brace.trim().to_string(),
                            open_span: line_span,
                            body_start_byte: line_end,
                        });
                    } else {
                        // Standard single-line `% @ai <prompt>` — automatic AST scoping!
                        counter += 1;
                        let chain = compute_scope_chain(line_span, blocks, &doc_target);
                        let default_target = chain
                            .first()
                            .cloned()
                            .unwrap_or_else(|| doc_target.clone());
                        comments.push(AiComment {
                            id: format!("ai-{counter}"),
                            prompt: rest.to_string(),
                            comment_span: line_span,
                            close_comment_span: None,
                            explicit_block: false,
                            default_target,
                            scope_chain: chain,
                        });
                    }
                }
            }
        }

        byte_offset = line_end;
    }

    if let Some(unclosed) = open_block.take() {
        push_unclosed_fallback(
            unclosed.id,
            unclosed.prompt,
            unclosed.open_span,
            blocks,
            &doc_target,
            &mut comments,
            &mut diags,
        );
    }

    comments.sort_by_key(|c| c.comment_span.start);
    (comments, diags)
}

fn push_unclosed_fallback(
    id: String,
    prompt: String,
    open_span: Span,
    blocks: &[BlockNode],
    doc_target: &ScopeTarget,
    comments: &mut Vec<AiComment>,
    diags: &mut Vec<Diagnostic>,
) {
    diags.push(Diagnostic {
        code: "ai-unclosed-block".to_string(),
        severity: DiagnosticSeverity::Warning,
        message: "Unclosed `% @ai {` — falling back to enclosing block scope.".to_string(),
        span: open_span,
    });
    let chain = compute_scope_chain(open_span, blocks, doc_target);
    let default_target = chain
        .first()
        .cloned()
        .unwrap_or_else(|| doc_target.clone());
    comments.push(AiComment {
        id,
        prompt,
        comment_span: open_span,
        close_comment_span: None,
        explicit_block: false,
        default_target,
        scope_chain: chain,
    });
}

fn compute_scope_chain(
    comment_span: Span,
    blocks: &[BlockNode],
    doc_target: &ScopeTarget,
) -> Vec<ScopeTarget> {
    let mut chain = Vec::new();
    let pos = comment_span.start;

    // 1. Walk enclosing AST ancestors (deepest first).
    collect_enclosing(pos, blocks, &mut chain);

    // 2. If the comment sits immediately before the next sibling block (e.g., right above `\exercise` or `\itemx`),
    //    prefer targeting that following sibling block as the innermost scope!
    if let Some(next_target) = find_immediately_following_block(comment_span.end_line, blocks) {
        // Put it first if we aren't already inside an item/solution/figure, OR if it's an item right below
        let is_inside_leaf = chain.first().is_some_and(|t| {
            t.block_id.contains(".solution")
                || t.block_id.contains(".figure")
                || t.block_id.contains(".fig-")
        });
        if !is_inside_leaf {
            chain.insert(0, next_target);
        }
    }

    chain.push(doc_target.clone());
    dedup_chain(&mut chain);
    chain
}

fn collect_enclosing(pos: usize, nodes: &[BlockNode], out: &mut Vec<ScopeTarget>) {
    for node in nodes {
        if pos >= node.span.start && pos <= node.span.end {
            // Recurse into children first so deepest block is placed first
            collect_enclosing(pos, &node.children, out);
            if let Some(label) = label_for_block(node) {
                out.push(ScopeTarget {
                    block_id: node.id.clone(),
                    label,
                    span: node.span,
                });
            }
            return;
        }
    }
}

fn find_immediately_following_block(comment_line: usize, nodes: &[BlockNode]) -> Option<ScopeTarget> {
    for node in nodes {
        // Check children first (e.g., comment right above an `\itemx` inside `parts`)
        if let Some(found) = find_immediately_following_block(comment_line, &node.children) {
            return Some(found);
        }
        // Within 2 lines after the comment line (allowing at most 1 blank line)
        if node.span.start_line > comment_line && node.span.start_line <= comment_line + 2 {
            if matches!(
                node.kind,
                BlockKind::Exercise { .. } | BlockKind::Item { .. } | BlockKind::Figure { .. }
            ) {
                if let Some(label) = label_for_block(node) {
                    return Some(ScopeTarget {
                        block_id: node.id.clone(),
                        label,
                        span: node.span,
                    });
                }
            }
        }
    }
    None
}

fn label_for_block(node: &BlockNode) -> Option<String> {
    match &node.kind {
        BlockKind::Exercise { index, bonus, .. } => Some(if *bonus {
            format!("Bonus {index}")
        } else {
            format!("Exercise {index}")
        }),
        BlockKind::Item { letter, .. } => Some(format!("Item {letter})")),
        BlockKind::Solution => Some("Solution".to_string()),
        BlockKind::Figure { label, .. } => Some(format!("Figure ({label})")),
        BlockKind::Choices { .. } => Some("Choices".to_string()),
        BlockKind::Header => Some("Header".to_string()),
        _ => None,
    }
}

fn dedup_chain(chain: &mut Vec<ScopeTarget>) {
    let mut seen = std::collections::HashSet::new();
    chain.retain(|t| seen.insert(t.block_id.clone()));
}
