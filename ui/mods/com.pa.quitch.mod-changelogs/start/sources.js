var modChangelogsLoad = (function () {
  var core = modChangelogsSources;

  function resolved(value) {
    return $.Deferred().resolve(value).promise();
  }

  // Community Mods loads its list from IndexedDB after the page starts.
  // installedModsLoaded resolves once it has, or with false after 15 s while
  // the list may still be loading; then wait for the list itself.
  function records() {
    var mods = window.CommunityModsManager;
    var deferred = $.Deferred();
    if (!mods || typeof mods.installedModsLoaded !== "function") {
      console.log(
        "Mod Changelogs: Community Mods is missing, so no mod is read"
      );
      return resolved([]);
    }
    function list() {
      deferred.resolve(mods.installedMods());
    }
    mods.installedModsLoaded().done(function (loaded) {
      var ready = mods.installedMods.ready;
      if (
        !loaded &&
        ready &&
        typeof ready.state === "function" &&
        ready.state() === "pending"
      ) {
        ready.always(list);
      } else {
        list();
      }
    });
    return deferred.promise();
  }

  // CEF logs an error for each coui: read that 404s, so check first.
  function readFile(read) {
    var deferred = $.Deferred();
    api.file.exists(read.path).then(
      function (exists) {
        if (!exists) {
          deferred.resolve(null);
          return;
        }
        $.ajax({ url: read.url, dataType: "text" }).then(
          function (text) {
            deferred.resolve(text);
          },
          function () {
            deferred.resolve(null);
          }
        );
      },
      function () {
        deferred.resolve(null);
      }
    );
    return deferred.promise();
  }

  function catalog(path) {
    var deferred = $.Deferred();
    api.file.zip.catalog(path).then(
      function (files) {
        deferred.resolve(core.changelogIn(files));
      },
      function () {
        deferred.resolve(null);
      }
    );
    return deferred.promise();
  }

  // Reads one file out of a zip without mounting it: a mount is inherited by
  // local servers. JSZip (v2) is global in every scene through ui/boot.json.
  function unzip(url, name) {
    var deferred = $.Deferred();
    var request = new XMLHttpRequest();
    request.open("GET", url, true);
    request.responseType = "arraybuffer";
    request.onload = function () {
      var text = null;
      try {
        text = new JSZip(request.response).file(name).asText();
      } catch (error) {
        console.log("Mod Changelogs: could not read " + name + " in " + url);
      }
      deferred.resolve(text);
    };
    request.onerror = function () {
      deferred.resolve(null);
    };
    request.send();
    return deferred.promise();
  }

  // Zips run to tens of megabytes and are read whole, so one at a time.
  function queue() {
    var last = resolved(null);
    return function (work) {
      last = last.then(function () {
        return work();
      });
      return last;
    };
  }

  function readZip(read, inTurn) {
    return catalog(read.path).then(function (name) {
      if (name === null) {
        return null;
      }
      return inTurn(function () {
        return unzip(read.url, name);
      });
    });
  }

  function readFirst(reads, inTurn) {
    var read = reads[0];
    if (!read) {
      return resolved(null);
    }
    return (read.type === "zip" ? readZip(read, inTurn) : readFile(read)).then(
      function (text) {
        return typeof text === "string"
          ? text
          : readFirst(reads.slice(1), inTurn);
      }
    );
  }

  // Resolves with the enabled mods whose changelog has at least one entry,
  // newest first. Never rejects.
  return function () {
    return records().then(function (list) {
      var inTurn = queue();
      var mods = core.sources(list);
      var reads = mods.map(function (mod) {
        return readFirst(mod.reads, inTurn).then(function (text) {
          var entries = text === null ? [] : modChangelogsChangelog.split(text);
          return entries.length === 0
            ? null
            : {
                identifier: mod.identifier,
                name: mod.name,
                version: mod.version,
                date: mod.date,
                timestamp: mod.timestamp,
                entries: entries,
              };
        });
      });
      return $.when.apply($, reads).then(function () {
        return core.order(
          Array.prototype.slice.call(arguments).filter(function (mod) {
            return mod !== null;
          })
        );
      });
    });
  };
})();
