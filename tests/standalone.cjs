const assert = require("node:assert/strict");
const { chromium } = require("playwright");

function installFixture() {
  const view = new URLSearchParams(location.search).get("widget") || "planning";
  const storageKey = "grist-options:" + view;
  let options = JSON.parse(sessionStorage.getItem(storageKey) || "{}");
  let notifyOptions, notifyRecords;
  const tables = [
    { id: 1, tableId: "Items" }, { id: 2, tableId: "Livrables" }, { id: 3, tableId: "Étapes" },
  ];
  const cols = [
    [1, "Nom", "Text"], [1, "Calendrier", "Date", true], [1, "Statut", "Choice"],
    [2, "Titre", "Text"], [2, "Items", "RefList:Items"], [2, "Autre", "Ref:Étapes"], [2, "DateDebut", "Date"],
    [3, "Titre", "Text"], [3, "Livrable", "Ref:Livrables"], [3, "DateFin", "Date"],
  ].map(([parentId, colId, type, isFormula], index) => ({ id: index + 1, parentId, colId, label: colId, type, isFormula }));
  const db = {
    Items: [
      { id: 1, Nom: "Préparer", Calendrier: Date.UTC(2026, 11, 12) / 1000, Statut: "En cours" },
      { id: 2, Nom: "Valider", Calendrier: Date.UTC(2026, 11, 15) / 1000, Statut: "Terminé" },
      { id: 3, Nom: "Archiver", Statut: "Annulé" },
      { id: 4, Nom: "Informer" },
    ],
    Livrables: [{ id: 1, Titre: "Rédiger", Items: ["L", 1, 4], DateDebut: Date.UTC(2026, 11, 10) / 1000 }],
    Étapes: [{ id: 1, Titre: "Relire", Livrable: 1, DateFin: Date.UTC(2026, 11, 11) / 1000 }],
  };
  window.fetches = [];
  window.writes = [];
  window.linkItems = ids => notifyRecords(db.Items.filter(row => ids.includes(row.id)));
  window.grist = {
    ready(config) { window.gristConfig = config; },
    onOptions(callback) { notifyOptions = callback; callback(options); },
    onRecords(callback) { notifyRecords = callback; callback(structuredClone(db.Items)); },
    selectedTable: { async getTableId() { return "Items"; } },
    async setOption(key, value) {
      options = { ...options, [key]: structuredClone(value) };
      sessionStorage.setItem(storageKey, JSON.stringify(options));
      notifyOptions(options);
    },
    docApi: {
      async fetchTable(table) {
        window.fetches.push(table);
        return structuredClone(table === "_grist_Tables" ? tables : table === "_grist_Tables_column" ? cols : db[table]);
      },
      async applyUserActions(batch) {
        for (const [action, table, rowId, fields] of batch) {
          window.writes.push({ action, table, rowId, fields });
          const rows = db[table];
          if (action === "UpdateRecord") Object.assign(rows.find(row => row.id === rowId), fields);
          if (action === "AddRecord") rows.push({ id: Math.max(0, ...rows.map(row => row.id)) + 1, ...fields });
          if (action === "RemoveRecord") db[table] = rows.filter(row => row.id !== rowId);
        }
        notifyRecords(structuredClone(db.Items));
      },
    },
  };
}

(async () => {
  const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
  try {
    for (const width of [1440, 768, 390]) {
      const touch = width < 1000;
      const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: touch, isMobile: width === 390 });
      await context.addInitScript(installFixture);
      await context.route("https://docs.getgrist.com/**", route => route.fulfill({ body: "" }));
      const page = await context.newPage(), errors = [];
      page.setDefaultTimeout(7500);
      page.on("pageerror", error => errors.push(error.message));
      const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:8917/";
      const mapping = page.locator("#mappingPanel");
      const map = (level, field) => mapping.locator(`[data-direct-level="${level}"][data-direct-field="${field}"]`);
      const table = page.locator("#tableView");
      const row = id => table.locator(`tr[data-node-id="${id}"]`);
      const view = mode => page.locator(`button[data-planning-mode="${mode}"]`);
      const option = page.locator("#toggleMappingPanelBtn");
      await page.goto(origin);
      await table.getByText("Dans Mapping, choisissez la table du niveau 1.").waitFor();
      assert.equal(await page.evaluate(() => gristConfig.requiredAccess), "full");
      await option.click();
      await map(1, "tableId").selectOption("Items");
      await row("L1:src:Items:1").waitFor();
      assert.equal(await map(1, "nameCol").inputValue(), "Nom");
      assert.deepEqual(await page.evaluate(() => [...new Set(fetches.filter(name => !name.startsWith("_grist")))]), ["Items"]);
      assert.equal(await table.locator("tbody tr").count(), 2);
      assert.equal(await table.locator("[data-add-child]").count(), 0);
      await page.getByText("Mappez une colonne Date début", { exact: false }).waitFor();
      await map(1, "endCol").selectOption("Calendrier");
      await option.click();
      await view("timeline").click();
      const milestone = page.locator('.gantt-milestone[data-node-id="L1:src:Items:1"]');
      await milestone.waitFor();
      assert.match(await milestone.getAttribute("class"), /milestone/);
      if (touch) {
        await page.locator("#toggleDateEditBtn").tap();
        await milestone.tap();
        const editor = page.locator("#tooltip.touch-editor.visible");
        await editor.waitFor();
        assert.equal(await editor.locator('button[data-field="end"]').isDisabled(), true);
        await editor.locator('button[data-field="name"]').tap();
        await editor.locator("[data-edit-input]").fill("Préparer sur tactile");
        await editor.getByRole("button", { name: "Enregistrer" }).tap();
        await page.waitForFunction(() => writes.some(write => write.fields?.Nom === "Préparer sur tactile"));
        await page.locator("#toggleDateEditBtn").tap();
      }
      await page.locator(".planning-display summary").click();
      assert.equal(await page.locator("#colorFieldSelect").inputValue(), "status");
      await page.locator("#timelineShowClosed").check();
      await view("table").click();
      await row("L1:src:Items:2").waitFor();
      await row("L1:src:Items:3").waitFor();
      if (width === 1440) {
        await page.locator("#toggleDateEditBtn").click();
        const name = row("L1:src:Items:1").locator('[data-field="name"]');
        await name.fill("Préparer le dossier");
        await name.press("Enter");
        await page.waitForFunction(() => writes.some(write => write.fields?.Nom === "Préparer le dossier"));
        await page.locator("#tableAddLevel1Btn").click();
        const added = row("L1:src:Items:5");
        await added.waitFor();
        page.once("dialog", dialog => dialog.accept());
        await added.locator("[data-delete-node]").click();
        await added.waitFor({ state: "detached" });
        await page.locator("#toggleDateEditBtn").click();
      }
      await page.reload();
      await row("L1:src:Items:1").waitFor();
      assert.equal(await view("table").getAttribute("aria-pressed"), "true");
      await option.click();
      assert.equal(await map(1, "endCol").inputValue(), "Calendrier");
      await mapping.locator("summary").click();
      await map(2, "tableId").selectOption("Livrables");
      assert.equal(await map(2, "parentCol").locator('option[value="Autre"]').count(), 0);
      await map(3, "tableId").selectOption("Étapes");
      await map(3, "parentCol").selectOption("Livrable");
      await page.waitForFunction(() => document.getElementById("debugStatus").textContent.startsWith("Mapping interne OK"));
      assert.deepEqual(await page.evaluate(() => [...new Set(fetches.filter(name => !name.startsWith("_grist")))]), ["Items"]);
      await map(2, "parentCol").selectOption("Items");
      await option.click();
      await row("L3:src:Étapes:1").waitFor();
      assert.equal(await table.locator('tr[data-node-id^="L2:src:Livrables:1"]').count(), 2);
      assert.equal(await table.locator('tr[data-node-id^="L3:src:Étapes:1"]').count(), 2);
      await page.evaluate(() => linkItems([4]));
      await row("L1:src:Items:1").waitFor({ state: "detached" });
      await row("L1:src:Items:4").waitFor();
      await page.goto(new URL("?widget=second", origin).href);
      await table.getByText("Dans Mapping, choisissez la table du niveau 1.").waitFor();
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log("PASS standalone: one to three levels, optional dates, edit, touch, filtering, and per-widget mapping persistence");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
