/**
 * Eine Clip-Übertragung auf Knopfdruck („Clips aufs Handy.bat“).
 *
 * Stellt den Clip-Ordner nur so lange bereit, bis das Handy abgeholt hat, was ihm
 * fehlt, und beendet sich dann. Das Handy holt selbst ab: beim Öffnen der App und
 * einmal pro Minute, solange sie offen ist.
 */
const fs = require("node:fs");
const { clipOrdnerStarten } = require("./clip-ordner.js");

const ANDERE_VIDEOS = /\.(avi|mkv|wmv|mpe?g|flv)$/i;

function clipsUebertragen({ wurzel, port, lokalTesten, ruheMs = 15000, hoechstensMs = 600000,
  melden = console.log, heimnetz, clipKnopf, signal } = {}) {
  return new Promise((fertig, fehlgeschlagen) => {
    let angeboten = null;        // Dateiversionen aus der letzten Liste fürs Handy
    const begonnen = new Map();  // noch nicht vollständig abgeholte Clips
    let uebertragen = 0;
    let zuletzt = Date.now();

    function beiAbruf({ art, clips, clip, bis }) {
      zuletzt = Date.now();
      if (art === "liste") {
        if (!angeboten) melden(`Handy verbunden. ${clips.length} Clips im Ordner.`);
        angeboten = new Set(clips.map(c => c.id));
        // Eine inzwischen geänderte Datei kommt unter neuer Kennung erneut dran.
        for (const id of begonnen.keys()) if (!angeboten.has(id)) begonnen.delete(id);
      } else if (bis < clip.groesse) {
        begonnen.set(clip.id, clip.dateiname);
      } else {
        begonnen.delete(clip.id);
        uebertragen++;
        melden(`  übertragen: ${clip.dateiname}`);
      }
    }
    const dienst = heimnetz ?? clipOrdnerStarten({ wurzel, port, lokalTesten, beiAbruf });
    const { server, ordner, liste } = dienst;

    let pruefung = null;
    function ende(ergebnis, fehler) {
      clearInterval(pruefung);
      if (heimnetz) {
        if (clipKnopf.abruf !== beiAbruf) return;
        clipKnopf.abruf = null;
      } else {
        server.close();
        server.closeAllConnections();
      }
      if (fehler) fehlgeschlagen(fehler);
      else fertig(ergebnis);
    }

    if (!heimnetz) server.once("error", fehler => {
      clearInterval(pruefung);
      fehlgeschlagen(fehler.code === "EADDRINUSE"
        ? new Error("Es läuft bereits eine Übertragung. Bitte das andere Fenster schließen.") : fehler);
    });

    function starten() {
      if (!dienst.verbindung.adressen.length) return ende(null, new Error("Der PC ist gerade nicht im Heimnetz."));
      const andere = fs.readdirSync(ordner).filter(name => ANDERE_VIDEOS.test(name));
      if (andere.length) melden(`Nicht unterstützt, erst mit ClipStudio umwandeln: ${andere.join(", ")}`);
      melden("Jetzt am Handy „Fit mit 90“ öffnen. Warte auf das Handy …");

      let prueft = false;
      pruefung = setInterval(async () => {
        if (prueft) return;
        prueft = true;
        try {
          const ruhig = Date.now() - zuletzt;
          if (angeboten && !begonnen.size && ruhig >= ruheMs) {
            // Während der Übertragung abgelegte Clips holt das Handy beim nächsten Abgleich.
            const jetzt = await liste();
            if (jetzt.every(c => angeboten.has(c.id))) return ende({ uebertragen });
          }
          if (ruhig >= hoechstensMs) {
            ende(null, new Error(angeboten
              ? "Die Übertragung wurde unterbrochen. Bitte den Knopf noch einmal drücken."
              : "Das Handy hat sich nicht gemeldet. Ist es im selben WLAN und die App geöffnet?"));
          }
        } catch (fehler) {
          ende(null, fehler);
        } finally {
          prueft = false;
        }
      }, Math.min(1000, ruheMs));
    }
    if (!heimnetz) return server.once("listening", starten);
    if (clipKnopf.abruf) return fehlgeschlagen(new Error("Es läuft bereits eine Übertragung."));
    clipKnopf.abruf = beiAbruf;
    signal.addEventListener("abort", () => ende(null, new Error("Übertragung beendet.")), { once: true });
    try { starten(); } catch (fehler) { ende(null, fehler); }
  });
}

const PC = "http://127.0.0.1:5175";
async function heimnetzStatus(adresse = PC) {
  try {
    const antwort = await fetch(adresse + "/heimnetz-status", {
      headers: { "X-Fit-90": "1" }, redirect: "error", signal: AbortSignal.timeout(2000),
    });
    const status = antwort.ok && await antwort.json();
    return status?.dienst === "fitmit90" ? status : null;
  } catch { return null; }
}

async function knopfDruecken(adresse = PC, melden = console.log) {
  const antwort = await fetch(adresse + "/clips-uebertragen", {
    method: "POST", redirect: "error", headers: { Origin: adresse, "X-Fit-90": "1" },
  });
  if (!antwort.ok) throw new Error("Übertragung konnte nicht gestartet werden.");
  const { createInterface } = require("node:readline");
  const { Readable } = require("node:stream");
  for await (const zeile of createInterface({ input: Readable.fromWeb(antwort.body) })) {
    const nachricht = JSON.parse(zeile);
    if (nachricht.fehler) throw new Error(nachricht.fehler);
    if (nachricht.ergebnis) return nachricht.ergebnis;
    melden(nachricht.text);
  }
  throw new Error("Der Heimnetz-Dienst wurde beendet.");
}

module.exports = { clipsUebertragen, heimnetzStatus, knopfDruecken };

async function starten() {
  const status = await heimnetzStatus();
  if (!status) return clipsUebertragen();
  if (!status.hintergrund) throw new Error("Bitte zuerst das manuelle Heimnetzfenster schließen.");
  return knopfDruecken();
}

if (require.main === module) {
  starten().then(({ uebertragen }) => {
    console.log(uebertragen
      ? `\nFertig: ${uebertragen} ${uebertragen === 1 ? "Clip" : "Clips"} übertragen.`
      : "\nFertig: Das Handy hatte schon alle Clips.");
  }).catch(fehler => {
    console.error("\n" + fehler.message);
    process.exitCode = 1;
  });
}
