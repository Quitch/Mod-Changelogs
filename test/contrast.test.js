"use strict";

// WCAG 2.2 AAA text contrast (1.4.6): in the panel, every text colour reaches
// 7:1 against every background the stylesheet draws. Both must be solid hex, so
// the ratio does not depend on the menu art behind the panel. The tab keeps the
// stock tab look instead, so its rules may use only colours the stock tab rules
// use. The tab's dot holds no text, so 7:1 does not apply to it: its fill is the
// stock tab's text colour. See docs/design.md.

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const css = fs.readFileSync(
  path.join(
    __dirname,
    "../ui/mods/com.pa.quitch.mod-changelogs/start/changelogs.css"
  ),
  "utf8"
);

function expand(hex) {
  const digits = hex.slice(1);
  return digits.length === 3
    ? digits
        .split("")
        .map((d) => d + d)
        .join("")
    : digits;
}

function luminance(hex) {
  const digits = expand(hex);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = Number.parseInt(digits.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function values(property, text) {
  const pattern = new RegExp(
    String.raw`(?:^|[;{\s])` + property + String.raw`\s*:\s*([^;}]+)`,
    "gi"
  );
  return [...text.matchAll(pattern)].map((m) =>
    m[1].replace(/!important\s*$/i, "").trim()
  );
}

const rules = [
  ...css.replaceAll(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^}]*)\}/g),
].map((m) => ({ selector: m[1].trim(), body: m[2] }));

const BACKGROUND = "background(?:-color)?";
const SOLID = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

// The values stock's .left-tab:hover uses (start.css).
const STOCK_TAB = {
  backgrounds: ["rgba(0, 179, 255, 0.08)"],
  colours: ["#61e6ff"],
};

const isTab = (rule) => rule.selector.includes("mod-changelogs-tab");
const isDot = (rule) => rule.selector === ".mod-changelogs-tab-dot";
const dotRules = rules.filter(isDot);
const tabRules = rules.filter((rule) => isTab(rule) && !isDot(rule));
const panelRules = rules.filter((rule) => !isTab(rule));
const all = (property, list) =>
  list.flatMap((rule) => values(property, rule.body));

describe("stylesheet contrast", () => {
  const backgrounds = all(BACKGROUND, panelRules);
  const colours = all("color", panelRules);

  it("styles the tab only with stock tab colours", () => {
    assert.ok(tabRules.length > 0);
    for (const background of all(BACKGROUND, tabRules)) {
      assert.ok(STOCK_TAB.backgrounds.includes(background), background);
    }
    for (const colour of all("color", tabRules)) {
      assert.ok(STOCK_TAB.colours.includes(colour.toLowerCase()), colour);
    }
  });

  it("fills the tab's dot with the stock tab text colour", () => {
    assert.deepEqual(all(BACKGROUND, dotRules), STOCK_TAB.colours);
    assert.deepEqual(all("color", dotRules), []);
  });

  it("draws only solid hex backgrounds in the panel", () => {
    assert.ok(backgrounds.length > 0);
    for (const background of backgrounds) {
      assert.match(background, SOLID);
    }
  });

  it("sets only solid hex text colours in the panel", () => {
    assert.ok(colours.length > 0);
    for (const colour of colours) {
      assert.match(colour, SOLID);
    }
  });

  it("gives every text colour at least 7:1 on every background", () => {
    for (const colour of colours) {
      for (const background of backgrounds) {
        const r = ratio(colour, background);
        assert.ok(
          r >= 7,
          colour + " on " + background + " is " + r.toFixed(2) + ":1"
        );
      }
    }
  });
});
