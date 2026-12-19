var modChangelogsSources = (function () {
  var CHANGELOG = /^changelog\.md$/i;

  function text(value) {
    return typeof value === "string" ? value : "";
  }

  // A path from Community Mods, one segment at a time, so a `#`, `?` or `%` in a
  // folder name stays part of the path. coui: decodes the escapes. A lone
  // surrogate has no URL form: encodeURIComponent throws, and there is no read.
  function read(type, path) {
    var link;
    try {
      link =
        "coui:/" +
        path
          .split("/")
          .map(function (segment) {
            return encodeURIComponent(segment);
          })
          .join("/");
    } catch (error) {
      return null;
    }
    return { type: type, path: path, url: link };
  }

  function isFolder(path) {
    return path.charAt(0) === "/" && path.charAt(path.length - 1) === "/";
  }

  // Where a mod's changelog can be read, in the order to try. Folder mods and
  // client zips that Community Mods has mounted are files under `coui:`;
  // server zips and unmounted client zips are read out of the zip itself.
  function reads(record) {
    var installed = text(record.installedPath);
    var mount = text(record.mountPath);
    var tries = [];
    if (record.fileSystem) {
      if (isFolder(installed)) {
        tries = [read("file", installed + "CHANGELOG.md")];
      }
    } else if (installed.charAt(0) === "/") {
      tries =
        record.context === "client" && isFolder(mount)
          ? [read("file", mount + "CHANGELOG.md"), read("zip", installed)]
          : [read("zip", installed)];
    }
    return tries.filter(function (entry) {
      return entry !== null;
    });
  }

  // The enabled mods, each with where its changelog may be. Records come from
  // Community Mods' saved list, so any field may be missing or of another type.
  function sources(records) {
    var seen = {};
    var out = [];
    (Array.isArray(records) ? records : []).forEach(function (record) {
      var identifier;
      var tries;
      if (!record || record.enabled !== true) {
        return;
      }
      identifier = text(record.identifier);
      tries = reads(record);
      // The prefix keeps `constructor` and `__proto__` off Object.prototype.
      if (identifier === "" || tries.length === 0 || seen["#" + identifier]) {
        return;
      }
      seen["#" + identifier] = true;
      out.push({
        identifier: identifier,
        name: text(record.display_name) || identifier,
        version: text(record.version),
        date: record.date === "Unknown" ? "" : text(record.date),
        timestamp:
          typeof record.timestamp === "number" && record.timestamp > 0
            ? record.timestamp
            : 0,
        reads: tries,
      });
    });
    return out;
  }

  // The name of the changelog in the root of a zip, from api.file.zip.catalog.
  function changelogIn(catalog) {
    var i;
    var name;
    if (!Array.isArray(catalog)) {
      return null;
    }
    for (i = 0; i < catalog.length; i++) {
      name = catalog[i] && text(catalog[i].name);
      if (CHANGELOG.test(name)) {
        return name;
      }
    }
    return null;
  }

  // Newest first by Community Mods' timestamp, which it takes from the mod's
  // date; mods with no date last, then by name.
  function order(mods) {
    return mods.slice().sort(function (a, b) {
      var left = a.name.toLowerCase();
      var right = b.name.toLowerCase();
      if (a.timestamp !== b.timestamp) {
        return b.timestamp - a.timestamp;
      }
      if (left !== right) {
        return left < right ? -1 : 1;
      }
      if (a.identifier === b.identifier) {
        return 0;
      }
      return a.identifier < b.identifier ? -1 : 1;
    });
  }

  return {
    sources: sources,
    changelogIn: changelogIn,
    order: order,
  };
})();

if (typeof module !== "undefined") {
  module.exports = modChangelogsSources;
}
