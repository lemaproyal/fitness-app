/**
 * UI-Prüfung mit Playwright und zwei isolierten Profilen. Nur die native
 * Android-Brücke ist nachgebildet. Der PC-Dienst läuft mit eigenem Testordner.
 * Aufruf im Projekt mit installiertem Playwright und Edge:
 * node werkzeuge/heimnetz-browser.cjs [Ausgabeordner]
 * Mit FIT90_TEST_HANDY_V24=1 läuft nur die Handy-Seite mit dem veröffentlichten Stand v24.
 */
const { chromium } = require("playwright");
const { strict: assert } = require("node:assert");
const { spawn, execFileSync } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const https = require("node:https");
const { heimnetzStarten } = require("./heimnetz.js");

function handyOrdner(wurzel) {
  const projekt = path.join(__dirname, "..");
  if (process.env.FIT90_TEST_HANDY_V24 !== "1") return projekt;
  const test = path.join(wurzel, "handy-v24");
  const stand = "7037549:veroeffentlichen";
  const git = (...args) => execFileSync("git", args, { cwd: projekt, windowsHide: true });
  for (const datei of git("ls-tree", "-r", "--name-only", stand).toString().trim().split(/\r?\n/)) {
    const ziel = path.join(test, datei);
    fs.mkdirSync(path.dirname(ziel), { recursive: true });
    fs.writeFileSync(ziel, git("show", stand + "/" + datei));
  }
  fs.copyFileSync(path.join(projekt, "server.js"), path.join(test, "server.js"));
  return test;
}

async function pruefen() {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), "fit90-browser-"));
  const web = handyOrdner(wurzel);
  // Auch bei laufendem Heimnetz-Dienst ausschließlich die Testkopie ansprechen.
  const privat = f => path.join(wurzel, ".clip-ordner", f);
  fs.mkdirSync(privat(""));
  fs.writeFileSync(privat("automatik.json"), JSON.stringify({ automatisch: true }));
  const dienst = await heimnetzStarten({ wurzel, lokalTesten: true, hintergrund: true, port: 0, browserPort: 0 });
  const kopplung = { ...dienst.verbindung, port: 5174 };
  const test = spawn(process.execPath, ["server.js"], { windowsHide: true,
    env: { ...process.env, PORT: "17685" }, cwd: web });
  let browser, offline = false, antwortVerlieren = false;
  const datei = f => JSON.parse(fs.readFileSync(privat(f), "utf8"));
  const aktuell = () => datei("training.json").stand;
  const ca = fs.readFileSync(privat("pc-cert.pem"));
  const beispiel = "KB Seitstütz";
  const clip = path.join(wurzel, "Clips Exercises", beispiel + ".mp4");
  fs.writeFileSync(clip, Buffer.alloc(610000, 42));
  fs.utimesSync(clip, 5, 5);
  const ziel = process.argv[2];
  const fehler = [];
  async function bild(seite, dateiname) {
    if (ziel) await seite.screenshot({ path: path.join(ziel, dateiname + ".png"), fullPage: true });
    assert.ok(await seite.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  async function warten(pruefung, hinweis) {
    for (let i = 0; i < 120; i++) {
      if (await pruefung()) return;
      await new Promise(fertig => setTimeout(fertig, 100));
    }
    throw new Error(hinweis);
  }
  async function anfrage({ id, aktion, verbindung, anfrage, clip, start }) {
    if (offline) return { id, ok: false, fehler: "Kein Netz" };
    const pfad = aktion === "abgleich" ? "/abgleich" : aktion === "liste" ? "/liste" : "/clip/" + clip + "/" + start;
    const req = https.request({
      host: "127.0.0.1", port: dienst.server.address().port, path: pfad, ca, servername: "Fit-mit-90-Clip-Ordner",
      method: aktion === "abgleich" ? "POST" : "GET",
      headers: { authorization: "Bearer " + verbindung.token, "content-type": "application/json" },
    });
    const rueckgabe = once(req, "response");
    req.end(JSON.stringify(anfrage));
    const [antwort] = await rueckgabe;
    assert.equal(antwort.statusCode, 200);
    const teile = [];
    for await (const teil of antwort) teile.push(teil);
    const daten = Buffer.concat(teile);
    if (antwortVerlieren && anfrage?.stand) {
      offline = true;
      antwortVerlieren = false;
      return { id, ok: false, fehler: "Bestätigung verloren" };
    }
    const rueck = { id, ok: true, adresse: "127.0.0.1" };
    if (aktion === "abgleich") rueck.ergebnis = JSON.parse(daten);
    if (aktion === "liste") rueck.dateien = JSON.parse(daten);
    if (aktion === "abschnitt") rueck.daten = daten.toString("base64");
    return rueck;
  }
  async function feld(seite, i, name) {
    const eingabe = seite.locator("#pool input").nth(i);
    await eingabe.fill(name);
    await eingabe.press("Tab");
  }
  const pool = (seite, i = 0) => seite.locator("#pool input").nth(i).inputValue();
  const cOeffnen = async seite => {
    await seite.locator("[data-tag=C]").click();
    await seite.locator("#kettlebell summary").click();
  };
  let pc, handy;
  try {
    await once(test.stdout, "data");
    browser = await chromium.launch({ channel: "msedge", headless: true });
    const kontext = await browser.newContext({ viewport: { width: 1000, height: 850 } });
    await kontext.route("**/src/heimnetz.js", async route => {
      const response = await route.fetch();
      const body = (await response.text()).replace("http://127.0.0.1:5175", new URL(dienst.adresse).origin);
      await route.fulfill({ response, body });
    });
    pc = await kontext.newPage();
    handy = await browser.newPage({ viewport: { width: 375, height: 812 } });
    for (const seite of [pc, handy]) {
      seite.setDefaultTimeout(7500);
      seite.on("pageerror", e => fehler.push(e.message));
    }
    await pc.goto(dienst.adresse);
    await pc.getByText("Warte auf dein Handy").waitFor();
    assert.ok(await pc.locator("#training").isHidden());
    await bild(pc, "pc-wartet");
    await handy.exposeFunction("testAnfrage", anfrage);
    function handyBruecke(verbindung) {
      window.FitnessAndroid = {};
      function bruecke() {
        return { async postMessage(daten) {
          this.onmessage({ data: JSON.stringify(await window.testAnfrage(JSON.parse(daten))) });
        } };
      }
      window.FitnessHeimnetz = bruecke();
      window.FitnessClipOrdner = bruecke();
      localStorage.setItem("fitmit90-clip-ordner", JSON.stringify(verbindung));
    }
    await handy.addInitScript(handyBruecke, kopplung);
    await handy.goto("http://127.0.0.1:17685/");
    await handy.getByText("Noch kein Handystand").waitFor();
    await handy.locator(".satzgruppe button").first().click();
    await cOeffnen(handy);
    await feld(handy, 0, beispiel);
    await feld(handy, 3, "KB Test");
    await handy.selectOption("#c-wahl", "3");
    await handy.click("#c-hinzufuegen");
    await handy.selectOption("#c-wahl", "0");
    await handy.click("#c-hinzufuegen");
    // Ein sofortiges Neuladen kann eine noch laufende IndexedDB-Transaktion abbrechen.
    await warten(() => handy.evaluate(async () =>
      (await (await import("./src/speicher.js")).zustand.lesen())?.reihenfolge.length === 2),
      "Zweite Kettlebell-Auswahl nicht gespeichert");
    await handy.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    if (process.env.FIT90_TEST_HANDY_V24 === "1") {
      assert.ok(await handy.evaluate(() => caches.has("fitness-v24")));
      console.log("OK Handy verwendet v24 aus Commit 7037549");
    }
    await handy.reload();
    await handy.getByText("Handystand übertragen", { exact: true }).waitFor();
    assert.equal(await pool(handy), beispiel);
    assert.ok(!fs.existsSync(privat("training.json")));
    await bild(handy, "handy-start");
    await handy.click("#heimStart");
    await pc.locator("#training").waitFor();
    assert.equal(aktuell().pool[0], beispiel);
    assert.deepEqual(aktuell().reihenfolge, [3, 0]);
    assert.ok(aktuell().einheiten.A[0].erledigt[0]);
    assert.equal(await pc.locator(".satzgruppe button").first().getAttribute("aria-pressed"), "true");
    await cOeffnen(pc);
    assert.equal(await pool(pc), beispiel);
    assert.deepEqual(await pc.locator("#c-liste li span").allTextContents(), ["KB Test", beispiel]);
    await pc.locator("#pool button.da").first().waitFor();
    await pc.getByText("Heimnetz · gespeichert").waitFor();
    assert.equal(await pc.evaluate(async () => (await (await import("./src/speicher.js")).clips.holen("KB Seitstütz")).blob.size), 610000);
    await bild(pc, "pc-training-c");
    console.log("OK Erststand vom Handy, Häkchen, Reihenfolge, PC-Clip in zwei Abschnitten");
    const zweite = await pc.context().newPage();
    await zweite.goto(dienst.adresse);
    await zweite.getByText(/schon in einem anderen Fenster/).waitFor();
    await zweite.close();
    await feld(pc, 4, "KB Ergänzung");
    await pc.click("[data-tag=B]");
    await pc.locator("#uebungen select").first().selectOption({ index: 1 });
    await pc.locator("#uebungen input").first().fill("4");
    await pc.click("#plyo-bereich summary");
    await pc.locator("#plyo input").first().fill("Test Hop");
    await pc.locator("#plyo input").first().press("Tab");
    await warten(() => aktuell().plyo[0] === "Test Hop", "PC-Eingaben nicht gesendet");
    await warten(async () => (await pool(handy, 4)) === "KB Ergänzung", "automatischer Abruf fehlte");
    await handy.click("[data-tag=B]");
    assert.equal(await handy.locator("#uebungen input").first().inputValue(), "4");
    assert.equal(await handy.locator("#uebungen select").first().inputValue(), await pc.locator("#uebungen select").first().inputValue());
    assert.equal(await handy.locator("#plyo input").first().inputValue(), "Test Hop");
    console.log("OK Zweites Fenster gesperrt, PC an Handy automatisch, Auswahl, Sätze und Plyo");
    await handy.click("[data-tag=C]");
    await handy.click("#kettlebell summary");
    offline = true;
    await handy.context().setOffline(true);
    await feld(handy, 0, "Offline geändert");
    await handy.click("#heimStart");
    await handy.getByText("Kein Abgleich").waitFor();
    await handy.reload();
    await handy.locator("#training").waitFor();
    assert.equal(await pool(handy), "Offline geändert");
    await pc.click("[data-tag=C]");
    await feld(pc, 1, "Parallel am PC");
    await warten(() => aktuell().pool[1] === "Parallel am PC", "PC während Offline-Zeit");
    offline = false;
    await handy.context().setOffline(false);
    await handy.click("#heimStart");
    await warten(() => aktuell().pool[0] === "Offline geändert", "Offline-Änderung nicht übernommen");
    await warten(async () => await pool(pc) === "Offline geändert", "PC zeigt alten Stand");
    assert.equal(await pool(handy, 1), "Parallel am PC");
    console.log("OK Offline-Neustart, getrennte Eingaben automatisch zusammengeführt");
    offline = true;
    await handy.click("#kettlebell summary");
    await feld(handy, 3, "Variante Handy");
    await feld(pc, 3, "Variante PC");
    await warten(() => aktuell().pool[3] === "Variante PC", "PC für Konflikttest");
    offline = false;
    await handy.click("#heimStart");
    await handy.getByText("Unterschiedliche Eingaben").waitFor();
    await bild(handy, "handy-konflikt");
    assert.equal(aktuell().pool[3], "Variante PC");
    assert.equal(await pool(handy, 3), "Variante Handy");
    await handy.getByText("Handy behalten", { exact: true }).click();
    await warten(() => aktuell().pool[3] === "Variante Handy", "Konfliktentscheidung nicht übernommen");
    assert.equal(datei("training-erster-stand.json").stand.pool[3], "KB Test");
    await pc.reload();
    await warten(async () => await pool(pc, 3) === "Variante Handy", "Neustart am PC");
    assert.deepEqual(fehler, []);
    console.log("OK Konflikt in derselben Übung, Entscheidung für Handy, Erstkopie unverändert, PC-Neustart");
    // Der PC hat gespeichert, die Bestätigung geht verloren. Die spätere
    // Rücknahme am Handy muss einen Neustart überstehen.
    await handy.click("[data-tag=A]");
    antwortVerlieren = true;
    const haken = handy.locator(".satzgruppe button").nth(1);
    await haken.click();
    await handy.getByText("Kein Abgleich").waitFor();
    assert.ok(aktuell().einheiten.A[0].erledigt[1]);
    await haken.click();
    await handy.click("#heimStart");
    await handy.getByText("Kein Abgleich").waitFor();
    await handy.reload();
    await handy.getByText("Kein Abgleich").waitFor();
    assert.equal(await haken.getAttribute("aria-pressed"), "false");
    offline = false;
    await handy.click("#heimStart");
    await warten(() => !aktuell().einheiten.A[0].erledigt[1], "Rücknahme nach verlorener Bestätigung fehlt");
    assert.equal(await haken.getAttribute("aria-pressed"), "false");
    console.log("OK Antwortverlust nach Schreiben, Offline-Rücknahme und Neustart");
    // Umgekehrter Fall. Ein neuer PC-Stand kann wie die ursprüngliche Basis
    // aussehen, weil am PC genau derselbe Haken wieder abgewählt wurde.
    await pc.click("[data-tag=A]");
    const amPC = pc.locator(".satzgruppe button").nth(1);
    await warten(async () => await amPC.getAttribute("aria-pressed") === "false", "PC-Haken noch aktiv");
    antwortVerlieren = true;
    await haken.click();
    await handy.getByText("Kein Abgleich").waitFor();
    await warten(async () => await amPC.getAttribute("aria-pressed") === "true", "PC hat Haken nicht empfangen");
    await amPC.click();
    await warten(() => !aktuell().einheiten.A[0].erledigt[1], "PC-Rücknahme nicht gespeichert");
    offline = false;
    await handy.reload();
    await handy.getByText("Heimnetz · gespeichert").waitFor();
    assert.equal(await haken.getAttribute("aria-pressed"), "false", "PC-Rücknahme vom Handy überschrieben");
    assert.equal(aktuell().einheiten.A[0].erledigt[1], false);
    console.log("OK Antwortverlust, Rücknahme am PC und Handy-Neustart");
    // Der PC setzt inzwischen denselben Haken unabhängig vom fehlgeschlagenen
    // Versuch am Handy. Die Rücknahme darf ihn nicht automatisch löschen.
    offline = true;
    await haken.click();
    await handy.getByText("Kein Abgleich").waitFor();
    await haken.click();
    await handy.click("#heimStart");
    await handy.getByText("Kein Abgleich").waitFor();
    await amPC.click();
    await warten(() => aktuell().einheiten.A[0].erledigt[1], "Unabhängiger Haken am PC fehlt");
    offline = false;
    await handy.reload();
    await handy.getByText("Unterschiedliche Eingaben").waitFor();
    assert.equal(await haken.getAttribute("aria-pressed"), "false");
    assert.equal(aktuell().einheiten.A[0].erledigt[1], true);
    await handy.click("#heimAndere");
    await handy.getByText("Heimnetz · gespeichert").waitFor();
    assert.equal(await haken.getAttribute("aria-pressed"), "true");
    console.log("OK unabhängiger PC-Haken ist keine Schreibbestätigung, Konflikt zugunsten PC geklärt");
    // Den bisherigen Plan ohne Ausdauer direkt weiterverwenden.
    assert.ok(!aktuell().ausdauer);
    await pc.click("#ausdauer > summary");
    const auswahl = pc.locator("#ausdauer-wahl");
    const dauer = seite => seite.locator("#ausdauer-liste input");
    const fertig = seite => seite.locator("#ausdauer-liste .erledigen").first();
    for (const [name, minuten] of [["Rudern", "12"], ["SkiErg", "8"]]) {
      await auswahl.fill(name);
      await pc.click("#ausdauer-hinzufuegen");
      await dauer(pc).last().fill(minuten);
    }
    await fertig(pc).click();
    await auswahl.fill(" rudern ");
    await auswahl.press("Enter");
    assert.equal(await dauer(pc).count(), 2);
    assert.equal(await pc.locator("#ausdauer-stand").innerText(), "20 Min. · 1 von 2 abgehakt");
    await pc.click("[data-tag=B]");
    assert.equal(await dauer(pc).count(), 0);
    assert.equal(await pc.locator("#ausdauer-optionen option").first().getAttribute("value"), "Rudern");
    await auswahl.fill("Rudern");
    await auswahl.press("Enter");
    await dauer(pc).fill("15");
    await fertig(pc).click();
    await bild(pc, "pc-ausdauer-b");
    await warten(() => aktuell().ausdauer?.B[0]?.erledigt, "Zeit und Haken B fehlen");
    await handy.click("#heimStart");
    await handy.click("#ausdauer > summary");
    await fertig(handy).waitFor();
    assert.equal(await dauer(handy).first().inputValue(), "12");
    assert.equal(await fertig(handy).getAttribute("aria-pressed"), "true");
    await bild(handy, "handy-ausdauer-a");
    offline = true;
    await handy.context().setOffline(true);
    await handy.click("#btnZuruecksetzen");
    await handy.getByRole("button", { name: "SkiErg aus A entfernen" }).click();
    await handy.locator("#ausdauer details summary").click();
    await handy.locator("#ausdauer-pool input").first().fill("Rudergerät");
    await handy.locator("#ausdauer-pool input").first().press("Tab");
    await handy.getByText("Kein Abgleich").waitFor();
    await handy.reload();
    await handy.click("#ausdauer > summary");
    assert.equal(await dauer(handy).count(), 1);
    assert.equal(await dauer(handy).inputValue(), "12");
    assert.equal(await fertig(handy).getAttribute("aria-pressed"), "false");
    await handy.click("[data-tag=B]");
    assert.equal(await dauer(handy).inputValue(), "15");
    assert.equal(await fertig(handy).getAttribute("aria-pressed"), "true");
    assert.equal(await handy.locator("#ausdauer-liste strong").innerText(), "Rudergerät");
    offline = false;
    await handy.context().setOffline(false);
    await warten(async () => await pc.locator("#ausdauer-liste strong").first().textContent() === "Rudergerät",
      "Offline-Änderung im Ausdauer-Pool fehlt");
    assert.deepEqual(aktuell().ausdauer.A, [{ index: 0, minuten: 12, erledigt: false }]);
    assert.equal(aktuell().ausdauer.pool[1], "SkiErg");
    assert.deepEqual(fehler, []);
    console.log("OK Ausdauer mit gemeinsamem Pool, getrennten Minuten und Haken, Offline-Neustart und Abgleich");
    const walk = "Farmer’s Walk mit zwei Kettlebells";
    const kb = aktuell().reihenfolge;
    await pc.click("[data-tag=C]");
    assert.equal(await dauer(pc).count(), 0);
    await bild(pc, "pc-ausdauer-c-auswahl");
    await pc.click("#farmers-walk");
    assert.ok(await pc.locator("#farmers-walk").isHidden());
    assert.equal(await pc.locator("#ausdauer-liste strong").innerText(), walk);
    await dauer(pc).fill("6");
    await fertig(pc).click();
    await auswahl.fill("Rudergerät");
    await auswahl.press("Enter");
    await dauer(pc).last().fill("10");
    // Bei laufender Eingabe wartet die App mit der Übernahme vom Handy.
    await pc.click("h1");
    await bild(pc, "pc-ausdauer-c");
    await warten(() => aktuell().ausdauer.C?.[1]?.minuten === 10, "Ausdauer C fehlt am PC");
    await handy.click("#heimStart");
    await handy.click("[data-tag=C]");
    await handy.getByText(walk, { exact: true }).filter({ visible: true }).first().waitFor();
    assert.equal(await handy.locator("#ausdauer-stand").innerText(), "16 Min. · 1 von 2 abgehakt");
    await bild(handy, "handy-ausdauer-c");
    await handy.click("#c-zuruecksetzen");
    assert.equal(await dauer(handy).first().inputValue(), "6");
    await handy.getByRole("button", { name: "Rudergerät aus C entfernen" }).click();
    await warten(() => aktuell().ausdauer.C?.length === 1 && !aktuell().ausdauer.C[0].erledigt,
      "Rücksetzen und Entfernen in C fehlen am PC");
    await warten(async () => await dauer(pc).count() === 1 &&
      await fertig(pc).getAttribute("aria-pressed") === "false", "Abgleich C fehlt im Browser");
    assert.deepEqual(aktuell().reihenfolge, kb);
    assert.deepEqual(aktuell().ausdauer.A, [{ index: 0, minuten: 12, erledigt: false }]);
    assert.deepEqual(aktuell().ausdauer.B, [{ index: 0, minuten: 15, erledigt: true }]);
    await handy.reload();
    await handy.click("#ausdauer > summary");
    assert.equal(await dauer(handy).inputValue(), "6");
    assert.equal(await handy.locator("#ausdauer-liste strong").innerText(), walk);
    assert.deepEqual(fehler, []);
    console.log("OK Farmer’s Walk in C, Minuten und Häkchen in beide Richtungen, Neustart, A/B und Kettlebells erhalten");
    const neu = await browser.newPage();
    neu.setDefaultTimeout(7500);
    await neu.exposeFunction("testAnfrage", anfrage);
    await neu.addInitScript(handyBruecke, kopplung);
    await neu.goto("http://127.0.0.1:17685/");
    await cOeffnen(neu);
    await feld(neu, 0, "Andere Übung");
    await neu.getByText("Handystand übertragen", {exact:true}).click();
    await neu.getByText("Unterschiedliche Eingaben").waitFor();
    await neu.evaluate(() => window.dispatchEvent(new Event("focus")));
    assert.equal(await neu.locator("#heimTitel").innerText(), "Unterschiedliche Eingaben");
    await neu.evaluate(() => {
      const key = "fitmit90-clip-ordner";
      const fremd = JSON.parse(localStorage.getItem(key));
      fremd.fingerabdruck = "f".repeat(64);
      localStorage.setItem(key, JSON.stringify(fremd));
    });
    await neu.click("#heimAndere");
    await neu.getByText("Abgleich pausiert").waitFor();
    assert.equal(await pool(neu), "Andere Übung");
    assert.equal(aktuell().pool[0], "Offline geändert");
    assert.ok(await neu.locator("#heimAndere").isHidden());
    console.log("OK Erstkonflikt bleibt bei Fokuswechsel, alte Antwort bei anderer Kopplung gesperrt");

    // Nachträglich abgelegte Clips kommen bei Rückkehr in die App ohne Knopfdruck.
    await handy.bringToFront();
    await handy.waitForFunction(() => !document.hidden && !document.getElementById("pcClipsPruefen").disabled);
    const plan = () => handy.evaluate(async () => (await import("./src/speicher.js")).zustand.lesen());
    const vorher = await plan();
    const inhalt = name => handy.evaluate(async n =>
      (await (await import("./src/speicher.js")).clips.holen(n))?.blob.text(), name);
    await handy.evaluate(async () => (await import("./src/speicher.js")).clips.speichern(
      "Plyo Manuell", new File(["Handy"], "eigener-clip.mp4", { type: "video/mp4" })));
    function ablegen(name, text) {
      const pfad = path.join(wurzel, "Clips Exercises", name + ".mp4");
      fs.writeFileSync(pfad, text);
      fs.utimesSync(pfad, 5, 5); // Wartezeit für noch laufende Kopiervorgänge im Test überspringen.
    }
    ablegen("Plyo Manuell", "PC");
    assert.equal(await inhalt("KB Automatik"), undefined);
    for (const text of ["Erste Fassung", "Neu geschnitten"]) {
      ablegen("KB Automatik", text);
      await handy.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await warten(async () => await inhalt("KB Automatik") === text, "Automatischer Clip-Abruf fehlt: " + text);
      await handy.waitForFunction(() => !document.getElementById("pcClipsPruefen").disabled);
      assert.equal(await inhalt("Plyo Manuell"), "Handy");
      assert.deepEqual(await plan(), vorher);
    }
    assert.deepEqual(fehler, []);
    console.log("OK Automatischer Clip-Import und Austausch, manuelle Zuordnung und Trainingsplan erhalten");

    // Clip direkt im PC-Browser wählen. Der Dateiname unterscheidet sich vom Übungsnamen.
    const platz = vorher.pool.indexOf("");
    assert.ok(platz >= 0);
    const name = "KB Schwünge";
    const knopf = seite => seite.locator("#pool button[data-clip]").nth(platz);
    for (const seite of [pc, handy]) {
      if (!await knopf(seite).isVisible()) await seite.click("#kettlebell summary");
      assert.equal(await knopf(seite).innerText(), "+ Clip");
    }
    async function zurueckZumHandy() {
      await handy.bringToFront();
      await handy.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await handy.waitForFunction(() => !document.hidden && !document.getElementById("pcClipsPruefen").disabled);
    }
    let bisher, uploads = 0;
    pc.on("request", req => { if (new URL(req.url()).pathname === "/uebungsclip") uploads++; });
    for (const quelle of ["Original", "Neuschnitt"]) {
      const buffer = Buffer.from("\x00\x00\x00\x18ftypisom\x00\x00\x00\x00isommp42" + quelle);
      await pc.bringToFront();
      await knopf(pc).click();
      await pc.getByRole("button", { name: bisher ? "Anderen Clip wählen" : "Clip wählen", exact: true }).waitFor();
      await pc.setInputFiles("#clipDatei", { name: quelle + ".mp4", mimeType: "video/mp4", buffer });
      await pc.fill("#clipName", name);
      await zurueckZumHandy();
      assert.equal(uploads, bisher ? 1 : 0, "Vorschau hat bereits einen Upload ausgelöst");
      assert.equal(await inhalt(name), bisher, "Vorschau hat den Handy-Clip verändert");
      assert.equal(await inhalt(quelle), undefined, "Vorschau wurde unter dem Dateinamen übertragen");
      await pc.bringToFront();
      await pc.click("#clipUebernehmen");
      await pc.locator("#clipUebernehmen").waitFor({ state: "hidden" });
      await pc.locator("#clipInfo").filter({ hasText: /automatischen Handy-Abgleich/ }).waitFor();
      await pc.click("#clipZu");
      assert.equal(uploads, bisher ? 2 : 1);
      assert.equal(await knopf(pc).innerText(), "▶ Clip");
      await warten(() => aktuell().pool[platz] === name, "PC hat den neuen Übungsnamen nicht gespeichert");
      await zurueckZumHandy();
      await warten(async () => await pool(handy, platz) === name && await inhalt(name) === buffer.toString(),
        "Automatische Übernahme vom PC fehlt: " + quelle);
      assert.equal(await knopf(handy).innerText(), "▶ Clip");
      await knopf(handy).click();
      await handy.locator("#clipAnzeige video").waitFor();
      assert.equal(await handy.locator("#clipTitel").innerText(), name);
      await handy.click("#clipZu");
      bisher = buffer.toString();
    }
    await pc.bringToFront();
    await knopf(pc).click();
    await pc.click("#clipEntfernen");
    await pc.locator("#clipEntfernen").waitFor({ state: "hidden" });
    await pc.click("#clipZu");
    assert.equal(await knopf(pc).innerText(), "+ Clip");
    const angebot = await pc.evaluate(async () =>
      (await fetch("/liste", { headers: { "X-Fit-90": "1" } })).json());
    assert.ok(!angebot.some(c => c.dateiname === name + ".mp4"));
    await zurueckZumHandy();
    assert.equal(await inhalt(name), bisher);
    assert.deepEqual(fehler, []);
    console.log("OK PC-Vorschau bleibt lokal, Übernehmen und Austausch erreichen den Handy-Clip am Übungsnamen");

    if (process.env.FIT90_TEST_HANDY_V24 !== "1") {
      async function eintragen(seite, knopf, gewicht, kurzinfo) {
        await knopf.click();
        await seite.locator("#werteGewicht").fill(gewicht);
        await seite.locator("#werteKurzinfo").fill(kurzinfo);
        await seite.click("#werteSpeichern");
        await seite.locator("#werteFenster").waitFor({ state: "hidden" });
      }
      const kbWert = handy.locator("#c-liste button.trainingswerte").first();
      const walkWert = handy.locator("#ausdauer-liste button.trainingswerte").first();
      const kraftWert = seite => seite.locator("#uebungen button.trainingswerte").nth(1);
      const auswahl = handy.getByRole("combobox", { name: "Übung für Rücken", exact: true });

      assert.equal(aktuell().trainingswerte, undefined, "Altplan wurde ohne Eingabe umgeschrieben");
      await eintragen(handy, kbWert, "16", "Pro Hand");
      await eintragen(handy, walkWert, "12", "");
      await handy.click("[data-tag=A]");
      const uebung = await auswahl.inputValue();
      const schluessel = "kraft:" + uebung;
      await eintragen(handy, kraftWert(handy), "27,5", "Sitz auf Stufe 3");
      await warten(() => aktuell().trainingswerte?.[schluessel]?.gewicht === 27.5, "Gewicht vom Handy fehlt am PC");
      assert.deepEqual(aktuell().trainingswerte["kb:" + kb[0]], { gewicht: 16, kurzinfo: "Pro Hand" });
      const walkIndex = aktuell().ausdauer.C[0].index;
      assert.deepEqual(aktuell().trainingswerte["ausdauer:" + walkIndex], { gewicht: 12, kurzinfo: "" });
      await kraftWert(handy).click();
      await bild(handy, "handy-gewicht-kurzinfo");
      await handy.locator("#werteGewicht").fill("-1");
      await handy.click("#werteSpeichern");
      assert.ok(await handy.locator("#werteFenster").isVisible(), "Negatives Gewicht übernommen");
      await handy.click("#werteAbbrechen");

      await auswahl.selectOption("Klimmzugmaschine");
      await kraftWert(handy).click();
      assert.equal(await handy.locator("#werteGewicht").inputValue(), "");
      assert.equal(await handy.locator("#werteKurzinfo").inputValue(), "");
      await handy.click("#werteAbbrechen");
      await auswahl.selectOption(uebung);
      await handy.click("[data-tag=B]");
      await handy.click("[data-tag=A]");
      await handy.click("#btnZuruecksetzen");
      await handy.reload();
      assert.match(await kraftWert(handy).innerText(), /27,5/);
      assert.match(await kraftWert(handy).innerText(), /Sitz auf Stufe 3/);

      await pc.click("[data-tag=A]");
      await warten(async () => (await kraftWert(pc).innerText()).includes("Sitz auf Stufe 3"), "Kurzinfo im PC-Browser fehlt");
      offline = true;
      await handy.context().setOffline(true);
      await eintragen(handy, kraftWert(handy), "30,25", "Sitz auf Stufe 3");
      await handy.getByText("Kein Abgleich").waitFor();
      await handy.reload();
      assert.match(await kraftWert(handy).innerText(), /30,25/);
      await eintragen(pc, kraftWert(pc), "27,5", "Sitz auf Stufe 4");
      await warten(() => aktuell().trainingswerte[schluessel].kurzinfo === "Sitz auf Stufe 4", "Neue Kurzinfo am PC fehlt");
      offline = false;
      await handy.context().setOffline(false);
      await handy.click("#heimStart");
      await warten(async () => (await kraftWert(handy).innerText()).includes("Sitz auf Stufe 4"), "Getrennt geänderte Felder fehlen am Handy");
      await warten(async () => (await kraftWert(pc).innerText()).includes("30,25"), "Offline-Gewicht fehlt am PC");
      assert.deepEqual(aktuell().trainingswerte[schluessel], { gewicht: 30.25, kurzinfo: "Sitz auf Stufe 4" });

      await eintragen(pc, kraftWert(pc), "", "");
      await warten(() => !aktuell().trainingswerte[schluessel], "Gelöschte Werte blieben auf dem PC");
      await handy.click("#heimStart");
      await warten(async () => !(await kraftWert(handy).innerText()).includes("30,25"), "Gelöschte Werte blieben am Handy");
      assert.deepEqual(fehler, []);
      console.log("OK Gewicht mit Komma und Kurzinfo, Übungswechsel, Kettlebell und Farmer’s Walk, Offline-Neustart und feldweiser Abgleich");
    }
  } catch (e) {
    console.error(fehler);
    for (const seite of [pc, handy]) if (seite) console.error(await seite.locator("main").innerText().catch(() => ""));
    throw e;
  } finally {
    await browser?.close();
    if (test.exitCode === null && test.signalCode === null) {
      const ende = once(test, "exit");
      test.kill();
      await ende; // Der Server darf den temporären Handy-Ordner nicht mehr offen halten.
    }
    await dienst.beenden();
    fs.rmSync(wurzel, { recursive: true, force: true });
  }
}

pruefen().catch(e => { console.error(e); process.exitCode = 1; });
