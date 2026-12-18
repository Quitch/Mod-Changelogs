"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

globalThis.modChangelogsChangelog = require("../ui/mods/com.pa.quitch.mod-changelogs/start/changelog_core.js");
const view = require("../ui/mods/com.pa.quitch.mod-changelogs/start/view_core.js");

// Enough of the DOM for render(): elements, text nodes, and fragments, whose
// children move into the parent they are appended to.
function fakeDocument() {
  const node = (tag) => ({
    tag,
    className: "",
    attributes: {},
    children: [],
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
    appendChild(child) {
      if (child.tag === "#fragment") {
        this.children.push(...child.children);
      } else {
        this.children.push(child);
      }
      return child;
    },
  });
  return {
    createElement: node,
    createTextNode: (text) => ({ text }),
    createDocumentFragment: () => node("#fragment"),
  };
}

const escape = (text) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function html(node) {
  if ("text" in node) {
    return escape(node.text);
  }
  const inner = node.children.map(html).join("");
  if (node.tag === "#fragment") {
    return inner;
  }
  const attributes = Object.entries(node.attributes)
    .map(([name, value]) => ` ${name}="${value}"`)
    .join("");
  const className = node.className ? ` class="${node.className}"` : "";
  return `<${node.tag}${className}${attributes}>${inner}</${node.tag}>`;
}

function tags(node, out = []) {
  if (node.children) {
    if (node.tag !== "#fragment") {
      out.push(node.tag);
    }
    node.children.forEach((child) => tags(child, out));
  }
  return out;
}

const render = (body) => view.render(body, fakeDocument());

describe("entries", () => {
  it("leaves out unreleased entries and entries with nothing to show", () => {
    const changelog = [
      "# Changelog",
      "## Unreleased",
      "- coming",
      "## [Unreleased]",
      "- coming",
      "## 2.0.0 - unreleased",
      "- not yet",
      "## v1.2.0 - 2026-12-18",
      "- shipped",
      "## 1.1.0",
      "",
      "   ",
      "## 1.0.1",
      "[1.0.1]: https://example.com/1.0.1",
      "## 1.0.0",
      "[x] a box",
    ].join("\n");
    assert.deepEqual(
      view.entries(changelog).map((entry) => entry.heading),
      ["v1.2.0 - 2026-12-18", "1.0.0"]
    );
  });

  it("keeps an entry with a title and no version", () => {
    assert.deepEqual(
      view.entries("## Initial release\n\nHello.").map((e) => e.title),
      ["Initial release"]
    );
  });
});

describe("keys", () => {
  it("gives each entry its own key, also when headings repeat", () => {
    assert.deepEqual(
      view.keys([
        { heading: "1.0.0" },
        { heading: "__proto__" },
        { heading: "1.0.0" },
        { heading: null },
        {},
      ]),
      ["1.0.0\n1", "__proto__\n1", "1.0.0\n2", "\n1", "\n2"]
    );
  });
});

describe("label", () => {
  it("joins the version and the title, or falls back", () => {
    assert.equal(view.label({ version: "1.2.0", title: null }, "x"), "1.2.0");
    assert.equal(view.label({ version: "2", title: "Big" }, "x"), "2 Big");
    assert.equal(view.label({ version: null, title: "Beta" }, "x"), "Beta");
    assert.equal(view.label({ version: null, title: null }, "x"), "x");
  });
});

describe("visible and hidden", () => {
  const list = Array.from({ length: 25 }, (_, i) => i);

  it("shows the newest 10 until all are asked for", () => {
    assert.deepEqual(view.visible(list, false), list.slice(0, 10));
    assert.equal(view.hidden(list, false), 15);
    assert.deepEqual(view.visible(list, true), list);
    assert.equal(view.hidden(list, true), 0);
  });

  it("hides nothing in a short changelog", () => {
    assert.deepEqual(view.visible([1, 2, 3], false), [1, 2, 3]);
    assert.equal(view.hidden([1, 2, 3], false), 0);
  });
});

describe("render", () => {
  it("turns each block and inline into its element", () => {
    const body = [
      "### Fixed",
      "",
      "- **Bold**, *italic*, `code`, and [a link](https://example.com/a?b=1&c=2)",
      "  - nested",
      "",
      "3. third",
      "4. fourth",
      "",
      "```js",
      "var a = 1 < 2;",
      "```",
      "",
      "# Big",
      "###### Small",
    ].join("\n");
    assert.equal(
      html(render(body)),
      "<h4>Fixed</h4>" +
        "<ul><li><p><strong>Bold</strong>, <em>italic</em>, <code>code</code>, and " +
        '<a class="mod-changelogs-link" href="https://example.com/a?b=1&c=2">a link</a></p>' +
        "<ul><li><p>nested</p></li></ul></li></ul>" +
        '<ol start="3"><li><p>third</p></li><li><p>fourth</p></li></ol>' +
        "<pre><code>var a = 1 &lt; 2;</code></pre>" +
        "<h4>Big</h4><h6>Small</h6>"
    );
  });

  it("gives a list that starts at 1 no start attribute", () => {
    assert.equal(
      html(render("1. one\n2. two")),
      "<ol><li><p>one</p></li><li><p>two</p></li></ol>"
    );
  });

  it("keeps HTML, scripts, and other link schemes as text", () => {
    const body = [
      '<img src="x" onerror="alert(1)">',
      "",
      "<script>alert(1)</script>",
      "",
      '[click](javascript:alert(1)) <a href="#" onclick="x()">a</a>',
      "",
      '<span data-bind="text: model.exit()">x</span>',
    ].join("\n");
    const out = render(body);
    assert.deepEqual(tags(out), ["p", "p", "p", "p"]);
    assert.ok(html(out).includes('&lt;img src="x" onerror="alert(1)"&gt;'));
    assert.ok(html(out).includes("[click](javascript:alert(1))"));
  });

  it("renders nothing for an empty body or one that is not text", () => {
    assert.equal(html(render("")), "");
    assert.equal(html(render(undefined)), "");
  });
});
