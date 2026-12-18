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

  var text = {
    tab: loc("!LOC:CHANGELOGS"),
    reading: loc("!LOC:Reading changelogs..."),
    empty: loc("!LOC:No enabled mod has a changelog."),
  };
  var mods = ko.observableArray([]);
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
      reading = false;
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

  model.modChangelogs = {
    showing: showing,
    toggle: toggle,
    // A held Enter clicks a button on every repeat. Knockout cancels the key's
    // default action, the click, unless the handler returns true.
    keydown: function (data, event) {
      var native = event.originalEvent || event;
      return !(event.keyCode === 13 && native.repeat);
    },
    text: text,
    mods: mods,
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
})();
