"use strict";

// global_mod_list/translations.js and the files Mod Translations reads from
// translations/: the en-US catalogue holds exactly the !LOC: keys the shipped
// code asks for, and every language file is one the game can load.

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const MOD_ROOT = path.join(
  __dirname,
  "..",
  "ui",
  "mods",
  "com.pa.quitch.mod-changelogs"
);
const DIR = path.join(MOD_ROOT, "translations");
const SHIM = path.join(MOD_ROOT, "global_mod_list", "translations.js");
const CATALOGUE = "en-US.json";
// The game's ui/main/_i18n/locales/ folders, which Mod Translations keys on.
const LOCALES = [
  "ar",
  "cs-CZ",
  "da",
  "de",
  "de-AT",
  "en",
  "en-US",
  "es-ES",
  "fi",
  "fr",
  "hu-HU",
  "it",
  "ja",
  "ko",
  "nl",
  "nl-BE",
  "no",
  "pl-PL",
  "pt-BR",
  "ro",
  "ru",
  "sv",
  "tr-TR",
  "uk",
  "zh-CN",
  "zh-HK",
  "zh-TW",
];

function shippedScripts(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      return shippedScripts(full);
    }
    return entry.name.endsWith(".js") ? [full] : [];
  });
}

function sourceKeys() {
  const keys = new Set();
  for (const file of shippedScripts(MOD_ROOT)) {
    const source = fs.readFileSync(file, "utf8");
    for (const match of source.matchAll(/(["'])!LOC:((?:(?!\1).)*)\1/g)) {
      keys.add(match[2]);
    }
  }
  return keys;
}

function read(name) {
  return JSON.parse(fs.readFileSync(path.join(DIR, name), "utf8"));
}

const files = fs.readdirSync(DIR);
const catalogue = read(CATALOGUE);

describe("the translation files", () => {
  it("are game locales, with the en-US catalogue among them", () => {
    assert.equal(files.includes(CATALOGUE), true);
    for (const name of files) {
      assert.equal(name.endsWith(".json"), true, name);
      assert.equal(LOCALES.includes(name.replace(/\.json$/, "")), true, name);
    }
  });

  it("catalogue exactly the !LOC: keys the shipped code asks for", () => {
    assert.deepEqual(Object.keys(catalogue).sort(), [...sourceKeys()].sort());
  });

  it("give the catalogue's keys as their own messages, with a note", () => {
    for (const [key, entry] of Object.entries(catalogue)) {
      assert.equal(entry.message, key);
      assert.equal(typeof entry.description, "string", key);
      assert.notEqual(entry.description.trim(), "", key);
    }
  });

  it("name in each note a file that holds the key", () => {
    for (const [key, entry] of Object.entries(catalogue)) {
      const named = entry.description.match(/[\w/]+\.js/g) || [];
      assert.notEqual(named.length, 0, key);
      for (const file of named) {
        const source = fs.readFileSync(path.join(MOD_ROOT, file), "utf8");
        assert.equal(source.includes('"!LOC:' + key + '"'), true, file);
      }
    }
  });

  it("translate every catalogue key and no other, with no note", () => {
    for (const name of files.filter((file) => file !== CATALOGUE)) {
      const table = read(name);
      assert.deepEqual(
        Object.keys(table).sort(),
        Object.keys(catalogue).sort(),
        name
      );
      for (const [key, entry] of Object.entries(table)) {
        assert.deepEqual(Object.keys(entry), ["message"], name + " " + key);
      }
    }
  });

  it("hold entries the loader accepts, sorted, each key once", () => {
    for (const name of files) {
      const text = fs.readFileSync(path.join(DIR, name), "utf8");
      const keys = Object.keys(JSON.parse(text));
      // JSON.parse keeps the last of two equal keys without a word.
      const lines = text.match(/^ {2}"(?:[^"\\]|\\.)*":/gm) || [];

      assert.equal(lines.length, keys.length, name);
      assert.deepEqual(
        keys,
        keys.slice().sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
        name
      );
      for (const [key, entry] of Object.entries(JSON.parse(text))) {
        assert.equal(key, key.trim(), name);
        assert.equal(/;;|::/.test(key), false, name + " " + key);
        assert.equal(typeof entry.message, "string", name + " " + key);
        assert.notEqual(entry.message.trim(), "", name + " " + key);
      }
    }
  });
});

describe("the translation registration", () => {
  // Runs the shim as a page does, with `window` as a global, and gives back
  // the console errors it wrote.
  function page(translations) {
    const errors = [];
    const error = console.error;
    global.window = { ModTranslations: translations };
    console.error = (line) => errors.push(line);
    try {
      delete require.cache[SHIM];
      require(SHIM);
    } finally {
      delete global.window;
      console.error = error;
    }
    return errors;
  }

  it("registers the folder's id, not the working copy's", () => {
    const calls = [];
    page({ register: (...args) => calls.push(args) });

    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], "com.pa.quitch.mod-changelogs");
  });

  it("lists exactly the language files the mod ships", () => {
    const calls = [];
    page({ register: (...args) => calls.push(args) });

    const shipped = files
      .filter((file) => file !== CATALOGUE)
      .map((file) => file.replace(/\.json$/, ""))
      .sort();

    assert.deepEqual([...calls[0][1].languages].sort(), shipped);
  });

  it("does nothing without Mod Translations or its register", () => {
    assert.deepEqual(page(undefined), []);
    assert.deepEqual(page({}), []);
    assert.deepEqual(page({ register: "register" }), []);
  });

  it("logs rather than throws when the register throws", () => {
    assert.deepEqual(
      page({
        register: () => {
          throw new Error("bad root");
        },
      }),
      ["Mod Changelogs: translations not registered: Error: bad root"]
    );
  });
});
