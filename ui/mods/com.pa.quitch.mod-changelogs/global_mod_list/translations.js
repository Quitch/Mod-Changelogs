(function () {
  var translations = window.ModTranslations;

  if (!translations || typeof translations.register !== "function") {
    return;
  }

  try {
    translations.register("com.pa.quitch.mod-changelogs", {
      languages: [
        "de",
        "es-ES",
        "fr",
        "it",
        "ja",
        "ko",
        "nl",
        "pl-PL",
        "ru",
        "zh-CN",
        "zh-TW",
      ],
    });
  } catch (e) {
    console.error("Mod Changelogs: translations not registered: " + e);
  }
})();
