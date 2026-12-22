(function () {
  var tabs = $("#left-panel-tabs");

  if (!tabs.length || !ko.isObservable(model.communityTabGroup)) {
    console.log(
      "Mod Changelogs: the main menu has no community tabs, so no tab was added"
    );
    return;
  }

  var group = "changelogs";
  var showing = ko.pureComputed(function () {
    return model.communityTabGroup() === group;
  });

  var toggle = function () {
    model.communityTabGroup(showing() ? null : group);
  };

  // The tab is a div, as the stock tabs are, because Legion's menu theme
  // restyles every button with !important. It takes keys as a button does:
  // Enter on press, without repeats, and Space on release of a press that
  // began on the tab. Both click it, so the click sound and other mods' click
  // handlers run too.
  var spacePressed = false;
  var tabKeydown = function (data, event) {
    var native = event.originalEvent || event;
    if (event.keyCode === 13 && !native.repeat) {
      event.currentTarget.click();
    }
    if (event.keyCode === 32 && !native.repeat) {
      spacePressed = true;
    }
    return event.keyCode !== 13 && event.keyCode !== 32;
  };
  var tabKeyup = function (data, event) {
    if (event.keyCode === 32 && spacePressed) {
      spacePressed = false;
      event.currentTarget.click();
    }
    return event.keyCode !== 32;
  };
  var tabBlur = function () {
    spacePressed = false;
  };

  // A held Enter clicks a button or link on every repeat. Knockout and jQuery
  // cancel the key's default action, the click, when the handler returns false.
  var keydown = function (data, event) {
    var native = event.originalEvent || event;
    return !(event.keyCode === 13 && native.repeat);
  };

  var text = {
    tab: loc("!LOC:CHANGELOGS"),
    reading: loc("!LOC:Reading changelogs..."),
    empty: loc("!LOC:No enabled mod has a changelog."),
    older: loc("!LOC:Older versions"),
    changes: loc("!LOC:Changes"),
    badge: loc("!LOC:NEW"),
  };
  var view = modChangelogsView;
  var seen = modChangelogsSeen;
  var mods = ko.observableArray([]);

  // The version of each mod the player has seen, as stored, and as it was
  // when this visit to the menu first read the changelogs. Entry badges come
  // from the second, so opening a card does not clear them.
  var storageKey = "com.pa.quitch.mod-changelogs.seen";
  var stored = null;
  var before = null;
  var save = function (key, map) {
    try {
      localStorage.setItem(key, JSON.stringify(map));
    } catch (e) {
      console.error("Mod Changelogs: could not store the versions seen: " + e);
    }
  };

  // The version of each mod with a changelog when the panel last listed it. An
  // enabled mod at another version puts the dot on the tab, so the dot needs
  // no changelog read. Version 1.0.0 stored only the versions seen.
  var listedKey = "com.pa.quitch.mod-changelogs.listed";
  var listed = seen.parse(
    localStorage.getItem(listedKey) || localStorage.getItem(storageKey)
  );
  var enabled = ko.pureComputed(function () {
    var manager = window.CommunityModsManager;
    return manager && ko.isObservable(manager.installedMods)
      ? modChangelogsSources.sources(manager.installedMods())
      : [];
  });
  // Until setup() picks News, the group is the one stored on the last visit, so
  // only a change to this tab opens the panel.
  var panelOpen = ko.observable(false);
  showing.subscribe(function (value) {
    panelOpen(value);
  });
  var dot = ko.observable(false);
  var mark = function () {
    var list = enabled();
    if (panelOpen() && seen.catchUp(listed, list) > 0) {
      save(listedKey, listed);
    }
    dot(seen.waiting(listed, list));
  };
  ko.computed(mark);

  // Which cards, entries, and older versions are open, kept apart from the
  // list so a re-read leaves them as they were. A heading has no line break,
  // so each key names one entry.
  var state = {};
  var remembered = function (key) {
    if (!Object.prototype.hasOwnProperty.call(state, key)) {
      state[key] = ko.observable(false);
    }
    return state[key];
  };

  var entryRow = function (identifier, key, entry, fresh) {
    var open = remembered("entry\n" + identifier + "\n" + key);
    return {
      label: view.label(entry, text.changes),
      fresh: fresh,
      date: entry.date || "",
      body: entry.body,
      open: open,
      toggle: function () {
        open(!open());
      },
    };
  };

  var card = function (mod) {
    var open = remembered("mod\n" + mod.identifier);
    var all = remembered("all\n" + mod.identifier);
    var keys = view.keys(mod.entries);
    var fresh = seen.fresh(before, mod);
    var badge = ko.observable(false);
    // An open card is seen, so its badge goes.
    var look = function () {
      if (open.peek() && seen.changed(stored, mod)) {
        seen.see(stored, mod);
        save(storageKey, stored);
      }
      badge(seen.changed(stored, mod));
    };
    look();
    return {
      name: mod.name,
      version: mod.version,
      date: mod.date,
      open: open,
      badge: badge,
      toggle: function () {
        open(!open());
        look();
      },
      rows: ko.pureComputed(function () {
        return view.visible(mod.entries, all()).map(function (entry, i) {
          return entryRow(mod.identifier, keys[i], entry, i < fresh);
        });
      }),
      older: ko.pureComputed(function () {
        return view.hidden(mod.entries, all()) > 0;
      }),
      // The button goes away, so focus moves to the first entry it showed.
      showOlder: function (data, event) {
        var item = $(event.currentTarget).closest(".mod-changelogs-mod");
        all(true);
        item.find(".mod-changelogs-entry-toggle").eq(view.newest).focus();
      },
    };
  };
  // A mod whose changelog is unchanged keeps its card, so a re-read leaves
  // its markup, the focus, and the scroll position as they were.
  var made = Object.create(null);
  var cards = ko.pureComputed(function () {
    var next = Object.create(null);
    var list = mods().map(function (mod) {
      var old = made[mod.identifier];
      var kept = old && _.isEqual(old.mod, mod) ? old.card : card(mod);
      next[mod.identifier] = { mod: mod, card: kept };
      return kept;
    });
    made = next;
    return list;
  });

  // An entry's body, built when the entry first shows. Knockout must not bind
  // inside it: the text is the mod author's.
  ko.bindingHandlers.modChangelogsBody = {
    init: function (element, valueAccessor) {
      element.appendChild(view.render(ko.unwrap(valueAccessor()), document));
      return { controlsDescendantBindings: true };
    },
  };
  var read = ko.observable(false);
  var note = ko.pureComputed(function () {
    if (!read()) {
      return text.reading;
    }
    return mods().length === 0 ? text.empty : "";
  });

  // One read at a time: a change to the list during a read gets one more read
  // after it.
  var reading = false;
  var again = false;
  var load = function () {
    if (reading) {
      again = true;
      return;
    }
    reading = true;
    modChangelogsLoad().then(function (list) {
      var updates;
      reading = false;
      if (!stored) {
        stored = seen.parse(localStorage.getItem(storageKey));
        before = seen.copy(stored);
      }
      if (seen.remember(stored, list) > 0) {
        save(storageKey, stored);
      }
      updates = seen.remember(listed, list);
      // When the mods changed during the read, the next read decides.
      if (!again) {
        updates += seen.forget(listed, enabled(), list);
      }
      if (updates > 0) {
        save(listedKey, listed);
        mark();
      }
      mods(list);
      read(true);
      if (again) {
        again = false;
        load();
      }
    });
  };

  // Reads every changelog the first time the panel opens, not on every visit
  // to the main menu, then again when Community Mods' list changes. That list
  // can arrive after Community Mods' 15 s timeout, or be copied in later from
  // localStorage; a normal start writes it before the menu shows.
  var opened = showing.subscribe(function (value) {
    var manager = window.CommunityModsManager;
    if (!value) {
      return;
    }
    opened.dispose();
    load();
    if (manager && ko.isObservable(manager.installedMods)) {
      manager.installedMods.subscribe(function () {
        load();
      });
    }
  });

  // Exiles and other mods that add a tab here keep one tab open through a
  // shared jQuery event: each announces its own opening and closes when
  // another announces. The stock tabs do not take part.
  var menu = "mod-changelogs";
  showing.subscribe(function (value) {
    if (value) {
      $(document).trigger("extMenuOpen", [menu]);
    }
  });
  $(document).on("extMenuOpen.modChangelogs", function (event, id) {
    if (id !== menu && showing()) {
      model.communityTabGroup(null);
    }
  });

  model.modChangelogs = {
    showing: showing,
    dot: dot,
    toggle: toggle,
    tabKeydown: tabKeydown,
    tabKeyup: tabKeyup,
    tabBlur: tabBlur,
    keydown: keydown,
    text: text,
    mods: mods,
    cards: cards,
    note: note,
  };

  // Scene mods load before ko.applyBindings, so stock binds this markup.
  var markup = $(
    $.parseHTML(
      loadHtml(
        "coui://ui/mods/com.pa.quitch.mod-changelogs/start/changelogs.html"
      )
    )
  );
  var panel = markup.filter("#mod-changelogs");
  var footer = $("#left-panel-footer");

  tabs.append(markup.filter(".left-tab"));
  if (footer.length) {
    footer.before(panel);
  } else {
    tabs.parent().append(panel);
  }

  // As stock opens News links (processNewsContent in start.js): in the
  // player's browser, never in the menu.
  panel
    .on("click", "a.mod-changelogs-link", function () {
      var href = this.getAttribute("href") || "";
      if (/^https?:\/\//i.test(href)) {
        engine.call("web.launchPage", href);
      }
      return false;
    })
    .on("keydown", "a.mod-changelogs-link", function (event) {
      return keydown(null, event);
    });

  // Stock hides every focus outline. The panel shows it to keyboard users
  // only: Chrome 40 has no :focus-visible.
  $(document)
    .on("keydown.modChangelogs", function (event) {
      if (event.keyCode === 9 || (event.keyCode >= 37 && event.keyCode <= 40)) {
        panel.addClass("mod-changelogs-keys");
      }
    })
    .on("mousedown.modChangelogs", function () {
      panel.removeClass("mod-changelogs-keys");
    });
})();
