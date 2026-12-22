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

  function waiting(map, mods) {
    return mods.some(function (mod) {
      return changed(map, mod);
    });
  }

  // Stores the current version of each mod the map knows at another one.
  // Returns how many there were.
  function catchUp(map, mods) {
    var late = mods.filter(function (mod) {
      return changed(map, mod);
    });
    late.forEach(function (mod) {
      see(map, mod);
    });
    return late.length;
  }

  // Takes out each enabled mod that has no card, so a mod that no longer ships
  // a changelog is never waiting. Returns how many were taken out.
  function forget(map, enabled, cards) {
    var carded = Object.create(null);
    var gone;
    cards.forEach(function (mod) {
      carded[mod.identifier] = true;
    });
    gone = enabled.filter(function (mod) {
      return has.call(map, mod.identifier) && !carded[mod.identifier];
    });
    gone.forEach(function (mod) {
      delete map[mod.identifier];
    });
    return gone.length;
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
    waiting: waiting,
    catchUp: catchUp,
    forget: forget,
    fresh: fresh,
  };
})();

if (typeof module !== "undefined") {
  module.exports = modChangelogsSeen;
}
