var modChangelogsChangelog = (function () {
  var PUNCTUATION = "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~";
  // Lists and emphasis nested deeper than this stay as text, so code that walks
  // the tree cannot run out of stack.
  var NESTING = 16;
  var PAIRS = { "(": ")", "[": "]" };
  var HEADING = /^ {0,3}(#{1,6})(?=[ \t]|$)/;
  var FENCE = /^( {0,3})(`{3,}|~{3,})/;
  var ITEM = /^( {0,3})([-*+]|(\d{1,9})([.)]))(?=[ \t]|$)/;
  var DEFINITION_LABEL = /^ {0,3}\[/;
  var SCHEME = /^https?:\/\//i;
  var DEFINITION_TITLE = /^(?:"[^"]*"|'[^']*'|\([^)]*\))$/;
  var DATE = /(^|\D)(\d{4})([-/])(\d{2})\3(\d{2})(?!\d)/;
  var VERSION =
    /^\[?[vV]?(\d+(?:\.\d+)+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)(?![0-9A-Za-z.])\]?/;
  var SHORT_VERSION = /^\[?[vV](\d+)(?![0-9A-Za-z.])\]?/;
  var SEPARATOR = /[\s\-\u2013\u2014:|,]/;
  var URL_END = /[.,:;!?'"*_~]/;
  var AUTOLINK = /^<(https?:\/\/[^\s<>]+)>/i;
  var BARE_URL = /^https?:\/\/[0-9a-z][^\s<>]*/i;
  var DESTINATION = /^https?:\/\/[^\s()<>]+(?:\([^\s()<>]*\)[^\s()<>]*)*/i;
  var LINK_TITLE = /^(?:"[^"]*"|'[^']*')/;
  var WORD = /[0-9A-Za-z]/;
  var SPACE = /\s/;
  // CommonMark's block structure counts only spaces and tabs as blank.
  var BLANK = /^[ \t]*$/;

  function spaces(count) {
    var out = "";
    while (out.length < count) {
      out += " ";
    }
    return out;
  }

  // Leading tabs count to the next multiple of four columns, as in CommonMark.
  // `start` is the column the text starts at.
  function expandIndent(line, start) {
    var lead = /^[ \t]*/.exec(line)[0];
    var column = start;
    var i;
    if (lead.indexOf("\t") < 0) {
      return line;
    }
    for (i = 0; i < lead.length; i++) {
      column = lead.charAt(i) === "\t" ? column + 4 - (column % 4) : column + 1;
    }
    return spaces(column - start) + line.slice(lead.length);
  }

  function toLines(text) {
    var lines = String(text === undefined || text === null ? "" : text)
      .replace(/^\uFEFF/, "")
      .split(/\r\n|\r|\n/);
    var i;
    for (i = 0; i < lines.length; i++) {
      lines[i] = expandIndent(lines[i], 0);
    }
    return lines;
  }

  function isBlank(line) {
    return BLANK.test(line);
  }

  function indentOf(line) {
    return /^ */.exec(line)[0].length;
  }

  // Trims the characters `edge` matches from the end of `text`, and from its
  // start too when `fromStart` is set.
  function trimWith(text, edge, fromStart) {
    var start = 0;
    var end = text.length;
    if (fromStart) {
      while (start < end && edge.test(text.charAt(start))) {
        start++;
      }
    }
    while (end > start && edge.test(text.charAt(end - 1))) {
      end--;
    }
    return text.slice(start, end);
  }

  function isTabOrSpace(character) {
    return character === " " || character === "\t";
  }

  function strip(text) {
    var start = 0;
    var end = text.length;
    while (start < end && isTabOrSpace(text.charAt(start))) {
      start++;
    }
    while (end > start && isTabOrSpace(text.charAt(end - 1))) {
      end--;
    }
    return text.slice(start, end);
  }

  function heading(line) {
    var match = HEADING.exec(line);
    var text;
    var end;
    if (!match) {
      return null;
    }
    text = strip(line.slice(match[0].length));
    end = text.length;
    while (end > 0 && text.charAt(end - 1) === "#") {
      end--;
    }
    // A closing run of # needs a space before it, or to be all there is.
    if (
      end === 0 ||
      (end < text.length && isTabOrSpace(text.charAt(end - 1)))
    ) {
      text = strip(text.slice(0, end));
    }
    return { level: match[1].length, text: text };
  }

  function fence(line) {
    var match = FENCE.exec(line);
    var info;
    if (!match) {
      return null;
    }
    info = line.slice(match[0].length);
    if (match[2].charAt(0) === "`" && info.indexOf("`") >= 0) {
      return null;
    }
    return {
      indent: match[1].length,
      marker: match[2],
      info: info.trim().split(/\s+/)[0],
    };
  }

  function closesFence(line, open) {
    var match = FENCE.exec(line);
    return (
      match !== null &&
      match[2].charAt(0) === open.marker.charAt(0) &&
      match[2].length >= open.marker.length &&
      isBlank(line.slice(match[0].length))
    );
  }

  function item(line) {
    var match = ITEM.exec(line);
    var rest;
    var gap;
    if (!match) {
      return null;
    }
    rest = expandIndent(line.slice(match[0].length), match[0].length);
    gap = indentOf(rest);
    // Past four spaces the content starts after one: the rest is indentation.
    if (gap === 0 || gap > 4 || isBlank(rest)) {
      gap = 1;
    }
    return {
      ordered: match[3] !== undefined,
      marker: match[4] || match[2],
      start: match[3] === undefined ? null : Number.parseInt(match[3], 10),
      offset: match[0].length + gap,
      text: strip(rest),
    };
  }

  function sameList(a, b) {
    return a.ordered === b.ordered && a.marker === b.marker;
  }

  // CommonMark: only a non-empty bullet, or a numbered item from 1, ends a
  // paragraph without a blank line.
  function interrupts(line) {
    var next = item(line);
    return (
      heading(line) !== null ||
      fence(line) !== null ||
      (next !== null && next.text !== "" && (!next.ordered || next.start === 1))
    );
  }

  // A backslash escapes the punctuation after it, so a scan steps over both.
  function stepOver(line, at) {
    return line.charAt(at) === "\\" && isPunctuation(line.charAt(at + 1))
      ? at + 2
      : at + 1;
  }

  // The index after a definition's `[label]:`, or -1.
  function definitionLabel(line) {
    var open = DEFINITION_LABEL.exec(line);
    var i;
    if (!open) {
      return -1;
    }
    i = open[0].length;
    while (
      i < line.length &&
      line.charAt(i) !== "]" &&
      line.charAt(i) !== "["
    ) {
      i = stepOver(line, i);
    }
    return line.charAt(i) === "]" &&
      line.charAt(i + 1) === ":" &&
      strip(line.slice(open[0].length, i)) !== ""
      ? i + 2
      : -1;
  }

  function isSpaceOrControl(character) {
    var code = character.charCodeAt(0);
    return code <= 32 || code === 127;
  }

  // CommonMark's destinations: `<...>` with no other angle bracket in it, or
  // text with no space or control character and balanced parentheses.
  function angleDestination(line, at) {
    var i = at + 1;
    while (
      i < line.length &&
      line.charAt(i) !== ">" &&
      line.charAt(i) !== "<"
    ) {
      i = stepOver(line, i);
    }
    return line.charAt(i) === ">"
      ? { href: line.slice(at + 1, i), end: i + 1 }
      : null;
  }

  function destination(line, at) {
    var i = at;
    var depth = 0;
    if (line.charAt(at) === "<") {
      return angleDestination(line, at);
    }
    while (i < line.length && !isSpaceOrControl(line.charAt(i))) {
      if (line.charAt(i) === "(") {
        depth++;
      } else if (line.charAt(i) === ")") {
        depth--;
      }
      if (depth < 0) {
        return null;
      }
      i = stepOver(line, i);
    }
    return depth === 0 ? { href: line.slice(at, i), end: i } : null;
  }

  // A link reference definition to an `http` or `https` address, as Keep a
  // Changelog ends a file with.
  function definition(line) {
    var at = definitionLabel(line);
    var target;
    var rest;
    if (at < 0) {
      return false;
    }
    while (isTabOrSpace(line.charAt(at))) {
      at++;
    }
    target = destination(line, at);
    if (!target || !SCHEME.test(target.href)) {
      return false;
    }
    rest = line.slice(target.end);
    return (
      strip(rest) === "" ||
      (isTabOrSpace(rest.charAt(0)) && DEFINITION_TITLE.test(strip(rest)))
    );
  }

  function takeDate(text) {
    var match = DATE.exec(text);
    var month;
    var day;
    var before;
    var after;
    if (!match) {
      return null;
    }
    month = Number.parseInt(match[4], 10);
    day = Number.parseInt(match[5], 10);
    if (month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }
    before = trimWith(text.slice(0, match.index + match[1].length), SPACE);
    after = text.slice(match.index + match[0].length).replace(/^\s+/, "");
    // A date in brackets takes its brackets with it.
    if (PAIRS[before.slice(-1)] === after.charAt(0)) {
      before = before.slice(0, -1);
      after = after.slice(1);
    }
    return {
      date: match[2] + "-" + match[4] + "-" + match[5],
      rest: before + " " + after,
    };
  }

  // Whether the bracket that opens `text` is the one its last character closes.
  function wrapped(text) {
    var open = text.charAt(0);
    var depth = 0;
    var i;
    if (text.length < 2 || PAIRS[open] !== text.charAt(text.length - 1)) {
      return false;
    }
    for (i = 0; i < text.length - 1; i++) {
      depth += text.charAt(i) === open ? 1 : 0;
      depth -= text.charAt(i) === PAIRS[open] ? 1 : 0;
      if (depth === 0) {
        return false;
      }
    }
    return true;
  }

  function title(text) {
    var out = trimWith(text, SEPARATOR, true);
    if (wrapped(out)) {
      out = trimWith(out.slice(1, -1), SEPARATOR, true);
    }
    return out || null;
  }

  function plainText(nodes) {
    return nodes
      .map(function (node) {
        return node.children ? plainText(node.children) : node.text;
      })
      .join("");
  }

  function parseHeading(text) {
    var rest = plainText(parseInline(text));
    var date = takeDate(rest);
    var match;
    if (date) {
      rest = date.rest;
    }
    rest = rest.trim();
    match = VERSION.exec(rest) || SHORT_VERSION.exec(rest);
    return {
      version: match ? match[1] : null,
      date: date ? date.date : null,
      title: title(match ? rest.slice(match[0].length) : rest),
    };
  }

  function entry(headingText, lines) {
    var first = 0;
    var last = lines.length - 1;
    var parsed = parseHeading(headingText);
    while (first <= last && isBlank(lines[first])) {
      first++;
    }
    while (last >= first && isBlank(lines[last])) {
      last--;
    }
    return {
      heading: headingText,
      version: parsed.version,
      date: parsed.date,
      title: parsed.title,
      body: lines.slice(first, last + 1).join("\n"),
    };
  }

  // The # and ## headings that are blocks of the file itself, not inside fenced
  // code or a list item. It walks the lines as `blocks` does.
  function topHeadings(lines) {
    var heads = [];
    var i = 0;
    var fenced;
    var head;
    while (i < lines.length) {
      fenced = fence(lines[i]);
      head = heading(lines[i]);
      if (isBlank(lines[i])) {
        i++;
      } else if (fenced) {
        i = fenceClose(lines, i, fenced) + 1;
      } else if (head) {
        if (head.level <= 2) {
          heads.push({ line: i, level: head.level, text: head.text });
        }
        i++;
      } else if (item(lines[i])) {
        i = listItems(lines, i, 0).next;
      } else {
        i = paragraphEnd(lines, i);
      }
    }
    return heads;
  }

  // An entry starts at each ## heading, or at each # heading when there is no ##.
  // Text before the first entry is the file's own title and introduction.
  function split(text) {
    var lines = toLines(text);
    var heads = topHeadings(lines);
    var level = heads.some(function (head) {
      return head.level === 2;
    })
      ? 2
      : 1;
    var starts = heads.filter(function (head) {
      return head.level === level;
    });
    if (starts.length === 0) {
      return lines.join("").trim() ? [entry("", lines)] : [];
    }
    return starts.map(function (start, i) {
      var end = i + 1 < starts.length ? starts[i + 1].line : lines.length;
      return entry(start.text, lines.slice(start.line + 1, end));
    });
  }

  // The line that closes the fence opened at `at`, or the end of the lines.
  function fenceClose(lines, at, open) {
    var i = at + 1;
    while (i < lines.length && !closesFence(lines[i], open)) {
      i++;
    }
    return i;
  }

  function code(lines, at, open, out) {
    var close = fenceClose(lines, at, open);
    var strip = new RegExp("^ {0," + open.indent + "}");
    out.push({
      type: "code",
      info: open.info,
      text: lines
        .slice(at + 1, close)
        .map(function (line) {
          return line.replace(strip, "");
        })
        .join("\n"),
    });
    return close + 1;
  }

  function startsBlock(line) {
    return (
      heading(line) !== null || fence(line) !== null || item(line) !== null
    );
  }

  // Opens the blocks that `text` starts in the innermost level: the items it
  // nests, then a fence, a heading, or paragraph text.
  function start(levels, text, depth) {
    var top = levels[levels.length - 1];
    var rest = text;
    var inner = depth + levels.length < NESTING ? item(rest) : null;
    while (inner) {
      top = { column: top.column + inner.offset, open: null, paragraph: false };
      levels.push(top);
      rest = inner.text;
      inner = depth + levels.length < NESTING ? item(rest) : null;
    }
    top.open = fence(rest);
    top.paragraph = !top.open && !heading(rest) && !isBlank(rest);
  }

  // Follows an item's content, one line that is not blank at a time, as `blocks`
  // will read it. Each level
  // is the item or an item open inside it: the column its content starts at,
  // the fence open in it, and whether its last line is paragraph text.
  function follow(levels, line, depth) {
    var top = levels[levels.length - 1];
    var k = levels.length - 1;
    var text;
    while (k > 0 && indentOf(line) < levels[k].column) {
      k--;
    }
    if (k < levels.length - 1) {
      // Too little indented for the inner items, the line still continues
      // their paragraph unless it starts a block of its own.
      if (top.paragraph && !startsBlock(line.slice(levels[k].column))) {
        return;
      }
      levels.splice(k + 1);
      top = levels[k];
      top.paragraph = false;
    }
    text = line.slice(top.column);
    if (top.open) {
      top.open = closesFence(text, top.open) ? null : top.open;
    } else if (!top.paragraph || interrupts(text)) {
      start(levels, text, depth);
    }
  }

  // The content of the item that starts at `at`, without its marker or
  // indentation, and the line after the item. `depth` is the list's.
  function itemLines(lines, at, first, depth) {
    var content = [first.text];
    var levels = [{ column: 0, open: null, paragraph: false }];
    var top;
    var blanks = 0;
    var i = at + 1;
    var line;
    start(levels, first.text, depth);
    while (i < lines.length) {
      line = lines[i];
      top = levels[levels.length - 1];
      if (isBlank(line)) {
        blanks++;
        top.paragraph = false;
      } else if (indentOf(line) >= first.offset) {
        for (; blanks > 0; blanks--) {
          content.push("");
        }
        content.push(line.slice(first.offset));
        follow(levels, line.slice(first.offset), depth);
      } else if (top.paragraph && !startsBlock(line)) {
        // A lazy line. Indented past the innermost open item, it continues
        // that item's paragraph however deep the item is.
        content.push(spaces(top.column + 4) + strip(line));
      } else {
        break;
      }
      i++;
    }
    return { content: content, next: i };
  }

  function listItems(lines, at, depth) {
    var first = item(lines[at]);
    var items = [];
    var next = first;
    var i = at;
    var taken;
    while (next && sameList(next, first)) {
      taken = itemLines(lines, i, next, depth);
      items.push(taken.content);
      i = taken.next;
      next = i < lines.length ? item(lines[i]) : null;
    }
    return { first: first, items: items, next: i };
  }

  function list(lines, at, out, depth) {
    var found = listItems(lines, at, depth);
    out.push({
      type: "list",
      ordered: found.first.ordered,
      start: found.first.start,
      items: found.items.map(function (content) {
        return { blocks: blocks(content, depth + 1) };
      }),
    });
    return found.next;
  }

  function paragraphEnd(lines, at) {
    var i = at + 1;
    while (i < lines.length && !isBlank(lines[i]) && !interrupts(lines[i])) {
      i++;
    }
    return i;
  }

  // Link reference definitions at the start of a paragraph are left out:
  // links here are inline only. As in CommonMark, the indent of a
  // continuation line does not count, but the first line's does.
  function paragraph(lines, at, out) {
    var end = paragraphEnd(lines, at);
    var start = at;
    var text;
    while (
      start < end &&
      definition(start === at ? lines[start] : strip(lines[start]))
    ) {
      start++;
    }
    text = lines.slice(start, end);
    if (text.length > 0) {
      out.push({
        type: "paragraph",
        inline: parseInline(
          text
            .map(function (line) {
              return strip(line);
            })
            .join(" ")
        ),
      });
    }
    return end;
  }

  function blocks(lines, depth) {
    var out = [];
    var i = 0;
    var fenced;
    var head;
    while (i < lines.length) {
      fenced = fence(lines[i]);
      head = heading(lines[i]);
      if (isBlank(lines[i])) {
        i++;
      } else if (fenced) {
        i = code(lines, i, fenced, out);
      } else if (head) {
        out.push({
          type: "heading",
          level: head.level,
          inline: parseInline(head.text),
        });
        i++;
      } else if (depth < NESTING && item(lines[i])) {
        i = list(lines, i, out, depth);
      } else {
        i = paragraph(lines, i, out);
      }
    }
    return out;
  }

  function parseBlocks(text) {
    return blocks(toLines(text), 0);
  }

  function runLength(text, at, character) {
    var end = at;
    while (text.charAt(end) === character) {
      end++;
    }
    return end - at;
  }

  // The end of the code span whose opening backtick run is `run` long, or -1.
  function codeEnd(text, from, run) {
    var i = from;
    var length;
    while (i < text.length) {
      if (text.charAt(i) === "`") {
        length = runLength(text, i, "`");
        if (length === run) {
          return i;
        }
        i += length;
      } else {
        i++;
      }
    }
    return -1;
  }

  function isPunctuation(character) {
    return character !== "" && PUNCTUATION.indexOf(character) >= 0;
  }

  function escaped(text, at) {
    return text.charAt(at) === "\\" && isPunctuation(text.charAt(at + 1));
  }

  // Skips an escape or a code span at `at`, so a search does not look inside one.
  function skip(text, at) {
    var run;
    var end;
    if (escaped(text, at)) {
      return at + 2;
    }
    if (text.charAt(at) === "`") {
      run = runLength(text, at, "`");
      end = codeEnd(text, at + run, run);
      return end < 0 ? at + run : end + run;
    }
    return at;
  }

  // The `]` that closes the `[` at `at`, or -1. A search records the answer for
  // each `[` it passes, so a text of unclosed brackets is searched once.
  function labelEnd(scan, at) {
    var text = scan.text;
    var open = [];
    var i = at;
    var next;
    if (scan.pairs[at] !== undefined) {
      return scan.pairs[at];
    }
    while (i < text.length) {
      next = skip(text, i);
      if (next === i && text.charAt(i) === "[") {
        open.push(i);
      } else if (next === i && text.charAt(i) === "]") {
        scan.pairs[open.pop()] = i;
        if (open.length === 0) {
          return i;
        }
      }
      i = next === i ? i + 1 : next;
    }
    open.forEach(function (start) {
      scan.pairs[start] = -1;
    });
    return -1;
  }

  function linkNode(href, children) {
    return {
      type: "link",
      href: href,
      children: children || [{ type: "text", text: href }],
    };
  }

  function skipSpace(text, at) {
    var i = at;
    while (SPACE.test(text.charAt(i))) {
      i++;
    }
    return i;
  }

  // The `(address "title")` that follows a link's text at `at`, or null.
  function linkTarget(text, at) {
    var i = skipSpace(text, at + 1);
    var href = DESTINATION.exec(text.slice(i));
    var title;
    if (text.charAt(at) !== "(" || !href) {
      return null;
    }
    i = skipSpace(text, i + href[0].length);
    title = LINK_TITLE.exec(text.slice(i));
    if (title) {
      i = skipSpace(text, i + title[0].length);
    }
    return text.charAt(i) === ")" ? { href: href[0], end: i + 1 } : null;
  }

  // A link's text is read with links off, so a link never holds another.
  function link(scan, at) {
    var end = labelEnd(scan, at);
    var target = end < 0 ? null : linkTarget(scan.text, end + 1);
    var label;
    if (!target) {
      return null;
    }
    label = scan.text.slice(at + 1, end);
    label = label.trim() ? inline(label, false) : { nodes: null, depth: 0 };
    return {
      node: linkNode(target.href, label.nodes),
      depth: label.depth + 1,
      end: target.end,
    };
  }

  function autolink(text, at) {
    var match = AUTOLINK.exec(text.slice(at));
    return match
      ? { node: linkNode(match[1]), depth: 1, end: at + match[0].length }
      : null;
  }

  function bareUrl(text, at) {
    var match;
    var url;
    var excess;
    if (at > 0 && WORD.test(text.charAt(at - 1))) {
      return null;
    }
    match = BARE_URL.exec(text.slice(at));
    if (!match) {
      return null;
    }
    url = trimWith(match[0], URL_END);
    // A closing bracket at the end belongs to the text while the address has
    // more of them than opening ones.
    excess = url.split(")").length - url.split("(").length;
    while (excess > 0 && url.charAt(url.length - 1) === ")") {
      url = trimWith(url.slice(0, -1), URL_END);
      excess--;
    }
    return { node: linkNode(url), depth: 1, end: at + url.length };
  }

  function codeSpan(text, at) {
    var run = runLength(text, at, "`");
    var end = codeEnd(text, at + run, run);
    var body;
    if (end < 0) {
      return null;
    }
    body = text.slice(at + run, end);
    if (
      body.length > 2 &&
      body.charAt(0) === " " &&
      body.charAt(body.length - 1) === " " &&
      body.trim() !== ""
    ) {
      body = body.slice(1, -1);
    }
    return { node: { type: "code", text: body }, depth: 0, end: end + run };
  }

  function token(scan, at) {
    var character = scan.text.charAt(at);
    if (character === "`") {
      return codeSpan(scan.text, at);
    }
    if (!scan.links) {
      return null;
    }
    if (character === "[") {
      return link(scan, at);
    }
    if (character === "<") {
      return autolink(scan.text, at);
    }
    if (character === "h" || character === "H") {
      return bareUrl(scan.text, at);
    }
    return null;
  }

  function append(chain, member) {
    member.prev = chain.last;
    member.next = null;
    if (chain.last) {
      chain.last.next = member;
    } else {
      chain.first = member;
    }
    chain.last = member;
    return member;
  }

  function unlink(chain, member) {
    if (member.prev) {
      member.prev.next = member.next;
    } else {
      chain.first = member.next;
    }
    if (member.next) {
      member.next.prev = member.prev;
    } else {
      chain.last = member.prev;
    }
  }

  function flush(scan) {
    if (scan.plain) {
      append(scan.cells, {
        node: { type: "text", text: scan.plain },
        depth: 0,
      });
      scan.plain = "";
    }
  }

  function add(scan, node, depth) {
    flush(scan);
    return append(scan.cells, { node: node, depth: depth });
  }

  // CommonMark's flanking rule. A run can open when the character after it
  // (`inner`) is not a space, and is not punctuation unless the character before
  // it (`outer`) is a space or punctuation too. Swapped, the rule is for closing.
  function flanks(inner, outer) {
    return (
      !SPACE.test(inner) &&
      (!isPunctuation(inner) || SPACE.test(outer) || isPunctuation(outer))
    );
  }

  function delimiterRun(scan, at) {
    var text = scan.text;
    var character = text.charAt(at);
    var run = runLength(text, at, character);
    var before = at > 0 ? text.charAt(at - 1) : " ";
    var after = at + run < text.length ? text.charAt(at + run) : " ";
    var left = flanks(after, before);
    var right = flanks(before, after);
    var star = character === "*";
    var holder = add(scan, { type: "text", text: text.slice(at, at + run) }, 0);
    var open = left && (star || !right || isPunctuation(before));
    var close = right && (star || !left || isPunctuation(after));
    if (open || close) {
      append(scan.stack, {
        cell: holder,
        character: character,
        count: run,
        length: run,
        open: open,
        close: close,
        position: at,
      });
    }
    return at + run;
  }

  function step(scan, at) {
    var text = scan.text;
    var character = text.charAt(at);
    var found;
    var run;
    if (escaped(text, at)) {
      scan.plain += text.charAt(at + 1);
      return at + 2;
    }
    if (character === "*" || character === "_") {
      return delimiterRun(scan, at);
    }
    found = token(scan, at);
    if (found) {
      add(scan, found.node, found.depth);
      return found.end;
    }
    // An unmatched run of backticks stays literal as a whole.
    run = character === "`" ? runLength(text, at, "`") : 1;
    scan.plain += text.slice(at, at + run);
    return at + run;
  }

  function deepest(cells) {
    return cells.reduce(function (most, holder) {
      return Math.max(most, holder.depth);
    }, 0);
  }

  // The nodes of `cells`, with neighbouring text joined and empty text left out.
  function finish(cells) {
    var nodes = [];
    cells.forEach(function (holder) {
      var node = holder.node;
      var last = nodes[nodes.length - 1];
      if (node.type !== "text") {
        nodes.push(node);
      } else if (last && last.type === "text") {
        last.text += node.text;
      } else if (node.text) {
        nodes.push(node);
      }
    });
    return nodes;
  }

  // CommonMark's rule of three, which keeps `*a**b*` from pairing the wrong runs.
  function oddMatch(opener, closer) {
    return (
      (closer.open || opener.close) &&
      closer.length % 3 !== 0 &&
      (opener.length + closer.length) % 3 === 0
    );
  }

  function findOpener(closer, floor) {
    var opener = closer.prev;
    while (opener && opener.position > floor) {
      if (
        opener.character === closer.character &&
        opener.open &&
        !oddMatch(opener, closer)
      ) {
        return opener;
      }
      opener = opener.prev;
    }
    return null;
  }

  // Wraps the cells between two runs in an em or strong node, and gives the run
  // to go on from. Past the nesting limit it gives null, and the rest is text.
  function pair(scan, opener, closer) {
    var used = opener.count >= 2 && closer.count >= 2 ? 2 : 1;
    var inside = [];
    var holder = opener.cell.next;
    var next;
    while (holder !== closer.cell) {
      inside.push(holder);
      holder = holder.next;
    }
    if (deepest(inside) >= NESTING) {
      return null;
    }
    holder = {
      node: { type: used === 2 ? "strong" : "em", children: finish(inside) },
      depth: deepest(inside) + 1,
      prev: opener.cell,
      next: closer.cell,
    };
    opener.cell.next = holder;
    closer.cell.prev = holder;
    opener.cell.node.text = opener.cell.node.text.slice(used);
    closer.cell.node.text = closer.cell.node.text.slice(used);
    opener.count -= used;
    closer.count -= used;
    opener.next = closer;
    closer.prev = opener;
    if (opener.count === 0) {
      unlink(scan.cells, opener.cell);
      unlink(scan.stack, opener);
    }
    if (closer.count > 0) {
      return closer;
    }
    next = closer.next;
    unlink(scan.cells, closer.cell);
    unlink(scan.stack, closer);
    return next;
  }

  function floor(floors, kind) {
    return floors[kind] === undefined ? -1 : floors[kind];
  }

  // A closing run with no opener: later searches of its kind stop before it, and
  // a run that cannot open either leaves the stack.
  function unmatched(scan, closer, floors, kind) {
    floors[kind] = closer.prev ? closer.prev.position : -1;
    if (!closer.open) {
      unlink(scan.stack, closer);
    }
  }

  // CommonMark's emphasis algorithm: each closing run, in order, pairs with the
  // nearest opening run it can. A search that fails sets a floor for the next
  // search of its kind, which keeps the work linear.
  function emphasis(scan) {
    var floors = {};
    var closer = scan.stack.first;
    var opener;
    var kind;
    var next;
    while (closer) {
      kind = closer.character + (closer.length % 3) + closer.open;
      opener = closer.close ? findOpener(closer, floor(floors, kind)) : null;
      if (opener) {
        closer = pair(scan, opener, closer);
      } else {
        next = closer.next;
        if (closer.close) {
          unmatched(scan, closer, floors, kind);
        }
        closer = next;
      }
    }
  }

  function inline(text, links) {
    var scan = {
      text: text,
      links: links,
      plain: "",
      pairs: [],
      cells: { first: null, last: null },
      stack: { first: null, last: null },
    };
    var cells = [];
    var holder;
    var i = 0;
    while (i < text.length) {
      i = step(scan, i);
    }
    flush(scan);
    emphasis(scan);
    for (holder = scan.cells.first; holder; holder = holder.next) {
      cells.push(holder);
    }
    return { nodes: finish(cells), depth: deepest(cells) };
  }

  function parseInline(text) {
    return inline(String(text === undefined || text === null ? "" : text), true)
      .nodes;
  }

  return {
    split: split,
    parseHeading: parseHeading,
    parseBlocks: parseBlocks,
    parseInline: parseInline,
  };
})();

if (typeof module !== "undefined") {
  module.exports = modChangelogsChangelog;
}
