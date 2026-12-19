var modChangelogsSeen = (function () {
  var has = Object.prototype.hasOwnProperty;

  function text(value) {
    return typeof value === "string" ? value : "";
  }

  // A heading's version has its `v` taken off by the parser, and a mod's
  // version may still have one.
  function version(value) {
    return text(value)
      .replace(/^\s*v(?=\d)/i, "")
      .trim();
  }

  // The stored map of mod identifier to the version last seen. The value is
  // saved data, so anything but an object of strings counts as no map.
  function parse(stored) {
    var map = Object.create(null);
    var data;
    try {
      data = JSON.parse(stored);
    } catch (e) {
      return map;
    }
    if (data && typeof data === "object" && !Array.isArray(data)) {
      Object.keys(data).forEach(function (identifier) {
        if (typeof data[identifier] === "string") {
          map[identifier] = data[identifier];
        }
      });
    }
    return map;
  }

  function copy(map) {
    var result = Object.create(null);
    Object.keys(map).forEach(function (identifier) {
      result[identifier] = map[identifier];
    });
    return result;
  }

  // Adds each mod the map does not know, as seen at its current version, so
  // a first run, or a mod installed since, shows no badge. Returns how many
  // were added.
  function remember(map, mods) {
    var added = 0;
    mods.forEach(function (mod) {
      if (!has.call(map, mod.identifier)) {
        map[mod.identifier] = text(mod.version);
        added++;
      }
    });
    return added;
  }

  function see(map, mod) {
    map[mod.identifier] = text(mod.version);
  }

  function changed(map, mod) {
    return (
      has.call(map, mod.identifier) &&
      version(map[mod.identifier]) !== version(mod.version)
    );
  }

  // How many entries, from the top, are newer than the version the map holds
  // for the mod: those above the entry for that version. None when the mod has
  // not changed or no entry has that version.
  function fresh(map, mod) {
    var target;
    var i;
    if (!changed(map, mod)) {
      return 0;
    }
    target = version(map[mod.identifier]);
    for (i = 0; i < mod.entries.length; i++) {
      if (version(mod.entries[i].version) === target) {
        return i;
      }
    }
    return 0;
  }

  return {
    parse: parse,
    copy: copy,
    remember: remember,
    see: see,
    changed: changed,
    fresh: fresh,
  };
})();

if (typeof module !== "undefined") {
  module.exports = modChangelogsSeen;
}
