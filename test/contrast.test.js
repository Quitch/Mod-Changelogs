"use strict";

// WCAG 2.2 AAA text contrast (1.4.6): every text colour reaches 7:1 against
// every background the stylesheet draws. Both must be solid hex, so the ratio
// does not depend on the menu art behind the panel. The one exception is the
// tab, which keeps the stock tab look: it clears its button background to
// transparent and takes its text colour from stock. See docs/design.md.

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
  return [...text.matchAll(pattern)].map((m) => m[1].trim());
}

const rules = [
  ...css.replaceAll(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^}]*)\}/g),
].map((m) => ({ selector: m[1].trim(), body: m[2] }));

const BACKGROUND = "background(?:-color)?";
const SOLID = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const TAB = "mod-changelogs-tab";

describe("stylesheet contrast", () => {
  const backgrounds = values(BACKGROUND, css).filter(
    (v) => v !== "transparent"
  );
  const colours = values("color", css);

  it("draws only solid hex backgrounds, apart from clearing the tab's", () => {
    assert.ok(backgrounds.length > 0);
    for (const rule of rules) {
      for (const background of values(BACKGROUND, rule.body)) {
        if (background === "transparent") {
          assert.equal(rule.selector, "." + TAB);
        } else {
          assert.match(background, SOLID);
        }
      }
    }
  });

  it("leaves the tab's text colour to stock", () => {
    const tabRules = rules.filter((rule) => rule.selector.includes(TAB));
    assert.ok(tabRules.length > 0);
    for (const rule of tabRules) {
      assert.deepEqual(values("color", rule.body), [], rule.selector);
    }
  });

  it("sets only solid hex text colours", () => {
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
