# CLAUDE.md

## What this is

Mod Changelogs is a client mod for Planetary Annihilation: TITANS. It adds a CHANGELOGS
tab to the main menu (`start` scene), beside NEWS and RANKINGS, that shows each enabled
mod's `CHANGELOG.md`. There is no build step, only lint and tests.

The base game install (a `media` folder under Steam's `.../Planetary Annihilation
Titans/`) is not part of this repo. If it is set up as an additional workspace root, its
own `CLAUDE.md` identifies it. Treat it as read-only reference. Never edit anything there.

## Architecture

[`docs/design.md`](docs/design.md) is the single design document: how the tab joins the
stock tab group, how each changelog is found and read, the parser, the view, and the
WCAG 2.2 AAA decisions. Read it before changing anything.

- `start/changelogs.js` is the scene entry. It checks the stock tab group exists, inserts
  `start/changelogs.html`, and defines `model.modChangelogs`, which the markup binds.
- `*_core.js` files hold logic with no DOM or engine access, exported to Node for the
  tests. `modinfo.json` loads each core file before the scripts that use it.

## Constraints

Shipped `ui/**` runs in PA's CEF (Chromium 150): ES2026 and nothing later, which
`eslint.config.mjs` enforces. A top-level `let`, `const` or `class` is banned, because
every script in a scene shares one global scope and a name another script also
declares is a SyntaxError. A parse error takes out the whole script, not the line.
Write new code with native JS, not lodash, which is 3.9.3, so v4 names are absent.
CSS is checked against `chrome 150` by
`stylelint.config.mjs`. Beat stock styles by specificity, not `!important`. The one
exception is the header properties that Legion's and Bugs' menu themes mark `!important`
(see `docs/design.md`).

In `changelogs.css`, every text colour in the panel must reach 7:1 against every panel
background, and the tab may use only the stock tab colours; `test/contrast.test.js`
enforces both.

## Comments

The code carries comments only where the code itself cannot explain something: base-game
or engine behaviour, a bug workaround, a dependency outside the mod, or a counter-intuitive
ordering. Past a line or two, a comment is documentation and belongs in
[`docs/design.md`](docs/design.md) instead.

## Verifying a change

`npm run verify` is the pre-submit gate and is what CI runs: `lint:js`, `lint:css`,
`lint:md`, `format:check`, `validate:json`, `test:coverage` (80% line floor on the
`*_core.js` files).

Nothing here starts PA. Every behavioural claim needs the game loaded with the mod
enabled — see the list at the end of [`docs/design.md`](docs/design.md).

## Release

`CHANGELOG.md` keeps an `## Unreleased` heading while work is in progress. The mod shows
its own changelog too, so keep the file in the release zip. The working copy's identifier
is `com.pa.quitch.mod-changelogs-dev`; the `coui://` paths use the bare id, so the
released identifier is the bare id too. The version appears in `modinfo.json` and
`sonar-project.properties`, and they must agree.
