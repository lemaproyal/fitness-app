/** node werkzeuge/update-browser.cjs — Edge, Playwright und die veröffentlichte v22 im lokalen Git. */
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");

const wurzel = path.join(__dirname, "..");
const nummer = Number(fs.readFileSync(path.join(wurzel, "sw.js"), "utf8").match(/const VERSION = "v(\d+)";/)[1]);
const aktuell = "v" + nummer, folge = "v" + (nummer + 1), defekt = "v" + (nummer + 2);
const git = (...args) => execFileSync("git", args, { cwd: wurzel, windowsHide: true });
const alt = "4221cf5:veroeffentlichen";
const v22 = new Map(git("ls-tree", "-r", "--name-only", alt).toString().trim().split(/\r?\n/)
  .map(datei => [datei, git("show", alt + "/" + datei)]));
const typ = { ".html": "text/html", ".js": "text/javascript", ".webmanifest": "application/manifest+json", ".png": "image/png" };

async function pruefen() {
  let version = "v22", fehlt = false, browser, aufrufe = 0;
  const server = http.createServer((req, res) => {
    const pfad = new URL(req.url, "http://localhost").pathname;
    const datei = pfad.slice("/fitness-app/".length) || "index.html";
    if (!pfad.startsWith("/fitness-app/") || !/^(?:index\.html|sw\.js|manifest\.webmanifest|src\/[\w-]+\.js|icons\/[\w-]+\.png)$/.test(datei)) {
      return res.writeHead(404).end();
    }
    if (version === defekt && datei === "src/plan.js") {
      fehlt = true;
      return res.writeHead(404).end();
    }
    let daten = version === "v22" ? v22.get(datei) : fs.readFileSync(path.join(wurzel, datei));
    if (!daten) return res.writeHead(404).end();
    if (datei === "sw.js" && (version === folge || version === defekt)) {
      daten = daten.toString().replace(/const VERSION = "v\d+";/, 'const VERSION = "' + version + '";');
    }
    // So wird der ausgeführte Code geprüft, nicht nur der Name des neuen Caches.
    if (datei === "src/app.js") daten = 'document.documentElement.dataset.testVersion = "' + version + '";\n' + daten;
    res.writeHead(200, { "Content-Type": typ[path.extname(datei)], "Cache-Control": "no-cache" }).end(daten);
  });
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const url = "http://127.0.0.1:" + server.address().port + "/fitness-app/";
    browser = await chromium.launch({ channel: "msedge", headless: true });
    const seite = await browser.newPage();
    seite.setDefaultTimeout(10000);
    const fehler = [];
    seite.on("pageerror", e => fehler.push(e.message));
    seite.on("framenavigated", frame => { if (frame === seite.mainFrame() && frame.url().startsWith(url)) aufrufe++; });

    async function geladen(erwartet) {
      await seite.waitForFunction(async v => document.documentElement.dataset.testVersion === v &&
        navigator.serviceWorker.controller && await caches.has("fitness-" + v), erwartet);
      await seite.locator("#training").waitFor();
      // Auch einen verspäteten zweiten Reload erkennen.
      await seite.waitForTimeout(1700);
      assert.ok(aufrufe <= 2, "Wiederholtes Neuladen bei " + version);
      assert.equal(await seite.locator("html").getAttribute("data-test-version"), erwartet);
      assert.equal(await seite.locator("#hinweis button").isVisible(), false);
      assert.deepEqual(fehler, []);
      if (version === "v22") return;
      assert.equal(await seite.locator(".satzgruppe button").first().getAttribute("aria-pressed"), "true");
      if (!await seite.locator("#ausdauer-wahl").isVisible()) await seite.click("#ausdauer > summary");
      assert.equal(await seite.locator("#ausdauer-liste input").inputValue(), "15");
      assert.equal(await seite.locator("#ausdauer-liste .erledigen").getAttribute("aria-pressed"), "true");
      console.log("OK", version, "→", erwartet, "ohne Bestätigung, Kraft und Ausdauer erhalten");
    }
    async function oeffnen(neu, erwartet = neu) {
      await seite.goto("about:blank");
      version = neu;
      aufrufe = 0;
      await seite.goto(url, { waitUntil: "commit" });
      await geladen(erwartet);
    }

    await oeffnen("v22");
    await seite.locator(".satzgruppe button").first().click();
    await seite.click("#ausdauer > summary");
    await seite.fill("#ausdauer-wahl", "Rudern");
    await seite.click("#ausdauer-hinzufuegen");
    await seite.fill("#ausdauer-liste input", "15");
    await seite.click("#ausdauer-liste .erledigen");
    await seite.waitForFunction(async () => (await (await import("./src/speicher.js")).zustand.lesen())?.ausdauer.A[0]?.erledigt);
    await oeffnen(aktuell);
    await seite.click("[data-tag=C]");
    await seite.click("#farmers-walk");
    await seite.fill("#ausdauer-liste input", "7");
    await seite.click("#ausdauer-liste .erledigen");
    const werte = seite.locator("#ausdauer-liste .trainingswerte");
    await werte.click();
    await seite.fill("#werteGewicht", "12,5");
    await seite.fill("#werteKurzinfo", "je Hand");
    await seite.click("#werteSpeichern");
    await seite.click("[data-tag=A]");
    // Beim Wiederverbinden ist ein noch nicht gespeichertes Namensfeld aktiv.
    await seite.click("#plyo-bereich summary");
    const feld = seite.locator("#plyo input").first();
    await feld.fill("Test Hop");
    version = folge;
    aufrufe = 0;
    await seite.evaluate(() => window.dispatchEvent(new Event("online")));
    await seite.waitForFunction(async ([neu, alt]) =>
      await caches.has("fitness-" + neu) && !(await caches.has("fitness-" + alt)), [folge, aktuell]);
    await seite.waitForTimeout(500);
    assert.equal(aufrufe, 0, "Neuladen bei aktiver Eingabe");
    assert.equal(await feld.inputValue(), "Test Hop");
    await seite.click("h1");
    await geladen(folge);
    assert.equal(await feld.inputValue(), "Test Hop");
    console.log("OK Eingabe bis zum Verlassen des Felds geschützt und nach dem Update gespeichert");
    await oeffnen(defekt, folge);
    assert.ok(fehlt, "Unvollständige Fassung wurde nicht angefragt");
    // Auch ein separater Update-Abruf des Service Workers darf keine neue Fassung erhalten.
    await new Promise(fertig => server.close(fertig));
    await seite.context().setOffline(true);
    await oeffnen("offline", folge);
    await seite.click("[data-tag=C]");
    assert.equal(await seite.locator("#ausdauer-liste strong").innerText(), "Farmer’s Walk mit zwei Kettlebells");
    assert.equal(await seite.locator("#ausdauer-liste input").inputValue(), "7");
    assert.equal(await seite.locator("#ausdauer-liste .erledigen").getAttribute("aria-pressed"), "true");
    console.log("OK Ausdauer C nach Update und Offline-Start erhalten");
    await werte.click();
    assert.equal(await seite.inputValue("#werteGewicht"), "12,5");
    assert.equal(await seite.inputValue("#werteKurzinfo"), "je Hand");
    await seite.fill("#werteGewicht", "14,75");
    await seite.click("#werteSpeichern");
    await seite.locator("#werteFenster").waitFor({ state: "hidden" });
    await seite.reload();
    if (!await seite.locator("#ausdauer-wahl").isVisible()) await seite.click("#ausdauer > summary");
    await werte.click();
    assert.equal(await seite.inputValue("#werteGewicht"), "14,75");
    assert.equal(await seite.inputValue("#werteKurzinfo"), "je Hand");
    console.log("OK Gewicht und Kurzinfo über das Update erhalten und offline geändert");
  } finally {
    await browser?.close();
    if (server.listening) server.close();
  }
}

pruefen().catch(fehler => { console.error(fehler); process.exitCode = 1; });
