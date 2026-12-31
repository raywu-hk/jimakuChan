import { chromium } from "playwright";
export async function runPresetMigrationBrowserChecks(): Promise<void> {
  const appRoot = new URL(process.env.JIMAKU_ROOT || "http://localhost:4444/");
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  let failures = 0;
  const check = (name, ok, actual = "") => {
    console.log((ok ? "PASS " : "FAIL ") + name + (actual ? `  ${JSON.stringify(actual)}` : ""));
    if (!ok) failures++;
  };

  try {
    await page.goto(new URL("index.html", appRoot).href);
    await page.waitForFunction(() => window.jimakuApp && window.jimakuApp.store);
    const initial = await page.evaluate(() => ({
      settings: window.jimakuApp.S,
      translationMethodControls: document.querySelectorAll('[data-seg="translationMethod"]').length,
      chromeStatus: document.getElementById("chromeApiStatus"),
      hasChromeTranslator: "chromeTranslator" in window,
      controls: document.querySelectorAll(
        '[data-bind="interimLeft"], [data-bind="interimRight"], [data-bind="interimOpacity"], [data-bind="transLive"], [data-bind="transLiveGas"], [data-bind="transLiveInterval"]',
      ).length,
    }));
    check(
      "fresh settings use TinyTranslate without a Chrome translation option",
      initial.settings.translationMethod === "tinytranslate" &&
        initial.translationMethodControls === 0 &&
        initial.chromeStatus === null &&
        !initial.hasChromeTranslator &&
        [
          "transLive",
          "transLiveGas",
          "transLiveInterval",
          "interimLeft",
          "interimRight",
          "interimOpacity",
        ].every((key) => !(key in initial.settings)) && initial.controls === 0,
    );

    await page.waitForFunction(
      () =>
        document.getElementById("translationStatus").textContent.includes("TinyTranslate") &&
        !document.getElementById("btnDownloadModels").hidden,
    );
    const tinyTranslateControls = await page.evaluate(() => ({
      status: document.getElementById("translationStatus").textContent,
      buttonHidden: document.getElementById("btnDownloadModels").hidden,
    }));
    check(
      "TinyTranslate selection shows local model preparation without starting a download",
      tinyTranslateControls.status.includes("TinyTranslate") && !tinyTranslateControls.buttonHidden,
      tinyTranslateControls,
    );

    await page.evaluate(() => {
      const data = JSON.parse(localStorage.getItem("jimakuChan_v2_presets"));
      data.defaultsRev = 5;
      data.current = "default";
      data.presets.default.settings = Object.assign({}, window.jimakuApp.S, {
        timer: 4321,
        translationMethod: "gas",
        gasKey: "legacy-script-id",
        transLive: true,
        transLiveGas: true,
        transLiveInterval: 2000,
        interimLeft: " << ",
        interimRight: " >>",
        interimOpacity: 70,
      });
      data.presets.custom1.settings = {
        timer: 1234,
        translationMethod: "chrome",
        transLive: false,
        interimLeft: " << ",
      };
      data.presets.older = {
        name: "Older",
        settings: { timer: 900 },
        builtin: false,
        lastModified: null,
      };
      localStorage.setItem("jimakuChan_v2_presets", JSON.stringify(data));
    });
    await page.reload();
    await page.waitForFunction(
      () => window.jimakuApp && window.jimakuApp.store.currentId === "default",
    );
    const migrated = await page.evaluate(() => {
      const data = JSON.parse(localStorage.getItem("jimakuChan_v2_presets"));
      const obsolete = [
        "transLive",
        "transLiveGas",
        "transLiveInterval",
        "interimLeft",
        "interimRight",
        "interimOpacity",
      ];
      const hasObsolete = (value) => obsolete.some((key) => Object.hasOwn(value, key));
      return {
        revision: data.defaultsRev,
        current: data.current,
        selection: window.jimakuApp.store.currentId,
        currentHasObsolete: hasObsolete(window.jimakuApp.S),
        translationMethod: data.presets.default.settings.translationMethod,
        customTranslationMethod: data.presets.custom1.settings.translationMethod,
        hasGasKey: Object.hasOwn(data.presets.default.settings, "gasKey"),
        timers: [
          data.presets.default.settings.timer,
          data.presets.custom1.settings.timer,
          data.presets.older.settings.timer,
        ],
        noObsolete: Object.values(data.presets).every(
          (preset) => !preset.settings || !hasObsolete(preset.settings),
        ),
      };
    });
    check(
      "revision 9 migrates every preset to TinyTranslate and removes obsolete values",
      migrated.revision === 9 &&
        migrated.translationMethod === "tinytranslate" &&
        migrated.customTranslationMethod === "tinytranslate" &&
        migrated.noObsolete,
      migrated,
    );
    check(
      "migration preserves the selected preset and unrelated values",
      migrated.current === "default" &&
        migrated.selection === "default" &&
        JSON.stringify(migrated.timers) === JSON.stringify([4321, 1234, 900]) &&
        !migrated.currentHasObsolete,
      migrated,
    );
    check(
      "legacy GAS translation settings move to TinyTranslate and lose the deployment ID",
      migrated.translationMethod === "tinytranslate" &&
        migrated.customTranslationMethod === "tinytranslate" &&
        !migrated.hasGasKey,
      migrated,
    );

    const importedStore = await page.evaluate(() => {
      const store = new window.JimakuPresets.PresetStore();
      store.importJSON(
        JSON.stringify({
          app: "jimakuChan",
          version: "legacy",
          data: {
            presets: {
              default: {
                name: "Old export",
                settings: { timer: 2345, transLive: true, interimLeft: " << " },
              },
            },
            current: "default",
            defaultsRev: 5,
          },
        }),
      );
      const obsolete = [
        "transLive",
        "transLiveGas",
        "transLiveInterval",
        "interimLeft",
        "interimRight",
        "interimOpacity",
      ];
      const settings = store.data.presets.default.settings;
      return {
        revision: store.data.defaultsRev,
        settings,
        noObsolete: obsolete.every((key) => !(key in settings)),
      };
    });
    check(
      "importing an older saved-profile export also removes obsolete values",
      importedStore.revision === 9 &&
        importedStore.settings.timer === 2345 &&
        importedStore.noObsolete,
      importedStore,
    );
    check("migration has no page errors", errors.length === 0, errors);
  } finally {
    await browser.close();
  }

  console.log(failures ? `\n${failures} FAILED` : "\nALL PASS");
  if (failures) throw new Error(`${failures} browser checks failed.`);
}
