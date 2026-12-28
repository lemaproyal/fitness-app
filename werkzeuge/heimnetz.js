/** Heimnetz-Abgleich. Nur der PC selbst kann die Browserseite öffnen.
 * Im LAN bleibt die Verbindung auf das gekoppelte Handy beschränkt. */
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const { isDeepStrictEqual } = require("node:util");
const { istPlan } = require("../src/plan.js");
const { clipOrdnerStarten } = require("./clip-ordner.js");
const { clipsUebertragen, heimnetzStatus } = require("./clips-uebertragen.js");

const WURZEL = path.join(__dirname, "..");
const MAX_BYTES = 32 * 1024;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

function gueltig(wert) {
  return wert && Object.keys(wert).length === 2
    && (wert.basis === null || (typeof wert.basis === "string" && UUID.test(wert.basis)))
    && (wert.stand === null || istPlan(wert.stand));
}

function gueltigeAnfrage(daten) {
  if (!daten || typeof daten !== "object") return false;
  const { auftrag, ...inhalt } = daten;
  return gueltig(inhalt) && (auftrag === undefined ||
    (inhalt.stand !== null && typeof auftrag === "string" && UUID.test(auftrag)));
}

function sichern(datei, daten) {
  const tmp = datei + "." + randomUUID() + ".tmp";
  try {
    fs.writeFileSync(tmp, JSON.stringify(daten), { flag: "wx", mode: 0o600, flush: true });
    fs.renameSync(tmp, datei);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

function speicher(wurzel) {
  const privat = path.join(wurzel, ".clip-ordner");
  const datei = path.join(privat, "training.json");
  const erste = path.join(privat, "training-erster-stand.json");
  const vorher = path.join(privat, "training-vorher.json");

  function lesen() {
    if (!fs.existsSync(datei) && !fs.existsSync(erste) && !fs.existsSync(vorher)) {
      return { basis: null, stand: null };
    }
    // Eine fehlende oder beschädigte Bestandsdatei ist kein leerer PC.
    const alt = JSON.parse(fs.readFileSync(datei, "utf8"));
    const { bestaetigungen = {}, ...daten } = alt;
    if (!gueltig(daten) || !daten.basis || !daten.stand || !fs.existsSync(erste)
        || !bestaetigungen || typeof bestaetigungen !== "object" || Array.isArray(bestaetigungen)
        || !Object.entries(bestaetigungen).every(([seite, id]) =>
          ["browser", "handy"].includes(seite) && typeof id === "string" && UUID.test(id))) {
      throw new Error("Unvollständiger Trainingsstand");
    }
    return alt;
  }

  // Kein await zwischen Lesen, Versionsprüfung und Ersetzen der kleinen JSON-Datei.
  // Beide Server verwenden denselben Prozess. Bei Konflikten entscheidet der Client.
  return function abgleichen({ basis, stand, auftrag }, handy) {
    const alt = lesen();
    // Jede Seite hat höchstens einen offenen Schreibauftrag. Die jeweils andere
    // Seite darf dessen Bestätigung auch bei mehreren Änderungen nicht verdrängen.
    const seite = handy ? "handy" : "browser";
    const bekannt = !!auftrag && alt.bestaetigungen?.[seite] === auftrag;
    if (bekannt || stand === null || basis !== alt.basis || (!basis && !handy) || isDeepStrictEqual(stand, alt.stand)) {
      const antwort = { basis: alt.basis, stand: alt.stand };
      if (auftrag) antwort.bestaetigt = bekannt;
      return antwort;
    }
    const neu = { basis: randomUUID(), stand };
    if (auftrag || alt.bestaetigungen) {
      neu.bestaetigungen = { ...alt.bestaetigungen };
      if (auftrag) neu.bestaetigungen[seite] = auftrag;
    }
    if (alt.stand) sichern(vorher, alt);
    else sichern(erste, neu);
    sichern(datei, neu);
    const antwort = { basis: neu.basis, stand };
    if (auftrag) antwort.bestaetigt = true;
    return antwort;
  };
}

function abgleichAnfrage(abgleichen, handy) {
  return async (anfrage, antwort) => {
    if (anfrage.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json") {
      return antwort.writeHead(415).end();
    }
    let daten;
    try {
      const teile = [];
      let laenge = 0;
      for await (const teil of anfrage) {
        laenge += teil.length;
        if (laenge > MAX_BYTES) return antwort.writeHead(413).end();
        teile.push(teil);
      }
      daten = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(teile)));
      if (!gueltigeAnfrage(daten)) return antwort.writeHead(400).end();
    } catch {
      return antwort.writeHead(400).end();
    }
    try {
      const ergebnis = abgleichen(daten, handy);
      antwort.writeHead(200, { "Content-Type": "application/json; charset=utf-8" }).end(JSON.stringify(ergebnis));
    } catch {
      console.error("Trainingsstand konnte nicht gelesen oder gesichert werden. Bitte .clip-ordner prüfen.");
      antwort.writeHead(500).end();
    }
  };
}

const TYPEN = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".png": "image/png", ".webmanifest": "application/manifest+json",
};

// Die Freigabe und private Dateinamen bleiben auf dem jeweiligen PC.
function clipEinstellungen(wurzel) {
  try {
    const datei = path.join(wurzel, ".clip-ordner", "automatik.json");
    const einstellung = JSON.parse(fs.readFileSync(datei, "utf8"));
    if (einstellung?.automatisch === true) {
      return { automatisch: true, zuordnungen: einstellung.zuordnungen ?? {} };
    }
  } catch (fehler) {
    if (fehler.code !== "ENOENT") console.warn("Clip-Automatik nicht lesbar. Clips nur auf Knopfdruck.");
  }
  return { automatisch: false };
}

function browserSeite(heimnetz, abgleich, clipKnopf, zeiten) {
  return http.createServer((anfrage, antwort) => {
    antwort.setHeader("Cache-Control", "no-store");
    antwort.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    antwort.setHeader("X-Content-Type-Options", "nosniff");
    antwort.setHeader("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; worker-src 'none'");
    const host = "127.0.0.1:" + anfrage.socket.localPort;
    const { host: ziel, origin, "sec-fetch-site": quelle } = anfrage.headers;
    if (ziel !== host || ((anfrage.method !== "GET" || origin !== undefined) && origin !== "http://" + host)) {
      return antwort.writeHead(403).end();
    }
    const pfad = anfrage.url === "/" ? "/index.html" : anfrage.url;
    if (["/abgleich", "/liste", "/heimnetz-status", "/clips-uebertragen", "/uebungsclip"].includes(pfad) || pfad.startsWith("/clip/")) {
      if ((quelle && quelle !== "same-origin") || anfrage.headers["x-fit-90"] !== "1") {
        return antwort.writeHead(403).end();
      }
      if (pfad === "/uebungsclip") {
        if (anfrage.method === "DELETE") {
          try {
            heimnetz.ausApp.entfernen(anfrage);
            return antwort.writeHead(204).end();
          } catch (fehler) {
            return antwort.writeHead(fehler.status ?? 500).end();
          }
        }
        if (anfrage.method !== "POST") return antwort.writeHead(405).end();
        // Nur vom lokalen Browser, niemals über den Anschluss für das Handy.
        return heimnetz.ausApp.speichern(anfrage).then(({ clip }) => {
          antwort.writeHead(201, { "Content-Type": "application/json" }).end(JSON.stringify({
            clip, automatisch: !clipKnopf || !!clipKnopf.automatisch,
          }));
        }).catch(fehler => {
          anfrage.resume();
          antwort.writeHead(fehler.status ?? 500).end();
        });
      }
      if (pfad === "/heimnetz-status") {
        if (anfrage.method !== "GET") return antwort.writeHead(405).end();
        return antwort.writeHead(200, { "Content-Type": "application/json" })
          .end(JSON.stringify({ dienst: "fitmit90", hintergrund: !!clipKnopf,
            automatisch: !!clipKnopf?.automatisch, letzterHandyAbruf: clipKnopf?.letzterHandyAbruf ?? null }));
      }
      if (pfad === "/clips-uebertragen") {
        if (!clipKnopf || anfrage.method !== "POST") return antwort.writeHead(405).end();
        // Der lokale Knopf zeigt den Fortschritt. Bei aktivierter Automatik
        // bleibt der Ordner nach dem Schließen für das gekoppelte Handy verfügbar.
        const abbruch = new AbortController();
        antwort.once("close", () => abbruch.abort());
        antwort.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8" });
        const senden = info => antwort.write(JSON.stringify(info) + "\n");
        clipsUebertragen({ ...zeiten, heimnetz, clipKnopf, signal: abbruch.signal,
          melden: text => senden({ text }) })
          .then(ergebnis => senden({ ergebnis }), fehler => senden({ fehler: fehler.message }))
          .finally(() => antwort.end());
        return;
      }
      if (pfad !== "/abgleich") return heimnetz.clipAbrufen(anfrage, antwort);
      if (anfrage.method !== "POST") return antwort.writeHead(405).end();
      return abgleich(anfrage, antwort);
    }
    if (anfrage.method !== "GET" || !/^\/(?:index\.html|manifest\.webmanifest|src\/[\w-]+\.js|icons\/[\w-]+\.png)$/.test(pfad)) {
      return antwort.writeHead(404).end();
    }
    fs.readFile(path.join(WURZEL, pfad), (fehler, inhalt) => {
      if (fehler) return antwort.writeHead(404).end();
      antwort.writeHead(200, { "Content-Type": TYPEN[path.extname(pfad)] }).end(inhalt);
    });
  });
}

async function heimnetzStarten({ wurzel = WURZEL, lokalTesten = false, port, browserPort = 5175,
  hintergrund = false, zeiten } = {}) {
  const abgleichen = speicher(wurzel);
  const clipKnopf = hintergrund ? { abruf: null, ...clipEinstellungen(wurzel) } : null;
  const heimnetz = clipOrdnerStarten({
    wurzel, lokalTesten, port, beiAbgleich: abgleichAnfrage(abgleichen, true), clipKnopf,
  });
  const { server, verbindung } = heimnetz;
  const browser = browserSeite(heimnetz, abgleichAnfrage(abgleichen, false), clipKnopf, zeiten);
  function beenden() {
    return Promise.all([browser, server].map(dienst => new Promise(fertig => {
      dienst.close(() => fertig());
      dienst.closeAllConnections();
    })));
  }
  try {
    await once(server, "listening");
    browser.listen(browserPort, "127.0.0.1");
    await once(browser, "listening");
    const adresse = "http://127.0.0.1:" + browser.address().port + "/";
    return { server, browser, verbindung, adresse, beenden };
  } catch (fehler) {
    await beenden();
    throw fehler;
  }
}

module.exports = { heimnetzStarten };

async function starten() {
  const adresse = "http://127.0.0.1:5175/";
  if (!await heimnetzStatus()) {
    const { beenden, verbindung } = await heimnetzStarten({ hintergrund: process.argv.includes("--hintergrund") });
    process.once("SIGINT", beenden);
    console.log("Fit mit 90 im Browser öffnen: " + adresse);
    console.log("Beim ersten Mal am Handy auf „Handystand übertragen“ tippen.");
    console.log("Dieses Fenster geöffnet lassen. Zum Beenden Strg+C drücken.");
    if (!verbindung.adressen.length) console.log("Der PC ist gerade nicht im Heimnetz.");
  }
  if (process.platform === "win32" && process.argv.includes("--oeffnen")) {
    const { spawn } = require("node:child_process");
    const explorer = path.join(process.env.SystemRoot, "explorer.exe");
    spawn(explorer, [adresse], { windowsHide: true, stdio: "ignore" })
      .on("error", () => console.error("Bitte die Adresse oben im Browser öffnen."));
  }
}

if (require.main === module) {
  starten().catch(fehler => {
    console.error(fehler.code === "EADDRINUSE"
      ? "Ein Anschluss ist bereits belegt. Bitte die laufende Clip-Übertragung oder den Heimnetz-Abgleich schließen."
      : fehler.message);
    process.exitCode = 1;
  });
}
