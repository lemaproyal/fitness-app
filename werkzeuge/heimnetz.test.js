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
const { trainingsplan, zustandLesen } = require("../src/plan.js");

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

async function pruefstand(t, wurzel) {
  const optionen = { wurzel, lokalTesten: true, port: 0, browserPort: 0 };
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
