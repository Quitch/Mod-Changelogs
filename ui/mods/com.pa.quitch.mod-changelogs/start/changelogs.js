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

  model.modChangelogs = {
    showing: showing,
    toggle: function () {
      model.communityTabGroup(showing() ? null : group);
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
