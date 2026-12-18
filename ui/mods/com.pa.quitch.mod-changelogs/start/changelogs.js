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

  model.modChangelogs = {
    showing: showing,
    toggle: toggle,
    // A held Enter clicks a button on every repeat. Knockout cancels the key's
    // default action, the click, unless the handler returns true.
    keydown: function (data, event) {
      var native = event.originalEvent || event;
      return !(event.keyCode === 13 && native.repeat);
    },
    text: {
      tab: loc("!LOC:CHANGELOGS"),
      empty: loc("!LOC:No enabled mod has a changelog."),
    },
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
