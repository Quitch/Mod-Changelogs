"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const core = require("../ui/mods/com.pa.quitch.mod-changelogs/start/changelog_core.js");

// Fixtures are cut from real changelogs. Git may check them out with either line
// ending, so each test picks one explicitly.
function fixture(name) {
  return fs
    .readFileSync(path.join(__dirname, "fixtures", name), "utf8")
    .replaceAll("\r\n", "\n");
}

const crlf = (text) => text.replaceAll("\n", "\r\n");
const text = (value) => ({ type: "text", text: value });
const paragraph = (...inline) => ({ type: "paragraph", inline });
const bullets = (...items) => ({
  type: "list",
  ordered: false,
  start: null,
  items: items.map((blocks) => ({ blocks })),
});
const heads = (entries) =>
  entries.map(({ version, date, title }) => ({ version, date, title }));
const strong = (...children) => ({ type: "strong", children });
const em = (...children) => ({ type: "em", children });
const link = (href, ...children) => ({ type: "link", href, children });

// The deepest run of nested lists, or of nested emphasis, in a parsed tree.
function nesting(node, type) {
  if (Array.isArray(node)) {
    return Math.max(0, ...node.map((child) => nesting(child, type)));
  }
  if (!node || typeof node !== "object") {
    return 0;
  }
  const inner = Math.max(
    ...[node.items, node.blocks, node.children, node.inline].map((child) =>
      nesting(child, type)
    )
  );
  return inner + (type.includes(node.type) ? 1 : 0);
}

function timed(work) {
  const start = process.hrtime.bigint();
  work();
  return Number(process.hrtime.bigint() - start) / 1e6;
}

describe("split", () => {
  it("starts an entry at each ## heading and drops the file's own title", () => {
    const entries = core.split(fixture("quitch.md"));
    assert.deepEqual(heads(entries), [
      { version: null, date: null, title: "Unreleased" },
      { version: "7.13.0", date: "2026-11-29", title: null },
      { version: "4.0.2", date: null, title: "2020-08-1" },
      { version: "2.14.0", date: "2023-09-02", title: null },
      { version: "1.0", date: "2023-05-31", title: null },
    ]);
    assert.equal(entries[0].heading, "Unreleased");
    assert.match(entries[0].body, /^It is now recommended/);
    assert.match(entries[0].body, /System Designers_ and _Simple Biomes_\)/);
    assert.equal(entries[4].body, "- Initial release");
  });

  it("splits a CRLF file exactly as the same file with LF", () => {
    const lf = fixture("second-wave.md");
    assert.deepEqual(core.split(crlf(lf)), core.split(lf));
  });

  it("reads a version with no v and no date", () => {
    const entries = core.split(fixture("sandbox-utilities.md"));
    assert.deepEqual(
      entries.map((entry) => entry.version),
      ["2.2.0", "2.1.1", "2.1.0", "2.0.1", "2.0.0", "1.3.0"]
    );
    assert.ok(entries.every((entry) => entry.date === null && !entry.title));
  });

  it("keeps ### and #### headings inside the entry", () => {
    const entries = core.split(fixture("second-wave.md"));
    assert.deepEqual(
      entries.map((entry) => entry.version),
      ["0.16.1", "0.14.0", "0.8.3", "0.0.1"]
    );
    assert.match(entries[1].body, /^Pushed by \*\*Anonemous2\*\*/);
    assert.match(entries[1].body, /#### MLA Fab Tower/);
  });

  it("splits at # headings when the file has no ##", () => {
    const entries = core.split(fixture("icarus-maps.md"));
    assert.equal(entries.length, 1);
    assert.equal(entries[0].version, "1.3.0");
    assert.match(entries[0].body, /^- Added 3 new 1v1 maps/);
    assert.match(entries[0].body, /quildtide$/);
  });

  it("does not split at a heading inside fenced code", () => {
    const entries = core.split(
      "## 1.1.0\n\n```md\n## 9.9.9\n```\n\n~~~\n## 8.8.8\n~~~\n\n## 1.0.0\n"
    );
    assert.deepEqual(
      entries.map((entry) => entry.version),
      ["1.1.0", "1.0.0"]
    );
    assert.equal(entries[0].body, "```md\n## 9.9.9\n```\n\n~~~\n## 8.8.8\n~~~");
  });

  it("reads a file with no heading as one untitled entry", () => {
    assert.deepEqual(core.split("- Fixed a crash\n"), [
      {
        heading: "",
        version: null,
        date: null,
        title: null,
        body: "- Fixed a crash",
      },
    ]);
  });

  it("finds no entry in an empty or blank file", () => {
    for (const empty of ["", " \n\t\n", "\uFEFF", undefined, null]) {
      assert.deepEqual(core.split(empty), []);
    }
  });

  it("ignores a byte order mark, old Mac line ends, and closing hashes", () => {
    assert.deepEqual(heads(core.split("\uFEFF## 1.2.0 ##\r- a\r## 1.1.0\r")), [
      { version: "1.2.0", date: null, title: null },
      { version: "1.1.0", date: null, title: null },
    ]);
  });

  it("does not split at a ## heading inside a list item", () => {
    const entries = core.split(
      "## 1.1.0\n- a\n\n  ## Notes\n  more\n## 1.0.0\nx"
    );
    assert.deepEqual(
      entries.map((entry) => [entry.version, entry.body]),
      [
        ["1.1.0", "- a\n\n  ## Notes\n  more"],
        ["1.0.0", "x"],
      ]
    );
    assert.deepEqual(
      core.split(" ## 1.1.0\nx\n   ## 1.0.0\ny").map((entry) => entry.body),
      ["x", "y"]
    );
  });

  it("leaves out Keep a Changelog's link definitions", () => {
    const entries = core.split(
      "## [Unreleased]\n\n## [1.0.0] - 2017-06-20\n\n- y\n\n" +
        "[unreleased]: https://github.com/o/r/compare/v1.0.0...HEAD\n" +
        '[1.0.0]: <https://github.com/o/r/releases/tag/v1.0.0> "v1.0.0"\n'
    );
    assert.deepEqual(heads(entries), [
      { version: null, date: null, title: "Unreleased" },
      { version: "1.0.0", date: "2017-06-20", title: null },
    ]);
    assert.deepEqual(core.parseBlocks(entries[1].body), [
      bullets([paragraph(text("y"))]),
    ]);
  });

  it("does not read #hashtag, ####### or a heading indented four spaces", () => {
    const entries = core.split(
      "## 1.0.0\n#hashtag\n####### seven\n    ## 2.0.0\n"
    );
    assert.equal(entries.length, 1);
    assert.equal(entries[0].body, "#hashtag\n####### seven\n    ## 2.0.0");
  });
});

describe("parseHeading", () => {
  const cases = [
    ["v7.11.4 - 2026-11-26", "7.11.4", "2026-11-26", null],
    ["v2.14.0 -2023-09-02", "2.14.0", "2023-09-02", null],
    ["[1.2.0] - 2024-01-31", "1.2.0", "2024-01-31", null],
    ["1.2.0 (2024/01/31)", "1.2.0", "2024-01-31", null],
    ["V3 – Big update", "3", null, "Big update"],
    ["1.0.0-beta.2 — 2024-02-29", "1.0.0-beta.2", "2024-02-29", null],
    ["Unreleased", null, null, "Unreleased"],
    ["[Unreleased]", null, null, "Unreleased"],
    ["Unreleased - 2026-12-18", null, "2026-12-18", "Unreleased"],
    ["Version 1.2.0", null, null, "Version 1.2.0"],
    ["v4.0.2 - 2020-08-1", "4.0.2", null, "2020-08-1"],
    ["1.0.0 - 2024-13-01", "1.0.0", null, "2024-13-01"],
    ["1.2.0. Release", null, null, "1.2.0. Release"],
    ["build 124755", null, null, "build 124755"],
    ["v1.0 - Fix (beta)", "1.0", null, "Fix (beta)"],
    ["v2 - [Beta] build", "2", null, "[Beta] build"],
    ["(a) and (b)", null, null, "(a) and (b)"],
    ["Unreleased (2024-01-31)", null, "2024-01-31", "Unreleased"],
    [
      "[1.2.0](https://github.com/o/r/compare/v1.1.0...v1.2.0) (2024-01-31)",
      "1.2.0",
      "2024-01-31",
      null,
    ],
    ["1.0.0-beta-2", "1.0.0-beta-2", null, null],
    ["1.0.0+20130313", "1.0.0+20130313", null, null],
    [
      "1.0.0-rc.1+build.5 - 2024-01-31",
      "1.0.0-rc.1+build.5",
      "2024-01-31",
      null,
    ],
    ["v2.14.0-2023-09-02", "2.14.0", "2023-09-02", null],
    ["**v1.2.0**", "1.2.0", null, null],
    ["`v1.2.0` - _Big_ update", "1.2.0", null, "Big update"],
    ["", null, null, null],
  ];
  for (const [heading, version, date, title] of cases) {
    it(JSON.stringify(heading), () => {
      assert.deepEqual(core.parseHeading(heading), { version, date, title });
    });
  }

  it("treats a missing heading as empty", () => {
    assert.deepEqual(core.parseHeading(), {
      version: null,
      date: null,
      title: null,
    });
  });
});

describe("parseBlocks", () => {
  it("reads sub-headings, paragraphs, and nested lists", () => {
    const body = core.split(fixture("quitch.md"))[0].body;
    const blocks = core.parseBlocks(body);
    assert.deepEqual(
      blocks.map((block) => block.type + (block.level || "")),
      ["paragraph", "heading3", "list", "heading3", "list"]
    );
    assert.deepEqual(blocks[1].inline, [text("Added")]);
    assert.deepEqual(blocks[4].items[0].blocks, [
      paragraph(text("Correctly offered when:")),
      bullets([
        paragraph(text("Bot Combat Tech")),
        bullets([
          paragraph(
            text(
              "Correctly offered when player using the Bot Commander loadout"
            )
          ),
        ]),
      ]),
    ]);
  });

  it("lets a list follow a paragraph with no blank line", () => {
    const body = core.split(fixture("second-wave.md"))[0].body;
    assert.deepEqual(core.parseBlocks(body).slice(0, 3), [
      paragraph(text("Pushed by "), {
        type: "strong",
        children: [text("Quitch and Claude Fable 5.1")],
      }),
      { type: "heading", level: 3, inline: [text("General")] },
      bullets([
        paragraph(
          text(
            "Animations, effects, and icons now ship in the companion mod, so the server mod is about 45% smaller and modded lobbies join faster."
          )
        ),
      ]),
    ]);
  });

  it("nests a list indented four spaces under a bullet", () => {
    const body = core.split(fixture("icarus-maps.md"))[0].body;
    const [list] = core.parseBlocks(body);
    assert.equal(core.parseBlocks(body).length, 1);
    assert.equal(list.items.length, 3);
    assert.deepEqual(list.items[0].blocks, [
      paragraph(text("Added 3 new 1v1 maps")),
      bullets(
        [paragraph(text("Arctangent"))],
        [paragraph(text("London"))],
        [paragraph(text("Mukden"))]
      ),
    ]);
    assert.deepEqual(list.items[1].blocks, [
      paragraph(text("Alcor HS now supports up to 10v10.")),
    ]);
  });

  it("keeps the blank line between two items in one list", () => {
    const body = core.split(fixture("second-wave.md"))[2].body;
    const lists = core
      .parseBlocks(body)
      .filter((block) => block.type === "list");
    assert.equal(lists.length, 1);
    assert.equal(lists[0].items.length, 2);
  });

  it("reads numbered lists and their start", () => {
    assert.deepEqual(core.parseBlocks("3. three\n4) four\n"), [
      {
        type: "list",
        ordered: true,
        start: 3,
        items: [{ blocks: [paragraph(text("three"))] }],
      },
      {
        type: "list",
        ordered: true,
        start: 4,
        items: [{ blocks: [paragraph(text("four"))] }],
      },
    ]);
  });

  it("starts a new list when the bullet changes", () => {
    const blocks = core.parseBlocks("- a\n- b\n* c\n+ d\n");
    assert.deepEqual(
      blocks.map((block) => block.items.length),
      [2, 1, 1]
    );
  });

  it("ends a paragraph only at a bullet or a list from 1", () => {
    assert.deepEqual(core.parseBlocks("Year\n2024. was good\n-\n1. one"), [
      paragraph(text("Year 2024. was good -")),
      {
        type: "list",
        ordered: true,
        start: 1,
        items: [{ blocks: [paragraph(text("one"))] }],
      },
    ]);
  });

  it("joins a lazy continuation line to the item's paragraph", () => {
    assert.deepEqual(core.parseBlocks("- first line\nsecond line\n- next"), [
      bullets(
        [paragraph(text("first line second line"))],
        [paragraph(text("next"))]
      ),
    ]);
  });

  it("starts a list at an item marker that is not indented, from any number", () => {
    assert.deepEqual(core.parseBlocks("- Raised it in\n2024. Big year"), [
      bullets([paragraph(text("Raised it in"))]),
      {
        type: "list",
        ordered: true,
        start: 2024,
        items: [{ blocks: [paragraph(text("Big year"))] }],
      },
    ]);
  });

  it("joins a lazy line to the paragraph of the innermost item", () => {
    assert.deepEqual(core.parseBlocks("- a\n  - b\nc"), [
      bullets([paragraph(text("a")), bullets([paragraph(text("b c"))])]),
    ]);
    assert.deepEqual(core.parseBlocks("- a\n  - b\n  c\n  - d\n\n  e"), [
      bullets([
        paragraph(text("a")),
        bullets([paragraph(text("b c"))], [paragraph(text("d"))]),
        paragraph(text("e")),
      ]),
    ]);
    assert.deepEqual(
      core.parseBlocks(
        "- a\n  - b\n    - c\n      d\nlazy one\n     ## lazy two"
      ),
      [
        bullets([
          paragraph(text("a")),
          bullets([
            paragraph(text("b")),
            bullets([paragraph(text("c d lazy one"))]),
            { type: "heading", level: 2, inline: [text("lazy two")] },
          ]),
        ]),
      ]
    );
  });

  it("reads lazy lines in linear time", () => {
    const markdown = "- a\n" + "x\n".repeat(100000);
    assert.ok(timed(() => core.split(markdown)) < 1000);
    assert.ok(timed(() => core.parseBlocks(markdown)) < 1000);
  });

  it("reads link definitions in linear time", () => {
    const markdown = "[a]: https://x.co\n".repeat(100000);
    assert.ok(timed(() => core.parseBlocks(markdown)) < 1000);
    assert.deepEqual(core.parseBlocks(markdown), []);
  });

  it("does not continue an item that ends with a heading or code", () => {
    assert.deepEqual(core.parseBlocks("- ### Head\ntext"), [
      bullets([{ type: "heading", level: 3, inline: [text("Head")] }]),
      paragraph(text("text")),
    ]);
    assert.deepEqual(core.parseBlocks("- ```\n  code\nmore"), [
      bullets([{ type: "code", info: "", text: "code" }]),
      paragraph(text("more")),
    ]);
    assert.deepEqual(core.parseBlocks("- ```\n  code\n  ```\nmore"), [
      bullets([{ type: "code", info: "", text: "code" }]),
      paragraph(text("more")),
    ]);
    const [list, after] = core.parseBlocks(
      "- a\n  - b\n    - c\n      ```\n      x\n      ```\nNext para"
    );
    assert.deepEqual(
      list.items[0].blocks[1].items[0].blocks[1].items[0].blocks,
      [paragraph(text("c")), { type: "code", info: "", text: "x" }]
    );
    assert.deepEqual(after, paragraph(text("Next para")));
  });

  it("reads a marker indented four spaces past its container as text", () => {
    assert.deepEqual(core.parseBlocks("text\n    - x"), [
      paragraph(text("text - x")),
    ]);
    assert.deepEqual(core.parseBlocks("- a\n      - b"), [
      bullets([paragraph(text("a - b"))]),
    ]);
  });

  it("starts the next item at a sibling marker, even an empty one", () => {
    const items = (markdown) =>
      core.parseBlocks(markdown).map((block) => block.items.length);
    assert.deepEqual(items("1. a\n2. b\n3. c"), [3]);
    assert.deepEqual(items("- a\n-\n- c"), [3]);
    assert.deepEqual(items("1. a\n   - x\n2. b"), [2]);
  });

  it("ends an item at a less indented line after a blank", () => {
    assert.deepEqual(core.parseBlocks("- item\n\nafter"), [
      bullets([paragraph(text("item"))]),
      paragraph(text("after")),
    ]);
  });

  it("keeps an indented paragraph after a blank inside the item", () => {
    assert.deepEqual(core.parseBlocks("- item\n\n  more\n"), [
      bullets([paragraph(text("item")), paragraph(text("more"))]),
    ]);
  });

  it("reads an empty item and the content indented under it", () => {
    assert.deepEqual(core.parseBlocks("-\n  text"), [
      bullets([paragraph(text("text"))]),
    ]);
  });

  it("counts a tab as indentation to the next four columns", () => {
    assert.deepEqual(core.parseBlocks("- a\n\t- b\n"), [
      bullets([paragraph(text("a")), bullets([paragraph(text("b"))])]),
    ]);
    assert.deepEqual(core.parseBlocks("- a\n \t- b\n"), [
      bullets([paragraph(text("a")), bullets([paragraph(text("b"))])]),
    ]);
  });

  it("reads a tab after a marker as the space before the content", () => {
    assert.deepEqual(core.parseBlocks("-\tfoo"), [
      bullets([paragraph(text("foo"))]),
    ]);
    assert.deepEqual(core.parseBlocks("1.\tfoo\n\n    bar"), [
      {
        type: "list",
        ordered: true,
        start: 1,
        items: [{ blocks: [paragraph(text("foo")), paragraph(text("bar"))] }],
      },
    ]);
  });

  it("keeps lists nested past sixteen levels as text", () => {
    const blocks = core.parseBlocks("- ".repeat(5000) + "x");
    assert.equal(nesting(blocks, ["list"]), 16);
  });

  it("leaves out a link definition, but not a line that only looks like one", () => {
    assert.deepEqual(
      core.parseBlocks(
        "[a]: https://a.b\n[b]: https://c.d 'title'\n\n[AI]: better targeting"
      ),
      [paragraph(text("[AI]: better targeting"))]
    );
    assert.deepEqual(core.parseBlocks("[a]: https://a.b more"), [
      paragraph(
        text("[a]: "),
        link("https://a.b", text("https://a.b")),
        text(" more")
      ),
    ]);
    assert.deepEqual(core.parseBlocks("Fixed:\n[1]: https://x.y"), [
      paragraph(text("Fixed: [1]: "), link("https://x.y", text("https://x.y"))),
    ]);
    assert.deepEqual(core.parseBlocks("[a]: https://x.y\n2024. b"), [
      paragraph(text("2024. b")),
    ]);
    assert.deepEqual(core.parseBlocks("- [a]: https://x.co\nfoo"), [
      bullets([paragraph(text("foo"))]),
    ]);
    for (const line of [
      "[a]: https://x.co(b)",
      "[a]: https://x.co\\(",
      "[a]: https://x.co<",
      "[a]: <https://x.co a>",
      "[a]: <https://x.co\\>>",
      "[a\\]b]: https://x.co",
      "[\u00a0]: https://x.co",
      "[a]:https://x.co",
    ]) {
      assert.deepEqual(core.parseBlocks(line), [], line);
    }
    for (const line of [
      "[a]: https://x.co(\u00a0",
      "[a]: https://x.co((b)",
      "[a]: https://x.co)\u00a0",
      "[a]: <https://x.co\u00a0",
      '[a]: <https://x.co>"t"',
      "[ ]: https://x.co",
      "[a[b]: https://x.co",
    ]) {
      assert.equal(core.parseBlocks(line).length, 1, line);
    }
    assert.deepEqual(core.parseBlocks("- [a]: https://x.co)\u00a0\n  b"), [
      bullets([
        paragraph(
          text("[a]: "),
          link("https://x.co", text("https://x.co")),
          text(")\u00a0 b")
        ),
      ]),
    ]);
    assert.deepEqual(
      core.parseBlocks("- [a]: https://x.co\n[b]: https://y.co\nfoo"),
      [bullets([paragraph(text("foo"))])]
    );
    assert.deepEqual(
      core.parseBlocks(
        "[a]: https://x.co\n    [b]: https://y.co\n\t[c]: https://z.co"
      ),
      []
    );
    assert.deepEqual(core.parseBlocks("    [a]: https://x.co"), [
      paragraph(text("[a]: "), link("https://x.co", text("https://x.co"))),
    ]);
  });

  it("counts only spaces and tabs as blank, as CommonMark does", () => {
    const nbsp = "\u00a0";
    const y = link("https://y.co", text("https://y.co"));
    assert.deepEqual(core.parseBlocks(`a\n${nbsp}\nb`), [
      paragraph(text(`a ${nbsp} b`)),
    ]);
    assert.deepEqual(core.parseBlocks(`- a\n${nbsp}\n  b`), [
      bullets([paragraph(text(`a ${nbsp} b`))]),
    ]);
    assert.deepEqual(
      core.parseBlocks(`[a]: https://x.co\n${nbsp}[b]: https://y.co`),
      [paragraph(text(`${nbsp}[b]: `), y)]
    );
    assert.deepEqual(
      core.parseBlocks("- [a]: https://x.co\n\u3000[b]: https://y.co"),
      [bullets([paragraph(text("\u3000[b]: "), y)])]
    );
    assert.deepEqual(core.parseBlocks(`[a]: https://x.co ${nbsp}`), [
      paragraph(
        text("[a]: "),
        link("https://x.co", text("https://x.co")),
        text(` ${nbsp}`)
      ),
    ]);
    assert.deepEqual(core.parseBlocks(`[a]: https://x.co${nbsp}`), []);
    assert.deepEqual(core.parseBlocks("[a]: https://x.co\u3000\nb"), [
      paragraph(text("b")),
    ]);
    assert.deepEqual(core.parseBlocks(`- [a]: https://x.co${nbsp}`), [
      bullets([]),
    ]);
    assert.deepEqual(core.parseBlocks(`## a${nbsp}##`), [
      { type: "heading", level: 2, inline: [text(`a${nbsp}##`)] },
    ]);
    assert.deepEqual(core.parseBlocks(`\`\`\`\nx\n\`\`\`${nbsp}\ny`), [
      { type: "code", info: "", text: `x\n\`\`\`${nbsp}\ny` },
    ]);
    assert.deepEqual(core.parseBlocks(`- ${nbsp}`), [
      bullets([paragraph(text(nbsp))]),
    ]);
  });

  it("starts content one space after a marker followed by five", () => {
    assert.deepEqual(core.parseBlocks("-      wide"), [
      bullets([paragraph(text("wide"))]),
    ]);
  });

  it("reads fenced code verbatim, with its info word", () => {
    assert.deepEqual(
      core.parseBlocks("  ```js extra\n  var a = 1;\n    b();\n  ```\nafter"),
      [
        { type: "code", info: "js", text: "var a = 1;\n  b();" },
        paragraph(text("after")),
      ]
    );
  });

  it("runs an unclosed fence to the end, and a short close does not close it", () => {
    assert.deepEqual(core.parseBlocks("````\n```\n## not a heading"), [
      { type: "code", info: "", text: "```\n## not a heading" },
    ]);
  });

  it("does not open a backtick fence whose info has a backtick", () => {
    assert.deepEqual(core.parseBlocks("``` a`b\n"), [
      paragraph(text("``` a`b")),
    ]);
  });

  it("reads fenced code inside a list item", () => {
    assert.deepEqual(core.parseBlocks("- run:\n\n  ```\n  npm test\n  ```\n"), [
      bullets([
        paragraph(text("run:")),
        { type: "code", info: "", text: "npm test" },
      ]),
    ]);
  });

  it("lets a heading or a fence end a paragraph", () => {
    assert.deepEqual(
      core
        .parseBlocks("one\n### two\nthree\n```\nfour\n```")
        .map((block) => block.type),
      ["paragraph", "heading", "paragraph", "code"]
    );
  });

  it("keeps anything outside the subset as plain text", () => {
    assert.deepEqual(core.parseBlocks("> quoted\n| a | b |\n<b>x</b>\n---"), [
      paragraph(text("> quoted | a | b | <b>x</b> ---")),
    ]);
  });

  it("reads no blocks from a missing body", () => {
    assert.deepEqual(core.parseBlocks(), []);
  });
});

describe("parseInline", () => {
  it("reads bold, italic, and inline code", () => {
    assert.deepEqual(
      core.parseInline("**not** using `widen` and _Simple Biomes_ *(Anon)*"),
      [
        { type: "strong", children: [text("not")] },
        text(" using "),
        { type: "code", text: "widen" },
        text(" and "),
        { type: "em", children: [text("Simple Biomes")] },
        text(" "),
        { type: "em", children: [text("(Anon)")] },
      ]
    );
  });

  it("nests emphasis and keeps code inside it", () => {
    assert.deepEqual(core.parseInline("**bold _it_ `a**b`**"), [
      {
        type: "strong",
        children: [
          text("bold "),
          { type: "em", children: [text("it")] },
          text(" "),
          { type: "code", text: "a**b" },
        ],
      },
    ]);
  });

  it("does not read underscores inside a word as emphasis", () => {
    assert.deepEqual(core.parseInline("unit_list and snake_case_name"), [
      text("unit_list and snake_case_name"),
    ]);
  });

  it("leaves an unmatched or spaced delimiter as text", () => {
    assert.deepEqual(core.parseInline("2 * 3 **open `tick a_"), [
      text("2 * 3 **open `tick a_"),
    ]);
    assert.deepEqual(core.parseInline("*a **b** c*"), [
      {
        type: "em",
        children: [
          text("a "),
          { type: "strong", children: [text("b")] },
          text(" c"),
        ],
      },
    ]);
    assert.deepEqual(core.parseInline("*a *"), [text("*a *")]);
  });

  it("splits a run of three marks into bold and italic", () => {
    const cases = [
      ["***both***", [em(strong(text("both")))]],
      ["**bold *italic***", [strong(text("bold "), em(text("italic")))]],
      ["*a **b***", [em(text("a "), strong(text("b")))]],
      ["***a** b*", [em(strong(text("a")), text(" b"))]],
      ["***a* b**", [strong(em(text("a")), text(" b"))]],
      ["**a*", [text("*"), em(text("a"))]],
    ];
    for (const [markdown, nodes] of cases) {
      assert.deepEqual(core.parseInline(markdown), nodes, markdown);
    }
  });

  it("follows CommonMark's flanking rules", () => {
    assert.deepEqual(core.parseInline("foo*bar* *baz*qux"), [
      text("foo"),
      em(text("bar")),
      text(" "),
      em(text("baz")),
      text("qux"),
    ]);
    assert.deepEqual(core.parseInline('a*"b"* and _a_b'), [
      text('a*"b"* and _a_b'),
    ]);
  });

  it("keeps emphasis nested past sixteen levels as text", () => {
    const nodes = core.parseInline(
      "*a _".repeat(3000) + "x" + " b_ c*".repeat(3000)
    );
    assert.equal(nesting(nodes, ["em", "strong"]), 16);
  });

  it("reads unclosed delimiters and brackets in linear time", () => {
    for (const markdown of [
      "*a ".repeat(20000),
      "_a ".repeat(20000),
      "[".repeat(20000),
      "https:///".repeat(8000),
      "https://a" + ")".repeat(60000),
    ]) {
      assert.ok(timed(() => core.parseInline(markdown)) < 1000);
    }
  });

  it("reads double backtick code and trims one space each side", () => {
    assert.deepEqual(core.parseInline("`` a`b `` and `  `"), [
      { type: "code", text: "a`b" },
      text(" and "),
      { type: "code", text: "  " },
    ]);
  });

  it("reads http and https links, and nothing else", () => {
    assert.deepEqual(
      core.parseInline(
        '[Queller AI](https://example.com/q_(ai)/ "title") and [x](coui://ui/a.js)'
      ),
      [
        {
          type: "link",
          href: "https://example.com/q_(ai)/",
          children: [text("Queller AI")],
        },
        text(" and [x](coui://ui/a.js)"),
      ]
    );
    assert.deepEqual(core.parseInline("[`code` **b**](http://a.b)"), [
      {
        type: "link",
        href: "http://a.b",
        children: [
          { type: "code", text: "code" },
          text(" "),
          { type: "strong", children: [text("b")] },
        ],
      },
    ]);
  });

  it("never puts a link inside another link", () => {
    assert.deepEqual(
      core.parseInline(
        "[see https://a.b](https://c.d) [[a](https://b.c)](https://d.e) [<https://e.f>](https://g.h)"
      ),
      [
        link("https://c.d", text("see https://a.b")),
        text(" "),
        link("https://d.e", text("[a](https://b.c)")),
        text(" "),
        link("https://g.h", text("<https://e.f>")),
      ]
    );
  });

  it("shows the address of a link with an empty label", () => {
    assert.deepEqual(core.parseInline("[ ](https://a.b)"), [
      { type: "link", href: "https://a.b", children: [text("https://a.b")] },
    ]);
  });

  it("reads a bracket with no link target as text", () => {
    assert.deepEqual(core.parseInline("[1] and [a [b] c] and [open"), [
      text("[1] and [a [b] c] and [open"),
    ]);
  });

  it("does not end emphasis or a label at an escaped delimiter", () => {
    assert.deepEqual(
      core.parseInline(String.raw`**a \*\* b** [c \] d](https://e.f)`),
      [
        { type: "strong", children: [text("a ** b")] },
        text(" "),
        { type: "link", href: "https://e.f", children: [text("c ] d")] },
      ]
    );
  });

  it("does not link an address with no host", () => {
    assert.deepEqual(core.parseInline("http://... and https://-x"), [
      text("http://... and https://-x"),
    ]);
  });

  it("reads autolinks and bare addresses, without trailing punctuation", () => {
    assert.deepEqual(
      core.parseInline(
        "See <https://a.b/c>, https://a.b/d. (https://a.b/e) https://a.b/f_(g)"
      ),
      [
        text("See "),
        {
          type: "link",
          href: "https://a.b/c",
          children: [text("https://a.b/c")],
        },
        text(", "),
        {
          type: "link",
          href: "https://a.b/d",
          children: [text("https://a.b/d")],
        },
        text(". ("),
        {
          type: "link",
          href: "https://a.b/e",
          children: [text("https://a.b/e")],
        },
        text(") "),
        {
          type: "link",
          href: "https://a.b/f_(g)",
          children: [text("https://a.b/f_(g)")],
        },
      ]
    );
  });

  it("does not link a bare scheme, another scheme, or a word ending in http", () => {
    assert.deepEqual(
      core.parseInline(
        "such as `http://`, http:// alone, <coui://x>, xhttp://a.b"
      ),
      [
        text("such as "),
        { type: "code", text: "http://" },
        text(", http:// alone, <coui://x>, xhttp://a.b"),
      ]
    );
  });

  it("reads a backslash escape as the character itself", () => {
    assert.deepEqual(core.parseInline(String.raw`\*not\* \_this\_ \a`), [
      text(String.raw`*not* _this_ \a`),
    ]);
  });

  it("keeps a backslash at the end of the text", () => {
    assert.deepEqual(core.parseInline("Moved to C:\\Mods\\"), [
      text("Moved to C:\\Mods\\"),
    ]);
    assert.deepEqual(core.parseInline("[a\\"), [text("[a\\")]);
  });

  it("keeps markup that is not in the subset as text", () => {
    assert.deepEqual(core.parseInline('<img src=x onerror="alert(1)"> &amp;'), [
      text('<img src=x onerror="alert(1)"> &amp;'),
    ]);
  });

  it("reads nothing from a missing text", () => {
    assert.deepEqual(core.parseInline(), []);
  });
});
