/** Lokaler Ende-zu-Ende-Test der beiden HTTP-Schnittstellen mit Testdaten. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const https = require("node:https");
const http = require("node:http");
const { once } = require("node:events");
const { randomUUID } = require("node:crypto");
const { heimnetzStarten } = require("./heimnetz.js");
const { clipOrdnerStarten } = require("./clip-ordner.js");
const { heimnetzStatus, knopfDruecken } = require("./clips-uebertragen.js");
const { istPlan, trainingsplan, zustandLesen } = require("../src/plan.js");
const { vereinen } = require("../src/heimnetz.js");

const leer = { basis: null, stand: null };
function beispiel(name) {
  const stand = trainingsplan(zustandLesen(null));
  stand.pool[2] = name;
  stand.reihenfolge.push(2);
  stand.einheiten.A[0].erledigt[0] = true;
  return stand;
}

function testOrdner(t) {
  const wurzel = fs.mkdtempSync(path.join(os.tmpdir(), "fit90-heimnetz-"));
  t.after(() => fs.rmSync(wurzel, { force: true, recursive: true }));
  return wurzel;
}

async function pruefstand(t, wurzel, hintergrund = false) {
  const optionen = { wurzel, lokalTesten: true, port: 0, browserPort: 0, hintergrund,
    zeiten: { ruheMs: 120, hoechstensMs: 1200 } };
  const dienst = await heimnetzStarten(optionen);
  t.after(() => dienst.beenden());
  const privat = datei => path.join(wurzel, ".clip-ordner", datei);
  const lesen = datei => JSON.parse(fs.readFileSync(privat(datei), "utf8"));
  const ca = fs.readFileSync(privat("pc-cert.pem"));
  const origin = new URL(dienst.adresse).origin;
  async function aufruf(handy, daten, code = 200, kopf = {}, pfad = "/abgleich") {
    const port = (handy ? dienst.server : dienst.browser).address().port;
    const headers = handy ? { authorization: "Bearer " + dienst.verbindung.token } : { origin, "x-fit-90": "1" };
    const anfrage = (handy ? https : http).request({
      host: "127.0.0.1", port, path: pfad, method: daten === undefined ? "GET" : "POST",
      servername: "Fit-mit-90-Clip-Ordner", ca,
      headers: { ...headers, "content-type": "application/json", ...kopf },
    });
    const empfang = once(anfrage, "response");
    anfrage.end(typeof daten === "string" ? daten : JSON.stringify(daten));
    const [antwort] = await empfang;
    assert.equal(antwort.statusCode, code, pfad);
    assert.equal(antwort.headers["cache-control"], "no-store");
    let text = "";
    for await (const teil of antwort.setEncoding("utf8")) text += teil;
    return antwort.headers["content-type"]?.startsWith("application/json") ? JSON.parse(text) : text;
  }
  return { ...dienst, privat, lesen, handy: aufruf.bind(null, true), pc: aufruf.bind(null, false) };
}

test("Erststand nur vom Handy, Abgleich in beide Richtungen und dauerhafte Erstkopie", async t => {
  const wurzel = testOrdner(t);
  const { handy, pc, lesen, beenden } = await pruefstand(t, wurzel);
  assert.deepEqual(await pc({ basis: null, stand: beispiel("PC") }), leer);
  assert.deepEqual(await handy(leer), leer);
  const start = await handy({ basis: null, stand: beispiel("Übung auf dem Handy") });
  assert.ok(start.basis);
  assert.deepEqual(start.stand, beispiel("Übung auf dem Handy"));
  assert.deepEqual(await pc(leer), start);
  assert.deepEqual(await handy({ basis: null, stand: beispiel("erneut") }), start);
  assert.deepEqual(await pc(start), start);
  const zweite = await pc({ basis: start.basis, stand: beispiel("am PC bearbeitet") });
  assert.notEqual(zweite.basis, start.basis);
  assert.deepEqual(await handy(leer), zweite);
  assert.deepEqual(await handy({ basis: start.basis, stand: beispiel("veraltet") }), zweite);
  const dritte = await handy({ basis: zweite.basis, stand: beispiel("nach dem Training") });
  assert.deepEqual(await pc(leer), dritte);
  assert.deepEqual(lesen("training-erster-stand.json"), start);
  assert.deepEqual(lesen("training-vorher.json"), zweite);
  await beenden();
  const neu = await pruefstand(t, wurzel);
  assert.deepEqual(await neu.pc(leer), dritte);
});

function mitAusdauer(alt) {
  const stand = zustandLesen(alt);
  stand.ausdauer.pool[2] = "Rudern";
  stand.ausdauer.pool[0] = "Laufband";
  stand.ausdauer.A.push({ index: 2, minuten: 15, erledigt: false }, { index: 0, minuten: null, erledigt: false });
  stand.ausdauer.B.push({ index: 2, minuten: 10, erledigt: true });
  return trainingsplan(stand);
}

test("Trainingswerte ergänzen Altpläne ohne leere Felder und erlauben nur die Eingabewerte der App", () => {
  const alt = beispiel("Kettlebell");
  assert.deepEqual(trainingsplan(zustandLesen(alt)), alt);
  const key = "kraft:Langhantel-Kniebeuge";
  const wert = (gewicht, kurzinfo) => ({ ...alt, trainingswerte: { [key]: { gewicht, kurzinfo } } });
  for (const [gewicht, text] of [[0, ""], [null, "Nur die Stange"], [9999.99, "a".repeat(120)]]) {
    assert.ok(istPlan(wert(gewicht, text)));
  }
  for (const [gewicht, text] of [[null, ""], [-1, ""], [10000, ""], [1.234, ""], ["27,5", ""], [4, "a".repeat(121)]]) {
    assert.ok(!istPlan(wert(gewicht, text)));
  }
  assert.ok(!istPlan({ ...alt, trainingswerte: { "kb:10": { gewicht: 3, kurzinfo: "" } } }));
});

test("Bei widersprüchlichem Gewicht bleibt die getrennt geänderte Kurzinfo in beiden Varianten erhalten", () => {
  const alt = beispiel("Kettlebell"), schluessel = "kb:2";
  const aendern = (gewicht, kurzinfo) => ({ ...alt, trainingswerte: { [schluessel]: { gewicht, kurzinfo } } });
  const basis = aendern(12, ""), handy = aendern(14, "Je Hand"), pc = aendern(16, "");
  for (const [wahl, gewicht] of [["hier", 14], ["pc", 16]]) {
    const { plan, konflikte } = vereinen(basis, handy, pc, wahl);
    assert.equal(konflikte.length, 1);
    assert.match(konflikte[0], /Kettlebell.*Gewicht/);
    assert.deepEqual(plan, aendern(gewicht, "Je Hand"));
  }
});

test("Ausdauer ergänzt alte Pläne ohne Umschreiben und wird in beide Richtungen übertragen", async t => {
  const { handy, pc, lesen } = await pruefstand(t, testOrdner(t));
  const alt = beispiel("Kettlebell");
  assert.ok(!("ausdauer" in alt));
  assert.deepEqual(trainingsplan(zustandLesen(alt)), alt);
  const start = await handy({ ...leer, stand: alt });
  const stand = mitAusdauer(alt);
  const neu = await pc({ basis: start.basis, stand });
  assert.deepEqual((await handy(leer)).stand, stand);
  stand.ausdauer.A[1].minuten = 12;
  stand.ausdauer.A[1].erledigt = true;
  await handy({ basis: neu.basis, stand });
  assert.deepEqual((await pc(leer)).stand, stand);
  assert.deepEqual(lesen("training-erster-stand.json"), start);
});

test("Ausdauer C verwendet den bisherigen Pool und lässt ältere A/B-Stände unverändert", async t => {
  const { handy, pc } = await pruefstand(t, testOrdner(t));
  const alt = mitAusdauer(beispiel("Kettlebell"));
  assert.ok(!("C" in alt.ausdauer));
  const lokal = zustandLesen(alt);
  assert.deepEqual(trainingsplan(lokal), alt);
  assert.deepEqual(lokal.ausdauer.C, []);
  const start = await handy({ ...leer, stand: alt });
  lokal.ausdauer.C.push({ index: 2, minuten: 25, erledigt: false }, { index: 0, minuten: null, erledigt: false });
  const stand = trainingsplan(lokal);
  const neu = await pc({ basis: start.basis, stand });
  assert.deepEqual((await handy(leer)).stand, stand);
  stand.ausdauer.C[0].erledigt = true;
  const ende = await handy({ basis: neu.basis, stand });
  assert.deepEqual((await pc(leer)).stand, stand);
  lokal.ausdauer.C = [];
  assert.deepEqual((await pc({ basis: ende.basis, stand: trainingsplan(lokal) })).stand, alt);
});

test("Ausdauer C bleibt unabhängig von A/B und der Kettlebell-Auswahl, Konflikte sind sichtbar", () => {
  const alt = mitAusdauer(beispiel("Kettlebell"));
  const links = structuredClone(alt), rechts = structuredClone(alt);
  links.ausdauer.C = [{ index: 2, minuten: 25, erledigt: true }];
  rechts.ausdauer.A[0].minuten = 30;
  rechts.ausdauer.B[0].erledigt = false;
  rechts.reihenfolge = [];
  const { plan, konflikte } = vereinen(alt, links, rechts, undefined, alt);
  assert.deepEqual(konflikte, []);
  assert.deepEqual(plan, { ...rechts, ausdauer: { ...rechts.ausdauer, C: links.ausdauer.C } });
  rechts.ausdauer.C = [{ index: 2, minuten: 40, erledigt: false }];
  const konflikt = vereinen(alt, links, rechts, "pc");
  assert.match(konflikt.konflikte[0], /C · Ausdauer.*25 Min.*40 Min/);
  assert.deepEqual(konflikt.plan, rechts);
  const umbenannt = structuredClone(alt);
  umbenannt.ausdauer.pool[2] = "Fahrrad";
  const wahl = vereinen(alt, links, umbenannt, "hier");
  assert.match(wahl.konflikte[0], /Rudern.*C 25 Min.*Fahrrad/);
  assert.deepEqual(wahl.plan, links);
  assert.deepEqual(vereinen(alt, links, umbenannt, "pc").plan, umbenannt);
});

test("Ausdauer akzeptiert nur benannte, eindeutige Plätze und gültige Minuten", () => {
  const stand = mitAusdauer(null);
  assert.ok(istPlan(stand));
  for (const fehler of [{ index: 0 }, { index: 1 }, { index: 10 }, { index: "2" }, { erledigt: 1 },
    { minuten: -1 }, { minuten: 0 }, { minuten: 1.5 }, { minuten: "20" }, { minuten: 1000 }, { extra: 1 }]) {
    for (const tag of ["A", "C"]) {
      const kopie = structuredClone(stand);
      kopie.ausdauer[tag] = structuredClone(stand.ausdauer.A);
      Object.assign(kopie.ausdauer[tag][0], fehler);
      assert.ok(!istPlan(kopie));
    }
  }
  stand.ausdauer.pool[2] = "   ";
  assert.ok(!istPlan(stand));
});

test("Abgleich trennt Ausdauer je Übung und Tag und schützt beim Ändern der Übung", () => {
  const alt = beispiel("Kettlebell"), hier = mitAusdauer(alt);
  const dort = structuredClone(alt);
  dort.pool[1] = "Neue Übung";
  const basis = vereinen(alt, hier, dort, undefined, alt);
  assert.deepEqual(basis.konflikte, []);
  assert.deepEqual(basis.plan, { ...dort, ausdauer: hier.ausdauer });

  const links = structuredClone(basis.plan), rechts = structuredClone(basis.plan);
  links.ausdauer.A[0].erledigt = true;
  rechts.ausdauer.A[1].minuten = 12;
  rechts.ausdauer.B[0].erledigt = false;
  const { plan, konflikte } = vereinen(basis.plan, links, rechts);
  assert.deepEqual(konflikte, []);
  assert.deepEqual(plan.ausdauer.A, [links.ausdauer.A[0], rechts.ausdauer.A[1]]);
  assert.deepEqual(plan.ausdauer.B, rechts.ausdauer.B);
  rechts.ausdauer.pool[2] = "Fahrrad";
  const konflikt = vereinen(basis.plan, links, rechts, "pc");
  assert.match(konflikt.konflikte[0], /Rudern.*Fahrrad/);
  assert.deepEqual(konflikt.plan, rechts);
  rechts.ausdauer.pool[2] = "Rudern";
  rechts.ausdauer.A.shift();
  const loeschen = vereinen(basis.plan, links, rechts, "hier");
  assert.match(loeschen.konflikte[0], /Rudern.*nicht gewählt/);
  assert.ok(istPlan(loeschen.plan));
  assert.deepEqual(loeschen.plan.ausdauer.A, [links.ausdauer.A[0], rechts.ausdauer.A[0]]);
  assert.deepEqual(vereinen(basis.plan, links, rechts, "pc").plan, rechts);
});

test("Konkurrierende Änderungen erhalten denselben bestätigten Stand", async t => {
  const { handy, pc } = await pruefstand(t, testOrdner(t));
  const { basis } = await handy({ basis: null, stand: beispiel("Start") });
  const [a, b] = await Promise.all([
    handy({ basis, stand: beispiel("A") }), pc({ basis, stand: beispiel("B") }),
  ]);
  assert.notEqual(a.basis, basis);
  assert.deepEqual(a, b);
  assert.deepEqual(await pc(leer), a);
});

test("Bestätigung überlebt Folgeänderungen der Gegenseite und Dienstneustart", async t => {
  const wurzel = testOrdner(t);
  const dienst = await pruefstand(t, wurzel);
  const start = await dienst.handy({ ...leer, stand: beispiel("Start") });
  const auftrag = { basis: start.basis, stand: beispiel("Handy"), auftrag: randomUUID() };
  const quittung = await dienst.handy(auftrag);
  assert.equal(quittung.bestaetigt, true);
  const pc = await dienst.pc({ basis: quittung.basis, stand: beispiel("PC"), auftrag: randomUUID() });
  const zurueck = await dienst.pc({ basis: pc.basis, stand: start.stand, auftrag: randomUUID() });
  await dienst.beenden();
  const neu = await pruefstand(t, wurzel);
  assert.deepEqual(await neu.handy(auftrag), zurueck);
  assert.deepEqual(await neu.handy({ ...auftrag, auftrag: randomUUID() }), { ...zurueck, bestaetigt: false });
  assert.deepEqual(await neu.pc(auftrag), { ...zurueck, bestaetigt: false });
  await neu.handy({ ...auftrag, auftrag: "ungueltig" }, 400);
  await neu.pc({ ...leer, auftrag: randomUUID() }, 400);
});

test("Unbefugte, unvollständige und übergroße Anfragen ändern keine Daten", async t => {
  const { handy, pc, browser } = await pruefstand(t, testOrdner(t));
  assert.equal(browser.address().address, "127.0.0.1");
  await handy(leer, 403, { authorization: "" });
  await handy(leer, 403, { authorization: "Bearer " + "x".repeat(64) });
  await pc(leer, 403, { origin: "https://fremd.invalid" });
  await pc(leer, 403, { host: "fremd.invalid" });
  await pc(leer, 403, { origin: "" });
  await pc(leer, 403, { "sec-fetch-site": "cross-site" });
  await pc(leer, 403, { "x-fit-90": "" });
  await pc(leer, 415, { "content-type": "text/plain" });
  await handy("keine JSON-Daten", 400);
  await handy({ ...leer, basis: "kaputt" }, 400);
  await handy({ ...leer, stand: { pool: [] } }, 400);
  await handy({ ...leer, stand: { ...beispiel("Test"), clips: {} } }, 400);
  await handy({ ...leer, extra: true }, 400);
  await handy("x".repeat(32769), 413);
  assert.deepEqual(await pc(leer), leer);
});

test("Beschädigte oder verlorene Datei blockiert neue Initialisierung", async t => {
  const { handy, pc, lesen, privat } = await pruefstand(t, testOrdner(t));
  const start = await handy({ basis: null, stand: beispiel("Start") });
  fs.writeFileSync(privat("training.json"), "{}");
  await pc({ ...start, stand: beispiel("PC") }, 500);
  assert.deepEqual(lesen("training.json"), {});
  fs.unlinkSync(privat("training.json"));
  await handy({ basis: null, stand: beispiel("Handy") }, 500);
  assert.deepEqual(lesen("training-erster-stand.json"), start);
});

test("Nur öffentliche Seiten am PC, Clips am PC und Handy, keine privaten Konfigurationsdateien", async t => {
  const wurzel = testOrdner(t);
  const { handy, pc } = await pruefstand(t, wurzel);
  const video = path.join(wurzel, "Clips Exercises", "KB Test.mp4");
  fs.writeFileSync(video, "Test");
  fs.utimesSync(video, 1, 1);
  assert.match(await pc(undefined, 200, {}, "/"), /Fit mit 90/);
  await pc(undefined, 200, {}, "/src/app.js");
  for (const pfad of ["/sw.js", "/.clip-ordner/Clip-Verbindung.json", "/src/../server.js", "/Clips%20Exercises/KB%20Test.mp4"]) {
    await pc(undefined, 404, {}, pfad);
  }
  await handy(undefined, 404, {}, "/");
  await pc(undefined, 403, { "x-fit-90": "" }, "/liste");
  const liste = await pc(undefined, 200, {}, "/liste");
  assert.equal(liste.length, 1);
  assert.deepEqual(await handy(undefined, 200, {}, "/liste"), liste);
  const pfad = "/clip/" + liste[0].id + "/0";
  assert.equal(await handy(undefined, 200, {}, pfad), "Test");
  assert.equal(await pc(undefined, 200, {}, pfad), "Test");
});

test("Ohne Automatik bekommt das Handy im Hintergrundbetrieb Videos nur auf Knopfdruck",
  { timeout: 10000 }, async t => {
    const wurzel = testOrdner(t);
    const { handy, pc, adresse } = await pruefstand(t, wurzel, true);
    const origin = new URL(adresse).origin;
    assert.deepEqual(await heimnetzStatus(origin), {
      dienst: "fitmit90", hintergrund: true, automatisch: false, letzterHandyAbruf: null,
    });
    const start = await handy({ ...leer, stand: beispiel("Start") });
    const video = path.join(wurzel, "Clips Exercises", "KB Test.mp4");
    fs.writeFileSync(video, "Video");
    fs.utimesSync(video, 1, 1);
    const lokal = await pc(undefined, 200, {}, "/liste");
    const pfad = "/clip/" + lokal[0].id + "/0";
    assert.ok(lokal[0].nurClips);
    assert.equal(await pc(undefined, 200, {}, pfad), "Video");
    await pc({}, 403, { "x-fit-90": "" }, "/clips-uebertragen");
    await pc({}, 403, { origin: "https://fremd.invalid" }, "/clips-uebertragen");
    await handy({}, 404, {}, "/clips-uebertragen");
    assert.deepEqual(await handy(undefined, 200, {}, "/liste"), []);
    await handy(undefined, 404, {}, pfad);

    const bereit = Promise.withResolvers();
    const ende = knopfDruecken(origin, bereit.resolve);
    await Promise.race([bereit.promise, ende]);
    await assert.rejects(knopfDruecken(origin), /bereits eine Übertragung/);
    assert.deepEqual(await pc(leer), start);
    // Ein Abruf am PC darf den Knopf nicht vor der Handy-Abholung beenden.
    await pc(undefined, 200, {}, "/liste");
    await new Promise(fertig => setTimeout(fertig, 300));
    const liste = await handy(undefined, 200, {}, "/liste");
    assert.equal(liste[0].id, lokal[0].id);
    assert.ok(!liste[0].nurClips);
    assert.equal(await handy(undefined, 200, {}, pfad), "Video");
    assert.deepEqual(await ende, { uebertragen: 1 });
    await handy(undefined, 404, {}, pfad);
    assert.deepEqual(await handy(undefined, 200, {}, "/liste"), []);
    assert.deepEqual(await handy(leer), start);
    await assert.rejects(knopfDruecken(origin, () => {}), /nicht gemeldet/);
    assert.deepEqual(await handy(undefined, 200, {}, "/liste"), []);
  });

test("Automatik liefert neue und geänderte Clips nur an das gekoppelte Handy und lässt den Plan unverändert", async t => {
  const wurzel = testOrdner(t);
  const privat = path.join(wurzel, ".clip-ordner");
  fs.mkdirSync(privat);
  const config = path.join(privat, "automatik.json");
  fs.writeFileSync(config, JSON.stringify({ automatisch: true, zuordnungen: {
    "KB Übung.mp4": "KB Original.mp4", "Test.mp4": "../fremd.mp4",
  } }));
  const { handy, pc, adresse, beenden } = await pruefstand(t, wurzel, true);
  const origin = new URL(adresse).origin;
  const start = await handy({ ...leer, stand: beispiel("Start") });
  const ablegen = (name, inhalt, zeit) => {
    const pfad = path.join(wurzel, "Clips Exercises", name);
    fs.writeFileSync(pfad, inhalt);
    fs.utimesSync(pfad, zeit, zeit);
  };
  const liste = () => handy(undefined, 200, {}, "/liste");
  const pfad = clip => "/clip/" + clip.id + "/0";
  const kopie = clips => clips.find(c => c.dateiname === "KB Übung.mp4");
  const lesen = clip => handy(undefined, 200, {}, pfad(clip));
  assert.equal((await heimnetzStatus(origin)).automatisch, true);
  await pc(undefined, 404, {}, "/.clip-ordner/automatik.json");
  await handy(undefined, 403, { authorization: "" }, "/liste");
  assert.equal((await heimnetzStatus(origin)).letzterHandyAbruf, null);
  assert.deepEqual(await liste(), []);
  assert.ok((await heimnetzStatus(origin)).letzterHandyAbruf);
  ablegen("KB Original.mp4", "Alt", 1);
  ablegen("KB Übung.mp4", "Alt", 2);
  ablegen("Test.mp4", "Test", 3);
  ablegen("Notiz.txt", "Nur lokal", 4);
  fs.writeFileSync(path.join(wurzel, "fremd.mp4"), "Privat");
  const alt = await liste();
  assert.equal(alt.length, 3);
  assert.ok(alt.every(c => c.nurClips && !("quelle" in c)));
  assert.equal(await lesen(alt.find(c => c.dateiname === "Test.mp4")), "Test");
  assert.equal(await lesen(kopie(alt)), "Alt");
  await handy(undefined, 403, { authorization: "" }, pfad(kopie(alt)));
  assert.deepEqual(await liste(), alt);
  ablegen("KB Original.mp4", "Neu", 5);
  const neu = await liste();
  assert.notEqual(kopie(neu).id, kopie(alt).id);
  assert.equal(await lesen(kopie(neu)), "Neu");
  assert.deepEqual(await pc(undefined, 200, {}, "/liste"), neu);
  ablegen("KB Übung.mp4", "Neuer", 6);
  assert.equal(await lesen(kopie(await liste())), "Neuer");
  assert.deepEqual(await pc(leer), start);
  await beenden();
  const neuStart = await pruefstand(t, wurzel, true);
  const nachNeustart = await neuStart.handy(undefined, 200, {}, "/liste");
  assert.equal(await neuStart.handy(undefined, 200, {}, pfad(kopie(nachNeustart))), "Neuer");
  await neuStart.beenden();
  fs.writeFileSync(config, JSON.stringify({ automatisch: "false" }));
  const aus = await pruefstand(t, wurzel, true);
  assert.deepEqual(await aus.handy(undefined, 200, {}, "/liste"), []);
});

test("Nur die lokale PC-Seite darf Übungsclips übernehmen, Ersatz bleibt nach Neustart verfügbar", async t => {
  const wurzel = testOrdner(t);
  fs.mkdirSync(path.join(wurzel, ".clip-ordner"));
  fs.writeFileSync(path.join(wurzel, ".clip-ordner", "automatik.json"), '{"automatisch":true}');
  const { handy, pc, beenden } = await pruefstand(t, wurzel, true);
  const original = path.join(wurzel, "Clips Exercises", "KB Übung.mp4");
  fs.writeFileSync(original, "Original");
  fs.utimesSync(original, 1, 1);
  const pfad = "/uebungsclip";
  const kopf = { "content-type": "video/mp4", "x-fit-name": encodeURIComponent("KB  Übung") };
  await handy("Video", 405, kopf, pfad);
  await pc("Video", 403, { ...kopf, origin: "https://fremd.invalid" }, pfad);
  await pc("Video", 403, { ...kopf, "x-fit-90": "" }, pfad);
  await pc("Video", 403, { ...kopf, "sec-fetch-site": "cross-site" }, pfad);
  await pc(undefined, 405, {}, pfad);
  await pc("Video", 400, { ...kopf, "x-fit-name": "%0A" }, pfad);
  await pc("Video", 415, { ...kopf, "content-type": "text/plain" }, pfad);
  await pc("", 400, kopf, pfad);
  assert.equal((await handy(undefined, 200, {}, "/liste"))[0].groesse, 8);

  const daten = "a".repeat(524288) + "Ende";
  const { clip, automatisch } = await pc(daten, 201, kopf, pfad);
  assert.ok(automatisch);
  assert.equal(clip.dateiname, "KB Übung.mp4");
  assert.equal(clip.groesse, daten.length);
  assert.deepEqual(await handy(undefined, 200, {}, "/liste"), [{ ...clip, nurClips: true }]);
  const laden = (id, offset = 0) => "/clip/" + id + "/" + offset;
  assert.equal((await handy(undefined, 200, {}, laden(clip.id))).length, 524288);
  assert.equal(await handy(undefined, 200, {}, laden(clip.id, 524288)), "Ende");
  const neu = await pc("Neuschnitt", 201, { ...kopf, "content-type": "video/webm" }, pfad);
  assert.notEqual(clip.id, neu.clip.id);
  assert.equal(neu.clip.dateiname, "KB Übung.webm");
  assert.deepEqual(await handy(undefined, 200, {}, "/liste"), [{ ...neu.clip, nurClips: true }]);
  await handy(undefined, 404, {}, laden(clip.id));
  assert.equal(fs.readFileSync(original, "utf8"), "Original");
  await beenden();
  const erneut = await pruefstand(t, wurzel, true);
  assert.deepEqual(await erneut.handy(undefined, 200, {}, "/liste"), [{ ...neu.clip, nurClips: true }]);
  assert.equal(await erneut.handy(undefined, 200, {}, laden(neu.clip.id)), "Neuschnitt");
});

test("Eine abgebrochene oder zu große Datei ersetzt die letzte fertige Kopie nicht", async t => {
  const wurzel = testOrdner(t);
  const ablage = require("./uebungsclips.js").uebungsclips(wurzel);
  const datei = (laenge, inhalt) => ({
    headers: { "content-type": "video/mp4", "content-length": String(laenge),
      "x-fit-name": encodeURIComponent("Griff / Rücken") },
    async *[Symbol.asyncIterator]() { yield Buffer.from(inhalt); },
  });
  const alt = await ablage.speichern(datei(3, "Alt"));
  await assert.rejects(ablage.speichern(datei(7, "Neu")), { status: 400 });
  await assert.rejects(ablage.speichern(datei(256 * 1024 * 1024 + 1, "Neu")), { status: 413 });
  assert.deepEqual(await ablage.liste(), [alt]);
  assert.equal(fs.readFileSync(alt.pfad, "utf8"), "Alt");
  assert.equal(fs.readdirSync(path.join(wurzel, ".clip-ordner", "uebungsclips")).length, 2);
});

test("Der separate Clip-Knopf bietet keinen Trainingsabgleich an", async t => {
  const wurzel = testOrdner(t);
  const { server, verbindung, tls } = clipOrdnerStarten({ wurzel, lokalTesten: true, port: 0 });
  t.after(() => server.close());
  await once(server, "listening");
  const anfrage = https.request({
    host: "127.0.0.1", port: server.address().port, method: "POST", path: "/abgleich",
    ca: tls.cert, servername: "Fit-mit-90-Clip-Ordner",
    headers: { authorization: "Bearer " + verbindung.token, "content-type": "application/json" },
  });
  const empfang = once(anfrage, "response");
  anfrage.end(JSON.stringify(leer));
  const [antwort] = await empfang;
  antwort.resume();
  assert.equal(antwort.statusCode, 405);
});
