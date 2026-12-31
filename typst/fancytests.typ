// fancytests for Typst: the same tests as fancytests.sty, with fewer keys.
//
//   #import "fancytests.typ": *
//   #test(title: [Logaritmi], class: "4M", subject: "math", date: "20/03/2026", copies: 2,
//     exercise(columns: 2)[Risolvi le seguenti equazioni.](
//       item(points: 1, sol: [$x = 2$])[$3^x = 9$],
//       item(points: 1, vars: (n: (3, 6)), v => [$log_2 x = #v.n$]),
//     ),
//     exercise[Rispondi.](
//       item(points: 1)[Quale funzione è sempre crescente?](
//         correct[$e^x$], wrong[$e^(-x)$], fixed[Nessuna delle precedenti])))
//
// version: "student", "teacher" (answers, solutions, difficulty) or "reduced" (without the not-reduced questions).
// In every copy the answers change order and vars gives new numbers: a text that uses them is a function of v.

#import "@preview/mitex:0.2.5": mi, mitex // formulas typed in LaTeX

#let blue = rgb("#3F80EA")
#let green = rgb("#1D883C")
#let sans = ("CMU Sans Serif", "New Computer Modern Sans", "Libertinus Sans")
#let mono = ("CMU Typewriter Text", "DejaVu Sans Mono")

#let page-width = 175mm // what the margins leave
#let label-width = 6mm
#let score-width = 12.5mm
#let score-gap = 5mm

/* ---- Numbers ---- */

// The functions for graphs and for worked-out numbers: "nan" where there is no value, instead of an error
#let fn-ln(x) = if x > 0 { calc.ln(x) } else { float.nan }
#let fn-pow(a, b) = {
  let whole = calc.fract(b) == 0 and calc.abs(b) < 64
  if a == 0 { if b > 0 { 0 } else if b == 0 { 1 } else { float.nan } }
  else if whole and calc.abs(b * calc.ln(calc.abs(a))) < 40 { if b < 0 { 1 / calc.pow(a, int(-b)) } else { calc.pow(a, int(b)) } }
  else if a > 0 { let e = b * calc.ln(a); if calc.abs(e) < 300 { calc.exp(e) } else if e < 0 { 0.0 } else { float.nan } }
  else { float.nan }
}
#let fn-div(a, b) = if b == 0 { float.nan } else { a / b }
#let fn-sqrt(x) = if x >= 0 { calc.sqrt(x) } else { float.nan }
#let fn-abs(x) = calc.abs(x)
#let fn-exp(x) = if x < 300 { calc.exp(x) } else { float.nan }
#let fn-log(x) = fn-ln(x) / calc.ln(10)
#let fn-log2(x) = fn-ln(x) / calc.ln(2)
#let fn-sin(x) = calc.sin(x * 1rad)
#let fn-cos(x) = calc.cos(x * 1rad)
#let fn-tan(x) = if calc.abs(fn-cos(x)) < 0.001 { float.nan } else { fn-sin(x) / fn-cos(x) }

// A number as it is written in a text, 2,5, and in a formula
#let written(x) = {
  if type(x) == float and x.is-nan() { "?" }
  else { let r = calc.round(float(x), digits: 6); if calc.fract(r) == 0 { str(int(r)) } else { str(r) } }
}
#let num(x) = written(x).replace(".", ",").replace("-", "−")
#let tex-num(x) = written(x).replace(".", "‚") // a low quote: the page writes it as a decimal comma, without the space of a list

// Chance without chance: the same keys always give the same number, from 0 to 1
#let chance(..keys) = {
  let h = 20103
  for key in keys.pos() + (7, 11, 13) { h = calc.rem(h * 48271 + key * 16807 + 12345, 2147483647) }
  h / 2147483647
}

#let shuffled(list, ..keys) = {
  for i in range(list.len() - 1, 0, step: -1) {
    let j = calc.min(i, int(chance(..keys, i) * (i + 1)))
    (list.at(i), list.at(j)) = (list.at(j), list.at(i))
  }
  list
}

#let score(x) = {
  let r = str(calc.round(float(x), digits: 2))
  if not r.contains(".") { r += ".0" }
  "/" + r.replace(".", ",")
}

// a, b, … z, aa, bb, …
#let nth-letter(i) = "abcdefghijklmnopqrstuvwxyz".at(calc.rem(i, 26)) * (calc.quo(i, 26) + 1)

/* ---- What a test is made of ---- */

#let correct(body) = (kind: "choice", body: body, right: true, fixed: false)
#let wrong(body) = (kind: "choice", body: body, right: false, fixed: false)
#let fixed(body) = (kind: "choice", body: body, right: false, fixed: true)

// exercise(options)[text](questions…): the options first, then what they hold. The same for item
#let with-parts(kind, defaults, args) = {
  let given = defaults + args.named() + (kind: kind)
  let parts = args.pos()
  let is-part(p) = type(p) == dictionary and "kind" in p
  given.body = parts.find(p => not is-part(p))
  given.parts = parts.filter(is-part)
  if given.body != none { given } else { (..more) => with-parts(kind, defaults + args.named(), more) }
}
#let common = (points: none, level: 0, lines: 0, not-reduced: false, vars: (:), sol: none, figure: none)
#let item(..args) = with-parts("item", common, args)
#let exercise(..args) = with-parts("exercise", common + (columns: 1, bonus: false), args)

/* ---- Graphs ---- */

// graph(x: (-4, 4), y: (-3, 3), ([$f(x)$], x => x * x - 2), …): one curve solid, the next dashed, then dotted
#let graph(x: (-5, 5), y: (-5, 5), width: 46mm, height: 35mm, ..curves) = {
  let (x0, x1) = x
  let (y0, y1) = y
  let to-x(a) = (a - x0) / (x1 - x0) * width
  let to-y(b) = (y1 - b) / (y1 - y0) * height
  let step(a, b) = (1, 2, 5, 10, 20, 50, 100, 200, 500, 1000).find(s => (b - a) / s <= 12)
  let ticks(a, b) = {
    let s = step(a, b)
    if s == none { () } else { range(calc.ceil(a / s), calc.floor(b / s) + 1).map(k => k * s) }
  }
  let axis-y = to-y(calc.clamp(0, y0, y1))
  let axis-x = to-x(calc.clamp(0, x0, x1))
  let dashes = ("solid", "dashed", "dotted")
  let samples = 160
  let all = curves.pos().map(((name, f)) => range(samples + 1).map(i => {
    let a = x0 + (x1 - x0) * i / samples
    (a, f(a))
  }))
  let seen(b) = not float(b).is-nan() and b > y0 - (y1 - y0) and b < y1 + (y1 - y0)

  box(width: width, height: height, clip: true, {
    for a in ticks(x0, x1) { place(line(start: (to-x(a), 0pt), end: (to-x(a), height), stroke: 0.3pt + luma(200))) }
    for b in ticks(y0, y1) { place(line(start: (0pt, to-y(b)), end: (width, to-y(b)), stroke: 0.3pt + luma(200))) }
    place(line(start: (0pt, axis-y), end: (width, axis-y), stroke: 0.6pt))
    place(line(start: (axis-x, 0pt), end: (axis-x, height), stroke: 0.6pt))
    place(polygon(fill: black, (width, axis-y), (width - 4pt, axis-y - 1.6pt), (width - 4pt, axis-y + 1.6pt)))
    place(polygon(fill: black, (axis-x, 0pt), (axis-x - 1.6pt, 4pt), (axis-x + 1.6pt, 4pt)))
    for (i, points) in all.enumerate() {
      let parts = ()
      let going = false
      for (a, b) in points {
        if seen(b) {
          parts.push(if going { curve.line((to-x(a), to-y(b))) } else { curve.move((to-x(a), to-y(b))) })
          going = true
        } else { going = false }
      }
      if parts.len() > 1 { place(curve(stroke: (thickness: 0.9pt, dash: dashes.at(calc.rem(i, 3))), ..parts)) }
    }
    // every second number, on a white ground
    let number(n) = box(fill: white, outset: 0.6pt, text(size: 6pt, num(n)))
    let twice(a, b) = ticks(a, b).filter(n => n != 0 and calc.rem(n / step(a, b), 2) == 0)
    for a in twice(x0, x1) { if to-x(a) > 4pt and to-x(a) < width - 9pt { place(dx: to-x(a) - 10pt, dy: calc.min(axis-y + 3pt, height - 7pt), box(width: 20pt, align(center, number(a)))) } }
    for b in twice(y0, y1) { if to-y(b) > 8pt and to-y(b) < height - 4pt { place(dx: calc.max(axis-x - 23pt, 0pt), dy: to-y(b) - 2.2pt, box(width: 20pt, align(if axis-x < 23pt { left } else { right }, number(b)))) } }
    // the names of the curves, in the corner with the fewest points
    let names = curves.pos().enumerate().filter(((i, c)) => c.at(0) != none)
    if names.len() > 0 {
      let crowd(px, py) = all.flatten().chunks(2).filter(((a, b)) => seen(b) and calc.abs((a - x0) / (x1 - x0) - px) < 0.42 and calc.abs((y1 - b) / (y1 - y0) - py) < 0.3).len()
      let (corner, ..) = ((top + left, 0, 0), (top + right, 1, 0), (bottom + right, 1, 1), (bottom + left, 0, 1)).sorted(key: ((_, px, py)) => crowd(px, py))
      place(corner.at(0), dx: if corner.at(1) == 0 { 2pt } else { -2pt }, dy: if corner.at(2) == 0 { 2pt } else { -2pt },
        box(fill: white, stroke: 0.4pt, inset: 2.5pt, grid(columns: 2, column-gutter: 3pt, row-gutter: 3pt, align: horizon,
          ..names.map(((i, c)) => (line(length: 11pt, stroke: (thickness: 0.9pt, dash: dashes.at(calc.rem(i, 3)))), text(size: 7pt, c.at(0)))).flatten())))
    }
  })
}

/* ---- The page ---- */

#let test(
  title: [], type: "Verifica", class: "", subject: "math", date: "", dsa: "", recovery: "",
  version: "student", copies: 1, seed: 101, labels: "letters", timing: true, grid: false, grades: (2, 10),
  ..exercises,
) = {
  let table-grid = std.grid
  let teacher = version == "teacher"
  let reduced = version == "reduced"
  let colour = if subject == "physics" { green } else { blue }
  let tint = colour.lighten(88%)
  let name = (math: "Matematica", physics: "Fisica").at(subject, default: subject)
  let wanted(part) = not (reduced and part.not-reduced)
  let copy-number = state("ft-copy", 0)

  set text(font: sans, size: 10pt, lang: "it")
  set par(leading: 0.72em, spacing: 0.95em, justify: true)
  show math.equation: set text(font: "New Computer Modern Math")
  show math.equation: it => {
    show "‚": math.class("normal", ",")
    it
  }
  show math.equation.where(block: true): set block(spacing: 0.9em)

  let dots(width) = box(width: width, repeat(gap: 2pt)[.])
  let score-box(x) = box(width: score-width, height: 4.2mm, fill: tint, inset: (right: 1.4mm), align(right + horizon, text(font: mono, size: 7.5pt, if x == none { "/" } else { score(x) })))
  // On the first line of a text, whatever its height
  let beside(dx, body) = box(width: 0pt, height: 0pt, place(top + left, dx: dx, body))
  let filled(body, v) = if std.type(body) == function { body(v) } else { body }
  let has-name = [Nome e cognome: ]

  let solution(body, v) = if teacher and body != none {
    block(width: 100%, fill: tint.lighten(35%), inset: (x: 1mm, y: 1.6mm), above: 0.7em, below: 0.7em, {
      text(size: 8.5pt, weight: "bold", fill: colour)[Soluzione]
      parbreak()
      set text(size: 9pt)
      filled(body, v)
    })
  }

  let marks(level) = if teacher and level > 0 {
    beside(-label-width - 7.4mm, box(width: 7mm, for i in range(3) { place(dx: i * 2.2mm, dy: -2.2mm, rect(width: 2mm, height: 2mm, fill: if i < level { colour } else { colour.lighten(70%) })) }))
  }

  let letter(i, right) = {
    let l = upper(nth-letter(i))
    let ink = if right { colour } else { black }
    let framed(fill, stroke, ink) = box(width: 4mm, height: 4mm, baseline: 0.75mm, fill: fill, stroke: stroke, align(center + horizon, text(size: 7.5pt, weight: "bold", fill: ink, l)))
    if labels == "boxed" { framed(if right { tint }, 0.8pt + ink, ink) }
    else if labels == "box" { framed(ink, 0.8pt + ink, white) }
    else { text(weight: "bold", fill: ink, l + ")") }
  }

  // Four in a row, two or one, as they fit
  let choices(list, v, width) = context {
    let cells = list.enumerate().map(((i, c)) => (letter(i, teacher and c.right), filled(c.body, v)))
    let widest = calc.max(..cells.map(c => measure(c.at(1)).width)) + 9mm
    let columns = (list.len(), 2, 1).find(n => n == 1 or (n <= 4 and widest * n <= width))
    block(above: 0.75em, below: 0.6em, table-grid(
      columns: (1fr,) * columns, row-gutter: 0.75em, column-gutter: 2mm,
      ..cells.map(((l, c)) => table-grid(columns: (6mm, 1fr), l, par(justify: false, c)))))
  }

  let one-copy(copy) = {
    let total = 0
    let bonus = 0
    let quizzes = ()
    let number = 0

    /* The heading */
    copy-number.update(copy)
    counter(page).update(1)
    let version-mark = if copies > 1 { text(fill: luma(150), size: 9pt)[ \##copy] }
    table-grid(columns: (1fr, 14mm), column-gutter: 5mm, align: (left + horizon, right),
      {
        set par(justify: false)
        table-grid(columns: (1fr, auto), column-gutter: 3mm, align: (left + bottom, right + bottom),
          [#text(size: 14pt, weight: "bold")[#type di #name] #h(2mm) #text(size: 11pt, title)],
          [#if class != "" [*Classe #class*]#version-mark#if date != "" [#text(fill: luma(150))[ | ]#date]])
        v(1.5mm)
        [#has-name #box(width: 1fr, repeat(gap: 2pt)[.])]
        if timing [ #text(fill: luma(150))[|] Inizio: #dots(9mm) → Fine: #dots(9mm) #text(fill: luma(150))[|] Consegna: #dots(9mm)]
        let kind = if dsa != "" { lower(dsa) } else if reduced { "dsa" }
        if kind != none or recovery != "" {
          v(0.5mm)
          let tick(words) = box[#box(width: 2mm, height: 2mm, stroke: 0.5pt) #words]
          text(size: 7.5pt, {
            if kind == "dsa" [#tick[Schemi e calcolatrice] #h(3mm) #tick[Riduzione es./tempo aggiuntivo] #h(3mm) #tick[Compensazione #dots(12mm)]]
            else if kind != none [#tick[Uso della calcolatrice] #h(3mm) #tick[Uso di schemi/mappe] #h(3mm) #tick[Riduzione es./tempo aggiuntivo]]
            h(1fr)
            if recovery != "" [recupero del #recovery]
          })
        }
      },
      table(columns: 14mm, rows: (4.6mm, 11mm), align: center + horizon, stroke: 0.6pt, inset: 0pt, text(size: 9pt, weight: "bold")[VOTO], []))
    v(-1mm)
    line(length: 100%, stroke: 0.4pt + luma(140))
    v(4mm)

    /* The exercises */
    for (e, ex) in exercises.pos().enumerate() {
      if not wanted(ex) { continue }
      let list = ex.parts.filter(wanted)
      if ex.parts.len() > 0 and list.len() == 0 { continue }
      if not ex.bonus { number += 1 }
      let mark = if ex.bonus { "EB" } else { "E" + str(number) }
      let values(vars, q) = vars.pairs().enumerate().map(((i, (key, (low, high)))) => (key, low + calc.min(high - low, int(chance(seed, copy, e, q, i, 3) * (high - low + 1))))).to-dict()
      let shared = values(ex.vars, 99)
      let sum = if ex.points != none { ex.points } else { list.map(q => if q.points == none { 0 } else { q.points }).sum(default: 0) }

      let end = {
        solution(ex.sol, shared)
        block(above: 0.8em, below: 0.8em, width: 100%, align(right)[#text(size: 9pt, weight: "bold")[#mark:] #h(1mm) #box(baseline: 1mm, score-box(sum))])
      }
      block(above: 1.6em, below: 1em, sticky: true)[#marks(ex.level)*Esercizio #if ex.bonus [Bonus#super[\*]] else [#number]* #h(2.5mm) #filled(ex.body, shared)]

      // The answers of a question as they come in this copy
      let ordered(q) = {
        let parts = list.at(q).parts
        let free = shuffled(parts.filter(c => not c.fixed), seed, copy, e, q)
        for c in parts { (if c.fixed { c } else { free.remove(0) },) }
      }
      let question(q, width) = {
        let it = list.at(q)
        let v = shared + values(it.vars, q)
        let inner = width - label-width - score-width - score-gap
        let quiz = it.parts.len() > 0
        let in-grid = grid and quiz
        let body = block(width: inner, inset: 0pt, {
          marks(it.level)
          beside(-label-width, move(dy: -0.72em, box(width: label-width, strong(nth-letter(q) + "."))))
          if not in-grid { beside(inner + score-gap, move(dy: -3.3mm, score-box(it.points))) }
          filled(it.body, v)
          if quiz { choices(ordered(q), v, inner) }
          if it.lines > 0 { std.v(it.lines * 1.65em) }
          solution(it.sol, v)
        })
        pad(left: label-width, body)
      }
      let one-block(body) = block(breakable: false, above: 1.05em, below: 1.05em, body)
      let indent = 3.5mm

      if list.len() > 0 {
        let with-figure(figure, width, body) = table-grid(columns: (46mm, 1fr), column-gutter: 7mm, align: horizon, figure, body)
        if ex.figure != none {
          one-block(pad(left: indent, with-figure(ex.figure, page-width, range(list.len()).map(q => one-block(question(q, page-width - 53mm - indent))).join())) + end)
        } else if ex.columns > 1 {
          let gap = if teacher { 8mm } else { 4mm }
          let width = (page-width - indent - gap * (ex.columns - 1)) / ex.columns
          block(above: 1em, below: 1em, sticky: true, pad(left: indent, table-grid(columns: (width,) * ex.columns, column-gutter: gap, row-gutter: 1.2em, align: top, ..range(list.len()).map(q => question(q, width)))))
          end
        } else {
          for (q, it) in list.enumerate() {
            one-block(pad(left: indent, if it.figure != none { with-figure(it.figure, page-width, question(q, page-width - 53mm - indent)) } else { question(q, page-width - indent) }) + if q == list.len() - 1 { end })
          }
        }
        for (q, it) in list.enumerate() { if it.parts.len() > 0 { quizzes.push((mark.slice(1) + nth-letter(q), it.points, ordered(q).position(c => c.right))) } }
      } else {
        block(breakable: false, width: 100%, above: 0pt, below: 0pt, {
          if ex.figure != none { align(center, ex.figure) }
          v(ex.lines * 1.65em)
          end
        })
      }

      if ex.bonus {
        bonus += sum
        text(size: 8pt)[*\** L'esercizio bonus non è obbligatorio e non è necessario svolgerlo per raggiungere il voto massimo.]
      } else { total += sum }
    }

    /* The end */
    v(1fr)
    if grid and quizzes.len() > 0 {
      set text(size: 8.5pt)
      for row in quizzes.chunks(10) {
        block(breakable: false, table(
          columns: (auto,) + (score-width + 2mm,) * row.len(), align: center + horizon, stroke: none, inset: (x: 1mm, y: 0.8mm),
          [], ..row.map(q => strong(q.at(0))), table.hline(stroke: 0.4pt),
          [Risposta], ..row.map(q => box(height: 5.5mm, align(horizon, if teacher and q.at(2) != none { text(weight: "bold", fill: colour, upper(nth-letter(q.at(2)))) }))), table.hline(stroke: 0.4pt),
          [Punti], ..row.map(q => score-box(q.at(1)))))
      }
    }
    let (low, high) = grades
    let range = high - low
    let shown = score(total).slice(1).replace(",", "‚")
    block(breakable: false, width: 100%, {
      place(right + horizon)[*Tot:* #h(1mm) #box(baseline: 1mm, score-box(total))]
      align(center, box(fill: tint, inset: (x: 2mm, y: 1.2mm), $ "voto" = "punti ottenuti" / "punti massimi" dot #range + #low = #h(1.5em) / #shown dot #range + #low = #h(3em) $))
    })
    [#metadata(copy) <ft-end>]
  }

  set page(
    paper: "a4", margin: (top: 15mm, bottom: 17mm, x: 17.5mm),
    footer: context {
      set text(size: 7.5pt, fill: luma(90))
      let copy = copy-number.get()
      let end = query(<ft-end>).at(copy - 1, default: none)
      let pages = if end == none { 1 } else { counter(page).at(end.location()).first() }
      let page = counter(page).get().first()
      let words = (type + " di " + name, if class != "" { "Classe " + class }, if copies > 1 { "Copia #" + str(copy) }, "pag. " + str(page) + "/" + str(pages))
      if page > 1 [#has-name #dots(40mm)]
      h(1fr)
      words.filter(w => w != none).join(" | ")
    },
  )
  for copy in range(1, copies + 1) {
    if copy > 1 { pagebreak() }
    one-copy(copy)
  }
}
