var modChangelogsChangelog = (function () {
  var PUNCTUATION = "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~";
  var HEADING = /^ {0,3}(#{1,6})(?=[ \t]|$)/;
  var FENCE = /^( {0,3})(`{3,}|~{3,})/;
  var ITEM = /^( *)([-*+]|(\d{1,9})([.)]))(?= |$)/;
  var DATE = /(^|\D)(\d{4})([-/])(\d{2})\3(\d{2})(?!\d)/;
  var VERSION =
    /^\[?[vV]?(\d+(?:\.\d+)+(?:-[0-9A-Za-z.]+)?)(?![0-9A-Za-z.])\]?/;
  var SHORT_VERSION = /^\[?[vV](\d+)(?![0-9A-Za-z.])\]?/;
  var TITLE_EDGE = /[\s\-\u2013\u2014:|,()[\]]/;
  var URL_END = /[.,:;!?'"*_~]/;
  var AUTOLINK = /^<(https?:\/\/[^\s<>]+)>/i;
  var URL = /^https?:\/\/[^\s<>]+/i;
  var LINK_TARGET =
    /^\(\s*(https?:\/\/[^\s()<>]+(?:\([^\s()<>]*\)[^\s()<>]*)*)\s*(?:(?:"[^"]*"|'[^']*')\s*)?\)/i;
  var WORD = /[0-9A-Za-z]/;
  var SPACE = /\s/;

  function spaces(count) {
    var out = "";
    while (out.length < count) {
      out += " ";
    }
    return out;
  }

  // Leading tabs count to the next multiple of four columns, as in CommonMark.
  function expandIndent(line) {
    var lead = /^[ \t]*/.exec(line)[0];
    var column = 0;
    var i;
    if (lead.indexOf("\t") < 0) {
      return line;
    }
    for (i = 0; i < lead.length; i++) {
      column = lead.charAt(i) === "\t" ? column + 4 - (column % 4) : column + 1;
    }
    return spaces(column) + line.slice(lead.length);
  }

  function toLines(text) {
    var lines = String(text === undefined || text === null ? "" : text)
      .replace(/^\uFEFF/, "")
      .split(/\r\n|\r|\n/);
    var i;
    for (i = 0; i < lines.length; i++) {
      lines[i] = expandIndent(lines[i]);
    }
    return lines;
  }

  function isBlank(line) {
    return line.trim() === "";
  }

  function indentOf(line) {
    return /^ */.exec(line)[0].length;
  }

  // Trims the characters `edge` matches from the end of `text`, and from its
  // start too when `fromStart` is set.
  function trimWith(text, edge, fromStart) {
    var start = 0;
    var end = text.length;
    while (fromStart && start < end && edge.test(text.charAt(start))) {
      start++;
    }
    while (end > start && edge.test(text.charAt(end - 1))) {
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
    text = line.slice(match[0].length).trim();
    end = text.length;
    while (end > 0 && text.charAt(end - 1) === "#") {
      end--;
    }
    // A closing run of # needs a space before it, or to be all there is.
    if (end === 0 || (end < text.length && SPACE.test(text.charAt(end - 1)))) {
      text = text.slice(0, end).trim();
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
    rest = line.slice(match[0].length);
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
      text: rest.trim(),
    };
  }

  function sameList(a, b) {
    return a.ordered === b.ordered && a.marker === b.marker;
  }

  function startsBlock(line) {
    return (
      heading(line) !== null || fence(line) !== null || item(line) !== null
    );
  }

  function takeDate(text) {
    var match = DATE.exec(text);
    var month;
    var day;
    if (!match) {
      return null;
    }
    month = Number.parseInt(match[4], 10);
    day = Number.parseInt(match[5], 10);
    if (month < 1 || month > 12 || day < 1 || day > 31) {
      return null;
    }
    return {
      date: match[2] + "-" + match[4] + "-" + match[5],
      rest:
        text.slice(0, match.index + match[1].length) +
        " " +
        text.slice(match.index + match[0].length),
    };
  }

  function parseHeading(text) {
    var rest = String(text === undefined || text === null ? "" : text);
    var date = takeDate(rest);
    var version = null;
    var title;
    var match;
    if (date) {
      rest = date.rest;
    }
    rest = rest.trim();
    match = VERSION.exec(rest) || SHORT_VERSION.exec(rest);
    if (match) {
      version = match[1];
      rest = rest.slice(match[0].length);
    }
    title = trimWith(rest, TITLE_EDGE, true);
    return {
      version: version,
      date: date ? date.date : null,
      title: title || null,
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

  // The # and ## headings outside fenced code.
  function topHeadings(lines) {
    var heads = [];
    var open = null;
    var found;
    var i;
    for (i = 0; i < lines.length; i++) {
      if (open) {
        open = closesFence(lines[i], open) ? null : open;
      } else {
        open = fence(lines[i]);
        found = open ? null : heading(lines[i]);
        if (found && found.level <= 2) {
          heads.push({ line: i, level: found.level, text: found.text });
        }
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

  function code(lines, at, open, out) {
    var body = [];
    var i = at + 1;
    var strip = new RegExp("^ {0," + open.indent + "}");
    while (i < lines.length && !closesFence(lines[i], open)) {
      body.push(lines[i].replace(strip, ""));
      i++;
    }
    out.push({ type: "code", info: open.info, text: body.join("\n") });
    return i < lines.length ? i + 1 : i;
  }

  function listItem(lines, at, first) {
    var content = [first.text];
    var blanks = 0;
    var i = at + 1;
    var line;
    while (i < lines.length) {
      line = lines[i];
      if (isBlank(line)) {
        blanks++;
      } else if (indentOf(line) >= first.offset) {
        for (; blanks > 0; blanks--) {
          content.push("");
        }
        content.push(line.slice(first.offset));
      } else if (
        blanks === 0 &&
        !startsBlock(line) &&
        !isBlank(content[content.length - 1])
      ) {
        // A lazy continuation line: paragraph text that is not indented.
        content.push(line.trim());
      } else {
        break;
      }
      i++;
    }
    return { blocks: blocks(content), next: i };
  }

  function list(lines, at, out) {
    var first = item(lines[at]);
    var node = {
      type: "list",
      ordered: first.ordered,
      start: first.start,
      items: [],
    };
    var i = at;
    var next = first;
    var parsed;
    out.push(node);
    while (next && sameList(next, first)) {
      parsed = listItem(lines, i, next);
      node.items.push({ blocks: parsed.blocks });
      i = parsed.next;
      next = i < lines.length ? item(lines[i]) : null;
    }
    return i;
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

  function paragraph(lines, at, out) {
    var text = [lines[at].trim()];
    var i = at + 1;
    while (i < lines.length && !isBlank(lines[i]) && !interrupts(lines[i])) {
      text.push(lines[i].trim());
      i++;
    }
    out.push({ type: "paragraph", inline: parseInline(text.join(" ")) });
    return i;
  }

  function blocks(lines) {
    var out = [];
    var i = 0;
    var found;
    while (i < lines.length) {
      if (isBlank(lines[i])) {
        i++;
      } else if ((found = fence(lines[i]))) {
        i = code(lines, i, found, out);
      } else if ((found = heading(lines[i]))) {
        out.push({
          type: "heading",
          level: found.level,
          inline: parseInline(found.text),
        });
        i++;
      } else if (item(lines[i])) {
        i = list(lines, i, out);
      } else {
        i = paragraph(lines, i, out);
      }
    }
    return out;
  }

  function parseBlocks(text) {
    return blocks(toLines(text));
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

  // Skips an escape or a code span at `at`, so a search does not look inside one.
  function skip(text, at) {
    var run;
    var end;
    if (
      text.charAt(at) === "\\" &&
      PUNCTUATION.indexOf(text.charAt(at + 1)) >= 0
    ) {
      return at + 2;
    }
    if (text.charAt(at) === "`") {
      run = runLength(text, at, "`");
      end = codeEnd(text, at + run, run);
      return end < 0 ? at + run : end + run;
    }
    return at;
  }

  function closes(text, at, run, from, size) {
    var character = text.charAt(at);
    var fits = size === 2 ? run >= 2 : run === 1;
    return (
      fits &&
      at > from &&
      !SPACE.test(text.charAt(at - 1)) &&
      (character !== "_" || !WORD.test(text.charAt(at + run)))
    );
  }

  function closingDelimiter(text, from, character, size) {
    var i = from;
    var next;
    var run;
    while (i < text.length) {
      next = skip(text, i);
      if (next !== i) {
        i = next;
      } else if (text.charAt(i) === character) {
        run = runLength(text, i, character);
        if (closes(text, i, run, from, size)) {
          return i;
        }
        i += run;
      } else {
        i++;
      }
    }
    return -1;
  }

  function emphasis(text, at) {
    var character = text.charAt(at);
    var run = runLength(text, at, character);
    var size = run >= 2 ? 2 : 1;
    var after = text.charAt(at + run);
    var close;
    if (
      !after ||
      SPACE.test(after) ||
      (character === "_" && at > 0 && WORD.test(text.charAt(at - 1)))
    ) {
      return null;
    }
    close = closingDelimiter(text, at + size, character, size);
    if (close < 0) {
      return null;
    }
    return {
      node: {
        type: size === 2 ? "strong" : "em",
        children: parseInline(text.slice(at + size, close)),
      },
      end: close + size,
    };
  }

  function labelEnd(text, at) {
    var depth = 0;
    var i = at;
    var next;
    while (i < text.length) {
      next = skip(text, i);
      if (next !== i) {
        i = next;
      } else {
        if (text.charAt(i) === "[") {
          depth++;
        } else if (text.charAt(i) === "]" && --depth === 0) {
          return i;
        }
        i++;
      }
    }
    return -1;
  }

  function linkNode(href, children) {
    return {
      type: "link",
      href: href,
      children: children || [{ type: "text", text: href }],
    };
  }

  function link(text, at) {
    var end = labelEnd(text, at);
    var target;
    var label;
    if (end < 0) {
      return null;
    }
    target = LINK_TARGET.exec(text.slice(end + 1));
    if (!target) {
      return null;
    }
    label = text.slice(at + 1, end);
    return {
      node: linkNode(target[1], label.trim() ? parseInline(label) : null),
      end: end + 1 + target[0].length,
    };
  }

  function autolink(text, at) {
    var match = AUTOLINK.exec(text.slice(at));
    return match
      ? { node: linkNode(match[1]), end: at + match[0].length }
      : null;
  }

  function bareUrl(text, at) {
    var match;
    var url;
    if (at > 0 && WORD.test(text.charAt(at - 1))) {
      return null;
    }
    match = URL.exec(text.slice(at));
    if (!match) {
      return null;
    }
    url = trimWith(match[0], URL_END, false);
    while (
      url.charAt(url.length - 1) === ")" &&
      url.split("(").length < url.split(")").length
    ) {
      url = trimWith(url.slice(0, -1), URL_END, false);
    }
    if (!/^https?:\/\/[0-9A-Za-z]/i.test(url)) {
      return null;
    }
    return { node: linkNode(url), end: at + url.length };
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
    return { node: { type: "code", text: body }, end: end + run };
  }

  function token(text, at) {
    var character = text.charAt(at);
    if (character === "`") {
      return codeSpan(text, at);
    }
    if (character === "[") {
      return link(text, at);
    }
    if (character === "<") {
      return autolink(text, at);
    }
    if (character === "h" || character === "H") {
      return bareUrl(text, at);
    }
    if (character === "*" || character === "_") {
      return emphasis(text, at);
    }
    return null;
  }

  function parseInline(text) {
    var source = String(text === undefined || text === null ? "" : text);
    var nodes = [];
    var plain = "";
    var i = 0;
    var character;
    var found;
    var run;
    while (i < source.length) {
      character = source.charAt(i);
      found = token(source, i);
      if (
        character === "\\" &&
        PUNCTUATION.indexOf(source.charAt(i + 1)) >= 0
      ) {
        plain += source.charAt(i + 1);
        i += 2;
      } else if (found) {
        if (plain) {
          nodes.push({ type: "text", text: plain });
          plain = "";
        }
        nodes.push(found.node);
        i = found.end;
      } else {
        // An unmatched run stays literal as a whole, not one character at a time.
        run =
          "`*_".indexOf(character) >= 0 ? runLength(source, i, character) : 1;
        plain += source.slice(i, i + run);
        i += run;
      }
    }
    if (plain) {
      nodes.push({ type: "text", text: plain });
    }
    return nodes;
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
