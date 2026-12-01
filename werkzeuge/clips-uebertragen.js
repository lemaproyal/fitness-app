/**
 * Eine Clip-Übertragung auf Knopfdruck („Clips aufs Handy.bat“).
 *
 * Stellt den Clip-Ordner nur so lange bereit, bis das Handy abgeholt hat, was ihm
 * fehlt, und beendet sich dann. Das Handy holt selbst ab: beim Öffnen der App und
 * einmal pro Minute, solange sie offen ist.
 */
const fs = require("node:fs");
const path = require("node:path");
const { clipOrdnerStarten } = require("./clip-ordner.js");

const ANDERE_VIDEOS = /\.(avi|mkv|wmv|mpe?g|flv)$/i;

function clipsUebertragen({ wurzel, port, lokalTesten, ruheMs = 15000, hoechstensMs = 600000, melden = console.log } = {}) {
  return new Promise((fertig, fehlgeschlagen) => {
    let angeboten = null;        // Dateiversionen aus der letzten Liste fürs Handy
    const begonnen = new Map();  // noch nicht vollständig abgeholte Clips
    let uebertragen = 0;
    let zuletzt = Date.now();

    const dienst = clipOrdnerStarten({
      wurzel, port, lokalTesten,
      beiAbruf({ art, clips, clip, bis }) {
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
      },
    });
    const { server, ordner, liste } = dienst;

    let pruefung = null;
    function ende(ergebnis, fehler) {
      clearInterval(pruefung);
      server.close();
      server.closeAllConnections();
      if (fehler) fehlgeschlagen(fehler);
      else fertig(ergebnis);
    }

    server.once("error", fehler => {
      clearInterval(pruefung);
      fehlgeschlagen(fehler.code === "EADDRINUSE"
        ? new Error("Es läuft bereits eine Übertragung. Bitte das andere Fenster schließen.") : fehler);
    });

    server.once("listening", () => {
      if (!dienst.adressen.length) return ende(null, new Error("Der PC ist gerade nicht im Heimnetz."));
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
    });
  });
}

module.exports = { clipsUebertragen };

if (require.main === module) {
  clipsUebertragen().then(({ uebertragen }) => {
    console.log(uebertragen
      ? `\nFertig: ${uebertragen} ${uebertragen === 1 ? "Clip" : "Clips"} übertragen.`
      : "\nFertig: Das Handy hatte schon alle Clips.");
  }).catch(fehler => {
    console.error("\n" + fehler.message);
    process.exitCode = 1;
  });
}
