var modChangelogsView = (function () {
  var NEWEST = 10;
  var UNRELEASED = /^unreleased$/i;
  var DEFINITION = /^[ \t]*\[/;

  function text(value) {
    return typeof value === "string" ? value : "";
  }

  // Only a link reference definition parses to nothing, and one starts with
  // `[`. Any other first line is a block, so most bodies need no parse here.
  function hasContent(body) {
    var lines = text(body).split(/\r\n|\r|\n/);
    var i = 0;
    while (i < lines.length && /^[ \t]*$/.test(lines[i])) {
      i++;
    }
    if (i === lines.length) {
      return false;
    }
    return (
      !DEFINITION.test(lines[i]) ||
      modChangelogsChangelog.parseBlocks(body).length > 0
    );
  }

  // The entries a card lists: released ones with something to show.
  function entries(changelog) {
    return modChangelogsChangelog.split(changelog).filter(function (entry) {
      return !UNRELEASED.test(text(entry.title)) && hasContent(entry.body);
    });
  }

  // One key per entry: two entries with the same heading differ by their
  // order.
  function keys(list) {
    var seen = Object.create(null);
    return list.map(function (entry) {
      var heading = text(entry.heading);
      seen[heading] = (seen[heading] || 0) + 1;
      return heading + "\n" + seen[heading];
    });
  }

  function label(entry, fallback) {
    var parts = [text(entry.version), text(entry.title)].filter(Boolean);
    return parts.length ? parts.join(" ") : fallback;
  }

  // Changelogs list the newest entry first.
  function visible(list, all) {
    return all ? list : list.slice(0, NEWEST);
  }

  function hidden(list, all) {
    return all ? 0 : Math.max(0, list.length - NEWEST);
  }

  function element(doc, tag, className) {
    var node = doc.createElement(tag);
    if (className) {
      node.className = className;
    }
    return node;
  }

  function textNode(doc, value) {
    return doc.createTextNode(text(value));
  }

  function inlines(doc, nodes, parent) {
    (nodes || []).forEach(function (node) {
      parent.appendChild(inline(doc, node));
    });
    return parent;
  }

  // The parser makes links only to http and https addresses.
  function link(doc, node) {
    var anchor = element(doc, "a", "mod-changelogs-link");
    anchor.setAttribute("href", text(node.href));
    return inlines(doc, node.children, anchor);
  }

  function inline(doc, node) {
    var code;
    switch (node.type) {
      case "strong":
      case "em":
        return inlines(doc, node.children, element(doc, node.type));
      case "code":
        code = element(doc, "code");
        code.appendChild(textNode(doc, node.text));
        return code;
      case "link":
        return link(doc, node);
      default:
        return textNode(doc, node.text);
    }
  }

  function list(doc, node) {
    var tag = node.ordered ? "ol" : "ul";
    var parent = element(doc, tag);
    if (node.ordered && typeof node.start === "number" && node.start !== 1) {
      parent.setAttribute("start", String(node.start));
    }
    (node.items || []).forEach(function (item) {
      parent.appendChild(blocks(doc, item.blocks, element(doc, "li")));
    });
    return parent;
  }

  function code(doc, node) {
    var pre = element(doc, "pre");
    var inner = element(doc, "code");
    inner.appendChild(textNode(doc, node.text));
    pre.appendChild(inner);
    return pre;
  }

  // Entry headings are the card's own rows, so `#` to `###` in a body start
  // at h4.
  function heading(doc, node) {
    var level = Math.min(6, Math.max(4, Number(node.level) + 1) || 4);
    return inlines(doc, node.inline, element(doc, "h" + level));
  }

  function block(doc, node) {
    switch (node.type) {
      case "heading":
        return heading(doc, node);
      case "list":
        return list(doc, node);
      case "code":
        return code(doc, node);
      default:
        return inlines(doc, node.inline, element(doc, "p"));
    }
  }

  function blocks(doc, nodes, parent) {
    (nodes || []).forEach(function (node) {
      parent.appendChild(block(doc, node));
    });
    return parent;
  }

  // An entry's body as DOM nodes. Text only ever becomes text nodes, so
  // nothing in a changelog can add an element, attribute, or binding.
  function render(body, doc) {
    return blocks(
      doc,
      modChangelogsChangelog.parseBlocks(text(body)),
      doc.createDocumentFragment()
    );
  }

  return {
    newest: NEWEST,
    entries: entries,
    keys: keys,
    label: label,
    visible: visible,
    hidden: hidden,
    render: render,
  };
})();

if (typeof module !== "undefined") {
  module.exports = modChangelogsView;
}
