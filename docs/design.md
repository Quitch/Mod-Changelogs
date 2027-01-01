# Design

## The question

When Community Mods updates a mod, the player is not told what changed. Most mods already
keep a `CHANGELOG.md` in the root of their folder or zip. This mod adds a CHANGELOGS tab
to the main menu, beside NEWS and RANKINGS, and shows those files there, one card per
enabled mod. A mod needs no new file format to appear.

## The tab

The main menu's side panel (`#left-panel` in `start.html`) switches its content on
`model.communityTabGroup`. Each stock tab sets the group to its own name, or to `null`
when it is already active, and each stock panel is `visible` only for its own group. So a
third tab needs no change to stock code: `changelogs.js` adds a `.left-tab` that sets the
group to `changelogs` and a sibling panel that is visible only for that group. Picking
NEWS or RANKINGS hides the panel, and picking CHANGELOGS hides theirs. With no group the
stock panel goes transparent (`panel-empty`), as it does for the stock tabs.

- **Guard.** The script runs only when `#left-panel-tabs` exists and
  `model.communityTabGroup` is an observable. Otherwise it adds nothing and logs one line,
  so a later stock menu without these tabs loses the feature, not the scene.
- **Binding.** `start.js` calls `loadSceneMods('start')` before `ko.applyBindings(model)`
  (`start.js:2926-2932`), and `loadScript` and `loadHtml` are synchronous, so the inserted
  markup is bound with the rest of the page. The tab and panel bind to
  `model.modChangelogs`.
- **Placement.** The tab is appended to `#left-panel-tabs`, so it is the third tab. The
  panel goes before `#left-panel-footer`, after the stock panels.
- **Start-up.** `model.setup()` sets the group to `news` on every load of `start`, so the
  stored `community_tab_group` never reopens on CHANGELOGS, and the panel never shows
  after the mod is disabled.
- **Width.** The stock tabs share the row equally (`flex: 1`) and have no side padding.
  CHANGELOGS is the longest label, and Chrome 40 shrinks a flex item below its text, so
  the tab takes `min-width: -webkit-min-content` and 6px of side padding. Another mod can
  add a fourth tab (Exiles adds EXILES). Measured on build 124755 at a 351px panel: with
  four tabs every label stays inside its tab on CEF and on Coherent, and the narrowest gap
  between two labels is 6.2px.
- **Styling.** The tab reuses the stock `left-tab` and `left-tab-active` classes, because
  stock declares the active colours `!important`. Everything else uses the mod's own
  `mod-changelogs` names, so no rule ties with a stock selector. The tab is a `<div>`, as
  the stock tabs are, so a rule for `button` never reaches it. Legion's menu theme, on by
  default, gives every `<button>` an `!important` dark red fill and border: with the tab
  a `<button>`, Legion alone showed it as a red box beside plain NEWS and RANKINGS. As a
  `<div>`, on both backends its computed style matches the NEWS tab at rest, on a real hover,
  selected, and selected on hover, with no theme, with Legion's, with Bugs', and with
  both, apart from the side padding and `min-width` above and the last tab's border.
- **Other mods' tabs.** Exiles adds an EXILES tab that opens on every load of `start`
  and hides the stock panels by id, not this one. It and other mods that add a tab here
  keep one open through a jQuery event on `document`, `extMenuOpen`, with the opening
  tab's name: each tab triggers it when it opens, and closes when another's name
  arrives. This tab joins in as `mod-changelogs`: it triggers the event when the panel
  opens, and sets the group to `null` when another tab's event arrives while it is open.
  Without this, EXILES picked while CHANGELOGS was open showed both panels at once.
- **Text.** Every string goes through `loc("!LOC:…")` in `changelogs.js`, and the markup
  binds it with `text:`. Stock translates `<loc>` elements once, in `boot_suffix.js`,
  before scene mods load, so a `<loc>` in the inserted markup would never be translated.
  Mod Translations supplies the other languages; see "Translations".

## The parser

`changelog_core.js` turns a changelog into entries, and an entry's body into blocks. It
has no DOM or engine access, so Node tests it against fixtures cut from real changelogs:
Quitch's mods, Second Wave, Sandbox Utilities, and Icarus Maps. The fixtures keep their
authors' formatting, so Prettier and markdownlint skip `test/fixtures`. A file parses the
same with `\n`, `\r\n`, or `\r` line ends, and with or without a byte order mark.

- **Entries.** An entry starts at each `##` heading, or at each `#` heading when the file
  has no `##`, as Icarus Maps' has not. A heading inside fenced code or a list item does
  not count. Text before the first entry, such as the file's `# CHANGELOG` and an
  introduction, is left out. A file with text but no heading is one entry with no
  heading.
- **Headings.** The heading's markup is read first, so `**v1.2.0**` and release-please's
  `[1.2.0](compare link)` give their text. A version at the start of the heading
  (`v1.2.0`, `[1.2.0]`, `1.2.0`, `1.2.0-beta.1`, `1.2.0+build.5`, `v2`) and a date
  anywhere in it (`YYYY-MM-DD` or `YYYY/MM/DD`, kept as `YYYY-MM-DD`, with any brackets
  around it) are taken out. What is left, without separators at its ends or brackets
  around all of it, is the title, such as `Unreleased` from `[Unreleased]`. A date in
  another form stays in the title: GWO's `v4.0.2 - 2020-08-1` has the version `4.0.2`
  and the title `2020-08-1`.
- **Body.** A subset of CommonMark: headings; bullet and numbered lists, nested by
  indentation, with lazy continuation lines; paragraphs; and fenced code. Where
  implementations differ, it follows micromark, the CommonMark reference: a line that
  starts with an item marker, such as `2024. Big year`, starts a list, and only spaces
  and tabs count as blank or as indentation. Link reference definitions to `http` and
  `https` addresses, which Keep a Changelog ends a file with, are left out. Inside the
  blocks: bold, italic, code spans, backslash escapes, and `http` and `https` links,
  written as `[text](url)`, `<url>`, or a bare address. Bold and italic follow
  CommonMark's delimiter rules, so `***both***` is both. A link's text never holds
  another link: one inside it shows as text. Lists or emphasis nested more than 16 deep
  stay as text, so code that walks the tree cannot run out of stack. Anything else stays
  as the text it is written as: block quotes, tables, HTML, images, setext headings,
  thematic breaks, indented code, reference links, hard line breaks, and links to other
  schemes. The result is a tree of plain objects, never HTML.
- **Cost.** GWO's 156 KB changelog, the largest tested, splits into 347 entries in 2 to
  70 ms, and parsing every one of their bodies takes 4 to 120 ms. CEF gives the low
  figures and Coherent the high ones, and the time for one engine varies up to tenfold
  between runs. The view parses a body only when it first shows it, apart from a body
  that starts with a link reference definition, which it parses to see whether anything
  is left (see The view). Unclosed brackets
  and emphasis marks cost one pass, not one each: 60 KB of `*a` parses in under 30 ms on
  both. Lazy lines are read once each: 100,000 of them, 200 KB, split and parse in under
  0.1 s each on both.

## Reading the changelogs

`sources.js` reads the changelogs the first time the panel opens, not on every visit to
the main menu, so a player who never opens it reads no file. The tab's dot needs only
Community Mods' list (see The tab's dot). `sources_core.js` holds the decisions that need
no engine, so Node tests them.

- **Which mods.** The records in Community Mods' list
  (`CommunityModsManager.installedMods()`) that are enabled, client and server. Community
  Mods loads that list from IndexedDB after the page starts, so the read waits for
  `installedModsLoaded()`, which resolves when the list is loaded or after 15 s and never
  rejects. After the 15 s, Community Mods goes on with the mods it knows, and so does the
  panel. From its first open, the panel also reads again whenever that list is written,
  so a list that loads late, or that Community Mods copies in from localStorage, still
  shows. A change during a read gets one more read after it. In a normal start nothing
  writes the list after the menu shows: none in 90 s on a profile with 37 enabled mods.
  Without Community Mods the panel shows the empty note and logs one line. The records
  are saved data, so any field may be missing or of another type: a record with no
  identifier or no usable path is left out, and an identifier listed twice gets one
  card.
- **Where.** A changelog is a `CHANGELOG.md`, in any case, in the root of the mod.
  - A folder mod (`installedPath` `/client_mods/<folder>/` or `/server_mods/<folder>/`)
    is read through `coui:` at its folder. The `coui:` file system ignores case.
  - An enabled client zip is mounted by Community Mods at its `mountPath`, so it is read
    there through `coui:` first.
  - Server zips are not mounted in `start`. `api.file.zip.catalog` lists a zip's files
    without mounting it, and only a zip with a changelog in its root is fetched, whole,
    and opened with JSZip (v2, global in every scene through `ui/boot.json`). The mod
    does not mount zips itself, because a local server inherits the mounts.
  - Each `coui:` file is checked with `api.file.exists` before it is read, because CEF
    logs an error for each `coui:` read that 404s. The check ignores case too.
  - Paths are escaped one segment at a time, so a `#`, `?`, or `%` in a folder name stays
    in the path. `coui:` decodes the escapes on both backends.
- **Result.** One card for each mod whose changelog has at least one entry to show (see
  The view), newest first
  by Community Mods' `timestamp`, which it takes from the mod's `date`; mods with no date
  come last, then by name. A card shows the mod's `display_name`, or its identifier when
  it has none, its version, and its date (blank for Community Mods' `Unknown`). A failed
  read gives no card and never an error.
- **Cost.** Zips are read one at a time, because each fetch loads a whole archive. On
  build 124755, with 37 enabled mods and 16 changelogs on CEF, and 35 and 15 on
  Coherent, the first open took 195 to 257 ms on both. Listing Legion's 49 MB client zip
  took 37 ms. Reading Second Wave's 20.9 MB companion zip took 58 ms on CEF and 46 ms on
  Coherent, and opening it 9 and 20 ms.

## The view

`view_core.js` decides which entries show and builds an entry's body; `changelogs.js`
binds them.

- **Which entries.** An entry titled `Unreleased`, in any case, is left out: the player
  sees only what a release has shipped. So is an entry whose body holds nothing, or only
  link reference definitions. A mod with no entry left has no card.
- **Order.** A card lists its entries in the file's order, so a changelog written newest
  first, as every tested one is, shows its newest entry first. The first 10 show. An
  "Older versions" button shows the rest, and focus moves to the first entry it showed,
  because the button goes away.
- **Cards and entries.** Each card and each entry has a header button that opens and
  closes it, as a News item does, with ▼ when closed and ▲ when open. All start closed.
  An entry's header is its version and title, such as `1.2.0 Fixes`, or "Changes" when
  it has neither, with its date on the right. Which cards and entries are open, and
  whether a card shows its older versions, is kept apart from the list, by mod
  identifier and by entry heading and its count, so two entries with the same heading
  open apart. A re-read of the changelogs keeps the card of each mod whose changelog is
  unchanged, so its markup stays, with the focus and the scroll position.
- **Body.** The body is built when its entry first opens: the parser's blocks become
  elements made with `createElement` and `createTextNode`, never HTML. A changelog's
  `<script>`, `<img onerror>`, or `data-bind` is shown as text, and Knockout does not
  bind inside the body. Headings become `h4` to `h6`, at the size of the body text. A numbered list keeps its start number.
- **Links.** The parser makes links to `http` and `https` addresses only. A click opens
  one in the player's browser with `engine.call("web.launchPage", …)`, as stock does
  for News links (`processNewsContent` in `start.js`), and never in the menu. The
  handler checks the scheme again before the call.
- **Styling.** The headers are buttons, and a body holds lists, paragraphs, and code,
  all of which `global.css` or Bootstrap style. Mod CSS loads before stock CSS, so each
  of these rules is scoped by the panel's id and outranks stock's by specificity, not
  `!important`. The exception is Legion's and Bugs' menu themes, on by default, which
  give every `<button>` their own background, border, shadow, and text colour, all
  `!important`. On a header with Bugs' hover colour, text fell to about 2:1. Only
  another `!important` beats theirs, so the header rules mark those four properties
  `!important` too, and the panel keeps its colours, as the News panel does under a
  theme. Chrome 40 does not lay out a `<button>` as a flex box, so a `<span>` inside
  each header does.

## The NEW badge

`seen_core.js` decides what is new; `changelogs.js` stores it and shows it.

- **What is stored.** `localStorage` key `com.pa.quitch.mod-changelogs.seen` holds, for
  each mod identifier, the version the player last saw. The stored text is saved data,
  so anything but an object of strings counts as an empty map, and an identifier such as
  `__proto__` is an ordinary key. A failed write is logged and the badges come back on
  the next visit.
- **Unknown mods.** A mod the map does not know is stored at its current version with no
  badge. So the first run, when no map exists, shows no badges, as does a mod installed
  since, and a list that arrives late or in parts adds no false ones.
- **The card badge.** A card shows NEW when its mod's version differs from the stored
  one. Opening the card stores the current version and clears the badge. A card that is
  already open when the changelogs are read again, after a mod updates during the
  visit, counts as seen at once.
- **Entry badges.** The entries above the one whose version is the stored version show
  NEW too: in file order, which is newest first in every changelog tested. They come
  from the map as it was at the first read of this visit to the menu, so they stay while
  the player reads the card, and go on the next visit. When no entry has the stored
  version, no entry is marked. A leading `v` is ignored on both sides. Tested on the
  4 fixtures and 15 installed changelogs, GWO's 347 entries among them: with the stored
  version set to the second, third, or fourth entry's, wherever there is one, exactly
  the entries above it are marked.
- **Look.** An outlined `NEW` beside the mod's name and beside an entry's label, in the
  name colour, so the contrast test covers it.

## The tab's dot

A dot on the CHANGELOGS tab says that a mod has changed since the player last opened the
panel. The NEW badges then say which.

![The main menu's tabs, with a dot at the top right of CHANGELOGS](tab-dot.png)

- **What is stored.** `localStorage` key `com.pa.quitch.mod-changelogs.listed` holds, for
  each mod with a changelog, its version when the panel last listed it. It is read as the
  seen map is, so a garbage value counts as an empty map and shows no dot. Version 1.0.0
  did not store it, so when it is missing the seen map stands in: a player who left a
  card's NEW unopened there gets the dot once.
- **When it shows.** When an enabled mod in the map is at another version in Community
  Mods' list. Only mods with a changelog are in the map, so no changelog is read for it.
  It is worked out as the menu loads and again each time that list is written.
- **When it clears.** When the panel opens, before the changelogs are read: every enabled
  mod in the map is stored at its current version. The cards keep their NEW until each is
  opened. A mod that updates while the panel is open shows no dot. Scene mods load before
  `model.setup()` picks News, so a menu left on CHANGELOGS loads with that group still
  set. Only a change to the tab counts as opening it: otherwise an update made in
  Community Mods, from a menu left on CHANGELOGS, could lose its dot.
- **Which mods.** Each read adds the mods that have a card and are not in the map, and
  takes out the enabled ones that have none, so a mod that stops shipping a changelog
  does not show a dot for each update. A disabled mod stays, so an update to it shows when
  it is enabled again. A mod installed since the panel last opened is not in the map, so
  it shows no dot until the panel has listed it, and nor does any mod before the panel
  first opens.
- **Look.** An 8px circle above the label's last letter, in the stock tab's `#61e6ff`. It
  is out of the flow, so the tab stays as wide as its label.

## Translations

- **Registration.** `global_mod_list/translations.js` registers the mod with Mod
  Translations, which reads `translations/<language>.json` for the player's language
  and adds its entries to the game's table, so `loc()` returns them. Mod Translations
  takes registrations from `global_mod_list`, which runs on every page before the
  scene's own scripts. The id is the folder name, `com.pa.quitch.mod-changelogs`, not
  the working copy's `-dev` identifier, because the files are found by their `coui://`
  path. `modinfo.json` lists Mod Translations under `dependencies`, so Community Mods
  installs it. Without it, the shim does nothing and the text stays in English.
- **Languages.** German, Spanish, French, Italian, Japanese, Korean, Dutch, Polish,
  Russian, and Simplified and Traditional Chinese, as GWO and GW Server Mods ship. The
  `languages` list names exactly these files, so Mod Translations requests no other: on
  CEF, each missing file would log an error on every page. "Mod" and "enabled" take GW
  Server Mods' wording, which follows the game's.
- **The tab.** The game leaves NEWS and RANKINGS in English in every language. The
  CHANGELOGS label is translated all the same, so that a player can tell what the tab
  holds. No translation may be wider than CHANGELOGS, which already fills its share of a
  four-tab row: on Coherent, the stock tabs then shrink below their text. Measured with
  EXILES as the fourth tab, ÄNDERUNGEN pushed RANKINGS 1px past its tab and CHANGEMENTS
  5px, so German says UPDATES and French HISTORIQUE. CEF keeps every tab as wide as its
  text, so it shows no such fault.
- **The catalogue.** `en-US.json` holds every key, with a note for translators. The
  loader never reads it. `test/translations.test.js` checks that it holds exactly the
  `!LOC:` keys in the shipped scripts, that each language file translates every one of
  them and nothing else, and that the shim registers exactly the files shipped.

## Accessibility (WCAG 2.2 AAA)

- **1.4.6 contrast:** every element that carries text draws its own solid background, so
  its contrast does not depend on the menu art behind the panel. `test/contrast.test.js`
  reads `changelogs.css`, fails on any background or text colour that is not solid hex,
  and fails below 7:1 for any text colour against any background. The tab is the one
  exception: it keeps the stock tab look, so its rules may use only `transparent` and
  the colours of the stock `.left-tab:hover`, and the test checks that. The tab's dot holds
  no text, so its fill may be the stock tab's text colour. Current values,
  on the panel background, a hovered or pressed header, and code:

  | Use                          | Colour    | `#031820` | `#062633` | `#0a2f3d` |
  | ---------------------------- | --------- | --------- | --------- | --------- |
  | Body text and entry label    | `#d2fffd` | 16.85:1   | 14.60:1   | 13.09:1   |
  | Name, headings, chevron, NEW | `#61e6ff` | 12.35:1   | 10.71:1   | 9.60:1    |
  | Version and date             | `#a6c8d0` | 10.21:1   | 8.85:1    | 7.93:1    |
  | Link, also underlined        | `#9fe9ff` | 13.48:1   | 11.69:1   | 10.47:1   |

- **2.1.1 keyboard / 4.1.2 name, role, value:** the tab is a `<div>` with `role="button"`
  and `tabindex="0"`, so Tab reaches it and a screen reader names it a button. It takes
  keys as a button does: Enter clicks it on the press and ignores the key's repeats, which
  would otherwise open and close the panel at the key-repeat rate, and Space clicks it once, on release, if the press began on the tab. Both cancel the key's default action. A key clicks the tab, rather
  than toggling the panel, so the stock click sound and other mods' click handlers run as
  for a mouse click. `aria-pressed` follows the panel. The stock tabs are plain `div`s
  that no key reaches. Each card and entry header
  is a `<button>` with `aria-expanded`, and each link is an `<a href>`, so Tab reaches
  them all in reading order.
- **1.1.1 non-text content / 1.4.1 use of colour:** the tab's dot is a shape that comes and
  goes, not a change of colour. It is a `role="img"` named with the translated NEW, so a
  screen reader names the tab "CHANGELOGS NEW".
- **2.4.7 / 2.4.13 focus:** stock removes every focus outline (`*:focus { outline: none }`
  in `global.css`). Inside the panel, a Tab or arrow key press shows a 2px `#61e6ff`
  outline on the focused button or link, and a mouse press hides it again, so mouse
  users see the stock look. Chrome 40 has no `:focus-visible`, so a class on the panel
  does this. The tab itself keeps the stock look, with no outline.
- **4.1.3 status messages:** the note is a `role="status"` region. It says that the
  changelogs are being read, then that no mod has one, or nothing. When it is empty, it
  stays in the page with no size, so a screen reader announces the next status.
- **2.2.2 / 2.3.3 motion:** no animation, transition, or flashing.
- **3.1.5 reading level:** plain wording, wrapped in `loc("!LOC:…")` so Mod Translations
  can supply translations.

## Tooling and the Chromium 150 constraint

PA renders its UI with CEF (Chromium 150), and a parse error takes out the whole script.
Before build 124757 a player could still choose Coherent UI (Chrome 40), and versions up
to 1.1.0 were written for both. Where this document gives a reason or a measurement for
Chrome 40 or Coherent, it explains code from then; new code need not support either.

- `eslint.config.mjs` bans everything after ES2026, the newest edition Chromium 150 runs
  in full, with es-x's `no-new-in-esnext` rules, and `ecmaVersion: 2026` makes newer
  syntax a parse error. It also bans a top-level `let`, `const`, or `class`: every script
  in a scene shares one global scope, so a name another script also declares is a
  SyntaxError.
- `stylelint.config.mjs` and `.browserslistrc` check CSS against `chrome 150`: the
  `stylelint-no-unsupported-browser-features` plugin checks each declaration, and
  hand-written lists ban what Chromium 150 drops and caniuse does not track. The one
  prefixed property and the one prefixed value written for Chrome 40 stay allowed.
- Logic with no DOM or engine access goes in `*_core.js` files, which Node loads and the
  tests measure against an 80% line floor. The scene scripts are engine and DOM wiring
  that Node cannot load, so Sonar excludes them from coverage.
- SonarCloud uses secretless analysis: `build.yml` trades the job's OIDC token for a Sonar
  token. A fork's or Dependabot's pull request skips the analysis.

## Verification in game

`npm run verify` cannot see the engine. In game, with the mod enabled:

1. The main menu shows NEWS, RANKINGS, and CHANGELOGS, and all three labels fit. With
   a fourth tab from another mod, all four labels still fit.
2. CHANGELOGS shows the panel and marks the tab active. NEWS or RANKINGS hides it, and
   CHANGELOGS hides theirs.
3. CHANGELOGS again empties the panel, as the stock tabs do.
4. Tab moves focus to CHANGELOGS, and Enter or Space opens and closes the panel. A held
   Enter toggles it once, and a held Space once, on release.
5. The menu opens on NEWS after a restart, even when CHANGELOGS was last open.
6. No new errors in the client log, including when the panel first opens.
7. The parser, run in the page on real changelogs read through `coui:`, gives the same
   entries and blocks as Node does on the same files.
8. The first open shows "Reading changelogs...", then one card for each enabled mod with
   a changelog in its root: folder mods, client zips, and server zips. A mod without a
   changelog, and a disabled mod, has no card. The cards are newest first.
9. With no such mod, the panel says that no enabled mod has a changelog.
10. No card shows an `Unreleased` entry, and a mod whose changelog has only that entry has
    no card.
11. A card opens and closes on a click, Enter, or Space, and so does each entry. An open
    entry shows its body: nested lists, numbered lists that start past 1, code, and
    links, styled as in this document.
12. A changelog with `<script>`, `<img onerror>`, or `data-bind` in it shows that text,
    adds no element, and runs nothing.
13. A link opens in the player's browser, not in the menu.
14. A card with more than 10 entries shows 10 and "Older versions", which shows the rest
    and moves focus to the 11th.
15. A re-read of the changelogs, from a change to Community Mods' list, leaves open cards
    and entries open, and keeps the focus and the scroll position.
16. Tab shows a focus outline in the panel, and a mouse press hides it.
17. With Legion's or Bugs' menu theme on, the headers keep the panel's colours, at rest
    and on hover.
18. With Legion's theme, Bugs' theme, both, or neither, the CHANGELOGS tab looks like
    NEWS at rest, on hover, and selected.
19. With Exiles on, EXILES picked while CHANGELOGS is open closes the panel, and
    CHANGELOGS picked while EXILES is open closes Exiles' panel.
20. With no stored map, the panel shows no NEW and stores every mod's version. With one
    mod's stored version set to an older entry's, only that card shows NEW, with NEW on
    the entries above that version. Opening the card clears the card's NEW and keeps the
    entries'; the next visit shows none. A garbage stored value acts as a first run.
21. With the UI language set to each shipped language, the tab, the notes, "Older
    versions", "Changes", and NEW show that language's text, and the tab labels still
    fit. `ModTranslations.registered()` shows the mod with every key added and none
    replaced. With a language not shipped, such as Swedish, the text stays in English,
    and the log has no line about a missing file of this mod.
22. With no stored maps, the tab has no dot, and opening the panel stores the listed map.
    With one mod's listed version changed, the dot shows as the menu loads, and no
    changelog is read. Opening the panel clears it at once and leaves the card's NEW, and
    it stays off after a reload. With only the seen map stored, a version that differs
    there shows the dot. A garbage listed map shows none. A change to a mod's version in
    Community Mods' list shows it while the panel is closed and not while it is open. A
    menu left on CHANGELOGS still shows the dot for a mod updated since, also when
    Community Mods' list is ready before the scene mods load. The tab is as wide with the
    dot as without it.
