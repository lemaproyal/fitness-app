const assert = require("node:assert/strict");
const fs = require("node:fs");
const { spawn } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const { createSocket } = require("node:dgram");
const http = require("node:http");
const https = require("node:https");
const os = require("node:os");
const path = require("node:path");
const { once } = require("node:events");
const { setTimeout: warten } = require("node:timers/promises");
const repo = path.resolve(__dirname, "../../..");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "fit90-clip-pruefung-"));
const ordner = path.join(temp, "Clips Exercises");
const { clipOrdnerStarten } = require(path.join(repo, "werkzeuge/clip-ordner.js"));
let pc, web, browser, ws, entwicklung;

async function bis(pruefen) {
  for (let i = 0; i < 100; i++) {
    const ergebnis = await pruefen().catch(() => null);
    if (ergebnis) return ergebnis;
    await warten(100);
  }
  throw new Error("Zeitlimit");
}

(async () => {
  fs.mkdirSync(ordner);
  const schreiben = (name, daten) => {
    const datei = path.join(ordner, name);
    fs.writeFileSync(datei, daten);
    const alt = new Date(Date.now() - 10000);
    fs.utimesSync(datei, alt, alt);
  };
  schreiben("Unbekannter Clip.mp4", Buffer.alloc(600000, 42));
  schreiben("privat.txt", "kein Clip");
  const { server, verbindung, tls } = clipOrdnerStarten({ wurzel: temp, lokalTesten: true });
  pc = server;
  await once(pc, "listening");
  const pcAntwort = (pfad, token = "") => new Promise((fertig, fehler) => {
    https.get({
      hostname: "127.0.0.1", port: 5174, path: pfad, ca: tls.cert,
      checkServerIdentity: (_, cert) => {
        assert.equal(cert.fingerprint256.replaceAll(":", "").toLowerCase(), verbindung.fingerabdruck);
      },
      headers: { Authorization: "Bearer " + token },
    }, async res => {
      const teile = [];
      for await (const teil of res) teile.push(teil);
      fertig({ status: res.statusCode, body: Buffer.concat(teile) });
    }).on("error", fehler);
  });
  assert.equal((await pcAntwort("/liste")).status, 403);
  assert.equal((await pcAntwort("/.git/config", verbindung.token)).status, 404);
  const manifest = JSON.parse((await pcAntwort("/liste", verbindung.token)).body);
  assert.deepEqual(manifest.map(e => e.dateiname), ["Unbekannter Clip.mp4"]);
  const abschnitt = "/clip/" + manifest[0].id;
  assert.deepEqual(Buffer.concat([
    (await pcAntwort(abschnitt + "/0", verbindung.token)).body,
    (await pcAntwort(abschnitt + "/524288", verbindung.token)).body,
  ]), Buffer.alloc(600000, 42));
  schreiben("Unbekannter Clip.mp4", Buffer.alloc(600000, 43));
  assert.equal((await pcAntwort(abschnitt + "/0", verbindung.token)).status, 409);
  console.log("OK HTTPS, Zugriffsbeschränkung und vollständige Abschnittsübertragung.");
  const udp = createSocket("udp4");
  const frage = Buffer.from("fitmit90/" + verbindung.fingerabdruck + "/" + randomUUID());
  try {
    const ergebnis = once(udp, "message");
    udp.send(frage, 5174, "127.0.0.1");
    const [antwort] = await Promise.race([ergebnis, warten(2000).then(() => { throw new Error("UDP-Suche abgelaufen"); })]);
    assert.deepEqual(antwort, frage);
  } finally {
    udp.close();
  }
  entwicklung = spawn(process.execPath, ["server.js"], {
    cwd: repo, env: { ...process.env, PORT: "5199" }, windowsHide: true, stdio: "ignore",
  });
  const appUrl = "http://127.0.0.1:5199";
  await bis(async () => (await fetch(appUrl)).ok);
  for (const route of ["/.clip-ordner/pc-key.pem", "/.clip-ordner/Clip-Verbindung.json", "/Clips%20Exercises/Probe.mp4"]) {
    assert.equal((await fetch(appUrl + route)).status, 404);
  }
  console.log("OK Kopplungssuche ohne Zugangsdaten und keine privaten Dateien am Entwicklungsserver.");

  web = http.createServer(async (req, res) => {
    if (req.url === "/__test" && req.method === "POST") {
      const teile = [];
      for await (const teil of req) teile.push(teil);
      const a = JSON.parse(Buffer.concat(teile));
      assert.equal(a.verbindung.fingerabdruck, verbindung.fingerabdruck);
      const liste = a.aktion === "liste";
      try {
        const { status, body } = await pcAntwort(liste ? "/liste" : "/clip/" + a.clip + "/" + a.start, a.verbindung.token);
        res.end(JSON.stringify({ id: a.id, ok: status === 200,
          ...(liste ? { adresse: "127.0.0.1", dateien: JSON.parse(body) } : { daten: body.toString("base64") }) }));
      } catch {
        res.end(JSON.stringify({ id: a.id, fehler: "PC nicht erreichbar." }));
      }
      return;
    }
    const route = new URL(req.url, "http://127.0.0.1").pathname;
    const datei = route === "/" ? "/index.html" : route;
    const dateipfad = path.join(repo, datei);
    if (!fs.existsSync(dateipfad)) return res.writeHead(404).end();
    res.setHeader("Content-Type", { ".html": "text/html; charset=utf-8", ".js": "text/javascript",
      ".webmanifest": "application/json", ".png": "image/png" }[path.extname(datei)] ?? "application/octet-stream");
    fs.createReadStream(dateipfad).pipe(res);
  }).listen(0, "127.0.0.1");
  await once(web, "listening");
  browser = spawn(process.env.FIT90_CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", [
    "--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-port=0", "--user-data-dir=" + temp, "about:blank",
  ], { windowsHide: true, stdio: "ignore" });
  const datei = await bis(async () => fs.readFileSync(path.join(temp, "DevToolsActivePort"), "utf8"));
  const [seite] = await (await fetch("http://127.0.0.1:" + Number(datei.split(/\r?\n/)[0]) + "/json/list")).json();
  ws = new WebSocket(seite.webSocketDebuggerUrl);
  await once(ws, "open");
  let id = 0;
  const offen = new Map();
  ws.addEventListener("message", ev => {
    const a = JSON.parse(ev.data);
    if (a.method === "Runtime.exceptionThrown") console.error(a.params.exceptionDetails.exception?.description);
    offen.get(a.id)?.(a);
    offen.delete(a.id);
  });
  const cdp = (method, params) => new Promise((fertig, fehler) => {
    const nummer = ++id;
    offen.set(nummer, a => a.error ? fehler(new Error(JSON.stringify(a.error))) : fertig(a.result));
    ws.send(JSON.stringify({ id: nummer, method, params }));
  });
  const js = async code => {
    const a = await cdp("Runtime.evaluate", { expression: "(async () => {" + code + "})()",
      awaitPromise: true, returnByValue: true, userGesture: true });
    if (a.exceptionDetails) throw new Error(a.exceptionDetails.exception?.description);
    return a.result.value;
  };
  await cdp("Runtime.enable");
  await cdp("Page.enable");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 412, height: 845, deviceScaleFactor: 1, mobile: true });
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source:
    "window.FitnessClipOrdner = { postMessage: async function (body) { try {" +
    "const r = await fetch('/__test', {method: 'POST', body}); this.onmessage({data: await r.text()});" +
    "} catch { this.onmessage({data: JSON.stringify({id: JSON.parse(body).id, fehler: 'PC nicht erreichbar.'})}); } } };" });
  await cdp("Page.navigate", { url: "http://127.0.0.1:" + web.address().port + "/" });
  await bis(() => js('return document.querySelector("#pcClipsOeffnen")?.hidden === false')).catch(async e => {
    console.error(await js('return [location.href, document.title, typeof window.FitnessClipOrdner, document.querySelector("#hinweis")?.textContent]'));
    throw e;
  });
  const video = Buffer.from(await js(
    'const c = document.createElement("canvas"); c.width=64; c.height=64; const ctx=c.getContext("2d");' +
    'const teile=[]; const m=new MediaRecorder(c.captureStream(12), {mimeType:"video/webm"});' +
    'm.ondataavailable=e=>teile.push(e.data); const fertig=new Promise(r=>m.onstop=r); m.start();' +
    'for(let i=0;i<8;i++){ctx.fillStyle=i%2?"white":"black";ctx.fillRect(0,0,64,64);await new Promise(r=>setTimeout(r,100));}' +
    'm.stop();await fertig;return btoa(String.fromCharCode(...new Uint8Array(await new Blob(teile).arrayBuffer())))'), "base64");
  schreiben("Poly Probe.webm", video);
  schreiben("KB Probe.webm", video);
  schreiben("Beinpresse.webm", video);
  await js('const db=await import("./src/speicher.js"); await db.clips.speichern("Beinpresse", new File(["manuell"],"manuell.mp4"));' +
    'document.querySelector("#pcClipsOeffnen").click(); const f=document.querySelector("#pcClipsDatei"); const d=new DataTransfer();' +
    'd.items.add(new File([' + JSON.stringify(JSON.stringify(verbindung)) + '],"Clip-Verbindung.json")); f.files=d.files; f.dispatchEvent(new Event("change"));');
  await bis(() => js('return document.querySelectorAll("#pcClipsListe li").length===3'));
  assert.deepEqual(await js('return [document.querySelector("#plyo input").value,document.querySelector("#pool input").value]'), ["Poly Probe", "KB Probe"]);
  const lesen = name => 'const db=await import("./src/speicher.js"); const e=await db.clips.holen(' + JSON.stringify(name) + ');';
  assert.equal(await js(lesen("Beinpresse") + 'return e.blob.text()'), "manuell");
  const zeit = await js(lesen("Poly Probe") + 'return e.gespeichertAm');
  const bild = await cdp("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(__dirname, "clip-ordner-mobil.png"), Buffer.from(bild.data, "base64"));
  console.log("OK Kopplung, Clip-Liste, Poly- und KB-Zuordnung und Schutz manueller Zuordnungen.");
  await js('const feld=document.querySelector("#plyo input"); feld.value="Probe"; feld.dispatchEvent(new Event("change"));');
  schreiben("Face Pull.webm", video);
  await js('document.querySelector("#pcClipsFenster").close(); document.dispatchEvent(new Event("visibilitychange"));');
  await bis(() => js(lesen("Face Pull") + 'return e?.blob.size'));
  assert.equal(await js(lesen("Poly Probe") + 'return e.gespeichertAm'), zeit);
  assert.equal(await js(lesen("Probe") + 'return !!e'), false);
  console.log("OK Neue Datei beim Sichtbarwerden, unveränderte Datei bleibt unverändert gespeichert.");
  await bis(() => js("return !!navigator.serviceWorker.controller"));
  await cdp("Network.enable");
  await cdp("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await cdp("Page.reload");
  await bis(() => js('return document.querySelector("#pcClipsOeffnen")?.hidden===false'));
  await js('document.querySelector("#pcClipsOeffnen").click()');
  await bis(() => js('return document.querySelectorAll("#pcClipsListe li").length===4'));
  await js('[...document.querySelectorAll("#pcClipsListe button")].find(b=>b.textContent==="Poly Probe").click()');
  await bis(() => js('return document.querySelector("#clipAnzeige video")?.readyState>=2'));
  console.log("OK Offline-Neustart und Wiedergabe eines importierten Clips.");
})().catch(e => {
  console.error(e);
  process.exitCode = 1;
}).finally(async () => {
  ws?.close();
  entwicklung?.kill();
  if (browser && browser.exitCode === null) {
    browser.kill();
    await once(browser, "exit").catch(() => {});
  }
  web?.close();
  pc?.close();
  const ziel = path.resolve(temp);
  if (path.dirname(ziel) === path.resolve(os.tmpdir()) && path.basename(ziel).startsWith("fit90-clip-pruefung-")) {
    try { fs.rmSync(ziel, { recursive: true, force: true, maxRetries: 3 }); } catch {}
  }
});
