"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const core = require("../ui/mods/com.pa.quitch.mod-changelogs/start/sources_core.js");

const folder = (identifier, folderName, extra) => ({
  identifier,
  context: "client",
  enabled: true,
  fileSystem: true,
  installedPath: `/client_mods/${folderName}/`,
  version: "1.0.0",
  date: "2026-12-18",
  timestamp: 1797552000000,
  display_name: identifier.toUpperCase(),
  ...extra,
});

const zip = (identifier, context, extra) => ({
  identifier,
  context,
  enabled: true,
  fileSystem: false,
  installedPath: `/download/${identifier}.zip`,
  mountPath: `/${context}_mods/${identifier}/`,
  version: "2.0.0",
  date: "2026-12-01",
  timestamp: 1796083200000,
  display_name: identifier,
  ...extra,
});

describe("sources", () => {
  it("reads a folder mod's changelog from its folder", () => {
    assert.deepEqual(core.sources([folder("a", "A-Mod")]), [
      {
        identifier: "a",
        name: "A",
        version: "1.0.0",
        date: "2026-12-18",
        timestamp: 1797552000000,
        reads: [
          {
            type: "file",
            path: "/client_mods/A-Mod/CHANGELOG.md",
            url: "coui://client_mods/A-Mod/CHANGELOG.md",
          },
        ],
      },
    ]);
  });

  it("reads a client zip where it is mounted, then from the zip", () => {
    assert.deepEqual(core.sources([zip("c", "client")])[0].reads, [
      {
        type: "file",
        path: "/client_mods/c/CHANGELOG.md",
        url: "coui://client_mods/c/CHANGELOG.md",
      },
      { type: "zip", path: "/download/c.zip", url: "coui://download/c.zip" },
    ]);
  });

  it("reads a server zip, or a zip with no mount, from the zip only", () => {
    assert.deepEqual(core.sources([zip("s", "server")])[0].reads, [
      { type: "zip", path: "/download/s.zip", url: "coui://download/s.zip" },
    ]);
    assert.deepEqual(
      core.sources([zip("c", "client", { mountPath: undefined })])[0].reads,
      [{ type: "zip", path: "/download/c.zip", url: "coui://download/c.zip" }]
    );
  });

  it("escapes each part of the path, so the name of a folder stays whole", () => {
    const [read] = core.sources([folder("a", "My #1 Mod?%")])[0].reads;
    assert.equal(read.path, "/client_mods/My #1 Mod?%/CHANGELOG.md");
    assert.equal(
      read.url,
      "coui://client_mods/My%20%231%20Mod%3F%25/CHANGELOG.md"
    );
  });

  it("leaves out mods that are not enabled or cannot be found", () => {
    assert.deepEqual(
      core.sources([
        folder("off", "Off", { enabled: false }),
        folder("text", "Text", { enabled: "true" }),
        folder("", "NoId"),
        folder("number", "Number", { identifier: 7 }),
        folder("slash", "Slash", { installedPath: "/client_mods/Slash" }),
        folder("none", "None", { installedPath: undefined }),
        zip("gone", "server", { installedPath: false }),
        null,
        "mod",
      ]),
      []
    );
    assert.deepEqual(core.sources(undefined), []);
    assert.deepEqual(core.sources({ length: 1, 0: folder("a", "A") }), []);
  });

  it("keeps the first of two records with one identifier", () => {
    const found = core.sources([
      folder("a", "First"),
      zip("a", "client"),
      folder("b", "B"),
    ]);
    assert.deepEqual(
      found.map((mod) => [mod.identifier, mod.reads[0].url]),
      [
        ["a", "coui://client_mods/First/CHANGELOG.md"],
        ["b", "coui://client_mods/B/CHANGELOG.md"],
      ]
    );
  });

  it("keeps a mod whose identifier is the name of an Object member", () => {
    const names = ["constructor", "__proto__", "toString", "hasOwnProperty"];
    const found = core.sources(
      names
        .map((name) => folder(name, name))
        .concat([folder("__proto__", "Again")])
    );
    assert.deepEqual(
      found.map((mod) => mod.identifier),
      names
    );
  });

  it("drops a read whose path has a lone surrogate, which no URL can hold", () => {
    assert.deepEqual(core.sources([folder("a", "Bad\ud800")]), []);
    assert.deepEqual(
      core.sources([
        zip("s", "server", { installedPath: "/download/\udc00.zip" }),
      ]),
      []
    );
    assert.deepEqual(
      core.sources([
        zip("c", "client", { mountPath: "/client_mods/\ud800/" }),
      ])[0].reads,
      [{ type: "zip", path: "/download/c.zip", url: "coui://download/c.zip" }]
    );
    assert.equal(
      core.sources([folder("a", "\ud83d\ude00")])[0].reads[0].url,
      "coui://client_mods/%F0%9F%98%80/CHANGELOG.md"
    );
  });

  it("fills in a missing name, version, date, or timestamp", () => {
    const [mod] = core.sources([
      folder("a", "A", {
        display_name: "",
        version: 3,
        date: "Unknown",
        timestamp: Number.NaN,
      }),
    ]);
    assert.deepEqual(
      [mod.name, mod.version, mod.date, mod.timestamp],
      ["a", "", "", 0]
    );
    assert.equal(
      core.sources([folder("a", "A", { timestamp: "1" })])[0].timestamp,
      0
    );
    assert.equal(
      core.sources([folder("a", "A", { date: "22-07-2024" })])[0].date,
      "22-07-2024"
    );
  });
});

describe("changelogIn", () => {
  it("finds a changelog in the root of a zip, in any case", () => {
    assert.equal(
      core.changelogIn([
        { name: "modinfo.json" },
        { name: "docs/CHANGELOG.md" },
        { name: "CHANGELOG.MD" },
      ]),
      "CHANGELOG.MD"
    );
    assert.equal(core.changelogIn([{ name: "changelog.md" }]), "changelog.md");
  });

  it("finds nothing in a zip without one, or in a catalog it cannot read", () => {
    assert.equal(
      core.changelogIn([
        { name: "ui/CHANGELOG.md" },
        { name: "CHANGELOG.md.bak" },
        { name: "CHANGELOG.txt" },
        { name: 5 },
        null,
      ]),
      null
    );
    assert.equal(core.changelogIn(null), null);
    assert.equal(core.changelogIn("CHANGELOG.md"), null);
  });
});

describe("order", () => {
  const mod = (identifier, name, timestamp) => ({
    identifier,
    name,
    timestamp,
  });

  it("puts the newest mod first and mods with no date last", () => {
    const mods = [
      mod("old", "Old", 1),
      mod("none", "None", 0),
      mod("new", "New", 3),
      mod("mid", "Mid", 2),
    ];
    assert.deepEqual(
      core.order(mods).map((m) => m.identifier),
      ["new", "mid", "old", "none"]
    );
    assert.equal(mods[0].identifier, "old");
  });

  it("orders mods of one date by name, then identifier", () => {
    assert.deepEqual(
      core
        .order([
          mod("z", "beta", 5),
          mod("y", "Alpha", 5),
          mod("b", "alpha", 5),
          mod("a", "ALPHA", 5),
          mod("a", "ALPHA", 5),
        ])
        .map((m) => m.identifier),
      ["a", "a", "b", "y", "z"]
    );
  });
});
