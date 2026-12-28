/** Stellt Clips und auf Wunsch den Trainingsabgleich für das gekoppelte Handy bereit. */
const { createHash, randomBytes, timingSafeEqual, X509Certificate } = require("node:crypto");
const { spawnSync } = require("node:child_process");
const { createSocket } = require("node:dgram");
const fs = require("node:fs");
const https = require("node:https");
const { BlockList } = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { uebungsclips } = require("./uebungsclips.js");

const WURZEL = path.join(__dirname, "..");
const PORT = 5174;
const ABSCHNITT = 512 * 1024;
const TYPEN = new Map(Object.entries({
  ".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm",
  ".mov": "video/quicktime", ".3gp": "video/3gpp",
}));

function verbindungVorbereiten(lokal, adressen, port) {
  fs.mkdirSync(lokal, { recursive: true, mode: 0o700 });
  const schluessel = path.join(lokal, "pc-key.pem");
  const zertifikat = path.join(lokal, "pc-cert.pem");
  if (!fs.existsSync(schluessel) || !fs.existsSync(zertifikat)) {
    const gebuendelt = path.join(process.env.ProgramFiles || "", "Git", "usr", "bin", "openssl.exe");
    const openssl = process.env.FIT90_OPENSSL || (fs.existsSync(gebuendelt) ? gebuendelt : "openssl");
    const ergebnis = spawnSync(openssl, [
      "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1825",
      "-subj", "/CN=Fit-mit-90-Clip-Ordner", "-keyout", schluessel, "-out", zertifikat,
    ], { windowsHide: true });
    if (ergebnis.error || ergebnis.status !== 0) {
      throw new Error("Das PC-Zertifikat konnte nicht erstellt werden. OpenSSL wird benötigt.");
    }
  }
  const datei = path.join(lokal, "Clip-Verbindung.json");
  const bisher = fs.existsSync(datei) ? JSON.parse(fs.readFileSync(datei, "utf8")) : null;
  const token = /^[a-f0-9]{64}$/.test(bisher?.token) ? bisher.token : randomBytes(32).toString("hex");
  const cert = fs.readFileSync(zertifikat);
  const fingerabdruck = new X509Certificate(cert).fingerprint256.replaceAll(":", "").toLowerCase();
  const verbindung = { format: "fitmit90-clip-ordner", adressen, port, token, fingerabdruck };
  fs.writeFileSync(datei, JSON.stringify(verbindung), { mode: 0o600 });
  return { datei, verbindung, tls: { key: fs.readFileSync(schluessel), cert } };
}

function privateSchnittstellen() {
  return Object.values(os.networkInterfaces()).flat().filter(s =>
    s.family === "IPv4" && !s.internal && s.cidr && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(s.address));
}

function clipOrdnerStarten({
  wurzel = WURZEL, port = PORT, lokalTesten = false, beiAbruf = () => {}, beiAbgleich, clipKnopf,
} = {}) {
  const ordner = path.join(wurzel, "Clips Exercises");
  const ausApp = uebungsclips(wurzel);
  fs.mkdirSync(ordner, { recursive: true });
  const schnittstellen = lokalTesten ? [] : privateSchnittstellen();
  const adressen = lokalTesten ? ["127.0.0.1"] : schnittstellen.map(s => s.address);
  const lokal = verbindungVorbereiten(path.join(wurzel, ".clip-ordner"), adressen, port);
  let freigabe = new BlockList();
  if (lokalTesten) freigabe.addAddress("127.0.0.1");
  for (const s of schnittstellen) freigabe.addSubnet(s.address, Number(s.cidr.split("/")[1]));
  let dateien = new Map();

  function clipEintrag(dateiname, stat) {
    const typ = TYPEN.get(path.extname(dateiname).toLowerCase());
    if (!typ || !stat.isFile() || stat.size === 0 || Date.now() - stat.mtimeMs < 2000) return null;
    const id = createHash("sha256").update(JSON.stringify([dateiname, stat.size, stat.mtimeMs, stat.ctimeMs])).digest("hex");
    return { id, dateiname, typ, groesse: stat.size };
  }

  async function liste() {
    const eintraege = await fs.promises.readdir(ordner, { withFileTypes: true });
    const videos = new Map();
    for (const eintrag of eintraege) {
      if (!eintrag.isFile() || !TYPEN.has(path.extname(eintrag.name).toLowerCase())) continue;
      const stat = await fs.promises.lstat(path.join(ordner, eintrag.name)).catch(fehler => {
        if (fehler.code !== "ENOENT") throw fehler;
        return null;
      });
      if (stat?.isFile()) videos.set(eintrag.name, stat);
    }
    // Eine bewusst über „+ Clip“ gewählte Aufnahme hat für diese Übung Vorrang.
    // Das Original im Clip-Ordner bleibt dabei unberührt.
    const aktuell = new Map();
    const schluessel = name => name.slice(0, name.lastIndexOf(".")).trim().replace(/\s+/g, " ").toLowerCase();
    const zugeordnet = new Set();
    for (const eintrag of await ausApp.liste()) {
      aktuell.set(eintrag.clip.id, eintrag);
      zugeordnet.add(schluessel(eintrag.clip.dateiname));
    }
    for (const [dateiname, stat] of videos) {
      if (zugeordnet.has(schluessel(dateiname))) continue;
      // Bei einer für den Übungsnamen angelegten Kopie auch einen späteren
      // Neuschnitt des Originals anbieten. Nur bereits gelistete Dateien zulassen.
      const original = clipKnopf?.zuordnungen?.[dateiname];
      const quelle = videos.get(original);
      const neuer = quelle && path.extname(original).toLowerCase() === path.extname(dateiname).toLowerCase()
        && (quelle.mtimeMs > stat.mtimeMs || (quelle.mtimeMs === stat.mtimeMs && quelle.ctimeMs > stat.ctimeMs));
      const clip = clipEintrag(dateiname, neuer ? quelle : stat);
      if (clip) aktuell.set(clip.id, { clip, quelle: neuer ? original : dateiname });
    }
    // Bereits begonnene Abrufe anderer Handys bleiben für unveränderte Dateien gültig.
    dateien = aktuell;
    // Auch bei einem KB-Präfix kann ein Ordnerclip derselben Übung zugeordnet sein.
    return [...aktuell.values()].sort((a, b) =>
      Number(!!b.pfad) - Number(!!a.pfad) || a.clip.dateiname.localeCompare(b.clip.dateiname, "de")
    ).map(e => e.clip);
  }

  async function abschnitt(antwort, eintrag, start, quittieren) {
    const clip = eintrag?.clip;
    if (!clip || !Number.isSafeInteger(start) || start < 0 || start >= clip.groesse) {
      return antwort.writeHead(404).end();
    }
    const pfad = eintrag.pfad ?? path.join(ordner, eintrag.quelle);
    if ((await fs.promises.lstat(pfad)).isSymbolicLink()) return antwort.writeHead(404).end();
    const datei = await fs.promises.open(pfad, "r");
    try {
      const daten = Buffer.alloc(Math.min(ABSCHNITT, clip.groesse - start));
      const { bytesRead } = await datei.read(daten, 0, daten.length, start);
      const stat = await datei.stat();
      const passt = eintrag.pfad ? stat.isFile() && stat.size === clip.groesse
        : clipEintrag(clip.dateiname, stat)?.id === clip.id;
      if (bytesRead !== daten.length || !passt) {
        return antwort.writeHead(409).end();
      }
      antwort.once("finish", () => quittieren({ art: "abschnitt", clip, bis: start + daten.length }));
      antwort.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": daten.length }).end(daten);
    } finally {
      await datei.close();
    }
  }

  async function clipAbrufen(anfrage, antwort, freigabe) {
    if (anfrage.method !== "GET") return antwort.writeHead(405).end();
    const quittieren = freigabe ?? beiAbruf;
    try {
      if (anfrage.url === "/liste") {
        const clips = await liste();
        // Die Automatik verändert keine Übungsfelder, auch wenn gerade der Knopf läuft.
        const nurClips = beiAbgleich && (!freigabe || clipKnopf?.automatisch);
        const eintraege = nurClips ? clips.map(c => ({ ...c, nurClips: true })) : clips;
        antwort.once("finish", () => quittieren({ art: "liste", clips: eintraege }));
        return antwort.writeHead(200, { "Content-Type": "application/json; charset=utf-8" }).end(JSON.stringify(eintraege));
      }
      const abruf = /^\/clip\/([a-f0-9]{64})\/(\d+)$/.exec(anfrage.url);
      if (!abruf) return antwort.writeHead(404).end();
      await abschnitt(antwort, dateien.get(abruf[1]), Number(abruf[2]), quittieren);
    } catch (fehler) {
      if (!antwort.headersSent) antwort.writeHead(fehler.code === "ENOENT" ? 404 : 500);
      antwort.end();
    }
  }

  const erwartet = Buffer.from("Bearer " + lokal.verbindung.token);
  const server = https.createServer(lokal.tls, (anfrage, antwort) => {
    antwort.setHeader("Cache-Control", "no-store");
    const token = Buffer.from(anfrage.headers.authorization || "");
    const adresse = anfrage.socket.remoteAddress;
    if (!adresse || !freigabe.check(adresse) || token.length !== erwartet.length || !timingSafeEqual(token, erwartet)) {
      return antwort.writeHead(403).end();
    }
    if (beiAbgleich && anfrage.method === "POST" && anfrage.url === "/abgleich") {
      return beiAbgleich(anfrage, antwort);
    }
    // Ohne lokale Freigabe bleibt auch eine bereits bekannte Clip-ID gesperrt.
    if (clipKnopf && !clipKnopf.automatisch && !clipKnopf.abruf) {
      if (anfrage.method === "GET" && anfrage.url === "/liste") {
        return antwort.writeHead(200, { "Content-Type": "application/json" }).end("[]");
      }
      return antwort.writeHead(404).end();
    }
    if (clipKnopf && anfrage.method === "GET" && anfrage.url === "/liste") {
      antwort.once("finish", () => {
        if (antwort.statusCode === 200) clipKnopf.letzterHandyAbruf = new Date().toISOString();
      });
    }
    return clipAbrufen(anfrage, antwort, clipKnopf?.abruf);
  });
  // Eine neue PC-IP kann das Handy im Heimnetz finden. Der Suchruf enthält
  // keinen Zugangsschlüssel. Auch danach prüft das Handy das TLS-Zertifikat.
  const suche = createSocket("udp4");
  const suchPraefix = "fitmit90/" + lokal.verbindung.fingerabdruck + "/";
  suche.on("message", (daten, absender) => {
    if (!freigabe.check(absender.address) || daten.length !== suchPraefix.length + 36) return;
    if (daten.toString("ascii").startsWith(suchPraefix)) suche.send(daten, absender.port, absender.address);
  });
  function sucheStoppen() {
    try { suche.close(); } catch (fehler) { if (fehler.code !== "ERR_SOCKET_DGRAM_NOT_RUNNING") throw fehler; }
  }
  suche.on("error", sucheStoppen);
  server.once("listening", () => suche.bind(port, lokalTesten ? "127.0.0.1" : "0.0.0.0"));
  server.once("close", sucheStoppen);
  if (!lokalTesten) {
    const netzPruefen = setInterval(() => {
      const aktuell = privateSchnittstellen();
      const adressen = aktuell.map(s => s.address);
      const neu = new BlockList();
      for (const s of aktuell) neu.addSubnet(s.address, Number(s.cidr.split("/")[1]));
      freigabe = neu;
      if (JSON.stringify(adressen) === JSON.stringify(lokal.verbindung.adressen)) return;
      try {
        fs.writeFileSync(lokal.datei, JSON.stringify({ ...lokal.verbindung, adressen }), { mode: 0o600 });
        lokal.verbindung.adressen = adressen;
      } catch (fehler) {
        console.error("Die PC-Adresse in der Clip-Verbindungsdatei konnte nicht aktualisiert werden:", fehler.message);
      }
    }, 15000).unref();
    server.on("close", () => clearInterval(netzPruefen));
  }
  server.listen(port, lokalTesten ? "127.0.0.1" : "0.0.0.0");
  return { server, liste, clipAbrufen, ordner, adressen, ausApp, ...lokal };
}

module.exports = { clipOrdnerStarten };
