"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const seen = require("../ui/mods/com.pa.quitch.mod-changelogs/start/seen_core.js");

const plain = (map) => ({ ...map });
const mod = (identifier, version, versions) => ({
  identifier,
  version,
  entries: (versions || []).map((v) => ({ version: v })),
});

describe("parse", () => {
  it("reads an object of strings", () => {
    assert.deepEqual(plain(seen.parse('{"a":"1.0.0","b":"2"}')), {
      a: "1.0.0",
      b: "2",
    });
  });

  it("gives an empty map for anything else", () => {
    for (const stored of [
      null,
      undefined,
      "",
      "{",
      "null",
      "[]",
      '["a"]',
      "5",
      '"a"',
      "true",
    ]) {
      assert.deepEqual(plain(seen.parse(stored)), {}, String(stored));
    }
  });

  it("drops values that are not strings", () => {
    assert.deepEqual(plain(seen.parse('{"a":1,"b":null,"c":{},"d":"4"}')), {
      d: "4",
    });
  });

  it("keeps identifiers that name Object.prototype members as plain keys", () => {
    const map = seen.parse(
      '{"__proto__":"1","constructor":"2","hasOwnProperty":"3"}'
    );
    assert.equal(Object.getPrototypeOf(map), null);
    assert.deepEqual(Object.keys(map).sort(), [
      "__proto__",
      "constructor",
      "hasOwnProperty",
    ]);
    assert.equal(map.__proto__, "1");
    assert.equal(
      JSON.stringify(map),
      '{"__proto__":"1","constructor":"2","hasOwnProperty":"3"}'
    );
  });
});

describe("copy", () => {
  it("copies the map so a change to one leaves the other", () => {
    const map = seen.parse('{"a":"1"}');
    const other = seen.copy(map);
    other.a = "2";
    assert.equal(map.a, "1");
    assert.equal(Object.getPrototypeOf(other), null);
  });
});

describe("remember", () => {
  it("adds only the mods the map does not know", () => {
    const map = seen.parse('{"a":"1.0.0","constructor":"9"}');
    const added = seen.remember(map, [
      mod("a", "2.0.0"),
      mod("b", "1.1.0"),
      mod("constructor", "1"),
      mod("toString", "3"),
      mod("c", undefined),
    ]);
    assert.equal(added, 3);
    assert.deepEqual(plain(map), {
      a: "1.0.0",
      constructor: "9",
      b: "1.1.0",
      toString: "3",
      c: "",
    });
  });
});

describe("see", () => {
  it("stores the mod's version, or an empty one", () => {
    const map = seen.parse('{"a":"1.0.0"}');
    seen.see(map, mod("a", "1.1.0"));
    seen.see(map, mod("__proto__", "2"));
    seen.see(map, mod("b", 3));
    assert.equal(JSON.stringify(map), '{"a":"1.1.0","__proto__":"2","b":""}');
    assert.equal(Object.getPrototypeOf(map), null);
  });
});

describe("changed", () => {
  const map = seen.parse('{"a":"1.0.0","b":"v2.0.0","__proto__":"1"}');

  it("is true only for a known mod at another version", () => {
    assert.equal(seen.changed(map, mod("a", "1.1.0")), true);
    assert.equal(seen.changed(map, mod("a", "1.0.0")), false);
    assert.equal(seen.changed(map, mod("x", "1.0.0")), false);
    assert.equal(seen.changed(map, mod("__proto__", "2")), true);
    assert.equal(seen.changed(map, mod("toString", "1")), false);
  });

  it("ignores a leading v and spaces", () => {
    assert.equal(seen.changed(map, mod("b", "2.0.0")), false);
    assert.equal(seen.changed(map, mod("a", " V1.0.0 ")), false);
    assert.equal(
      seen.changed(seen.parse('{"a":"version"}'), mod("a", "ersion")),
      true
    );
  });
});

describe("waiting", () => {
  it("is true when any known mod is at another version", () => {
    const map = seen.parse('{"a":"1.0.0","b":"v2.0.0"}');
    assert.equal(seen.waiting(map, []), false);
    assert.equal(seen.waiting(map, [mod("a", "1.0.0"), mod("x", "9")]), false);
    assert.equal(seen.waiting(map, [mod("b", "2.0.0")]), false);
    assert.equal(seen.waiting(map, [mod("x", "9"), mod("b", "2.1.0")]), true);
  });
});

describe("catchUp", () => {
  it("stores the version of each known mod that changed, and counts them", () => {
    const map = seen.parse('{"a":"1.0.0","b":"v2.0.0","off":"1"}');
    const mods = [mod("a", "1.1.0"), mod("b", "2.0.0"), mod("x", "9")];
    assert.equal(seen.catchUp(map, mods), 1);
    assert.deepEqual(plain(map), { a: "1.1.0", b: "v2.0.0", off: "1" });
    assert.equal(seen.waiting(map, mods), false);
    assert.equal(seen.catchUp(map, mods), 0);
  });
});

describe("forget", () => {
  it("takes out only the enabled mods without a card", () => {
    const map = seen.parse('{"a":"1","gone":"1","off":"1","__proto__":"1"}');
    const enabled = [
      mod("a", "1"),
      mod("gone", "2"),
      mod("x", "1"),
      mod("__proto__", "1"),
    ];
    assert.equal(seen.forget(map, enabled, [mod("a", "1")]), 2);
    assert.equal(JSON.stringify(map), '{"a":"1","off":"1"}');
    assert.equal(seen.forget(map, enabled, [mod("a", "1")]), 0);
  });

  it("keeps a carded mod whose identifier is __proto__", () => {
    const map = seen.parse('{"__proto__":"1"}');
    const mods = [mod("__proto__", "1")];
    assert.equal(seen.forget(map, mods, mods), 0);
    assert.equal(JSON.stringify(map), '{"__proto__":"1"}');
  });
});

describe("fresh", () => {
  const versions = ["1.3.0", "1.2.0", "1.1.0", "1.0.0"];

  it("counts the entries above the one for the seen version", () => {
    for (const [k, v] of versions.entries()) {
      const map = seen.parse(JSON.stringify({ a: v }));
      assert.equal(
        seen.fresh(map, mod("a", "1.4.0", ["1.4.0", ...versions])),
        k + 1,
        v
      );
    }
  });

  it("counts none when the mod is unchanged, unknown, or the version has no entry", () => {
    const list = ["1.3.0", ...versions];
    assert.equal(
      seen.fresh(seen.parse('{"a":"1.3.0"}'), mod("a", "1.3.0", list)),
      0
    );
    assert.equal(seen.fresh(seen.parse("{}"), mod("a", "1.3.0", list)), 0);
    assert.equal(
      seen.fresh(seen.parse('{"a":"0.9.0"}'), mod("a", "1.3.0", list)),
      0
    );
    assert.equal(
      seen.fresh(seen.parse('{"a":""}'), mod("a", "1.3.0", [null, "1.2.0"])),
      0
    );
  });

  it("matches a seen version written with a v", () => {
    assert.equal(
      seen.fresh(seen.parse('{"a":"v1.1.0"}'), mod("a", "1.3.0", versions)),
      2
    );
  });
});
