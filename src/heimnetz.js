import { gleich, istPlan, trainingsplan } from "./plan.js";

export const amPC = globalThis.location?.origin === "http://127.0.0.1:5175";

async function lokal(pfad, daten) {
  const headers = { "X-Fit-90": "1" };
  if (daten) headers["Content-Type"] = "application/json";
  const antwort = await fetch(pfad, {
    method: daten ? "POST" : "GET", headers, body: JSON.stringify(daten),
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
  });
  if (!antwort.ok) throw new Error("Heimnetz-Dienst nicht bereit.");
  return antwort;
}

// Der PC-Browser sieht keine Verbindungsdatei und keinen Zugangsschlüssel.
export const lokaleClips = {
  verfuegbar: true,
  verbindung: () => ({}),
  async liste() {
    return { dateien: await (await lokal("/liste")).json() };
  },
  async holen(_verbindung, _adresse, clip) {
    const teile = [];
    for (let start = 0; start < clip.groesse; start += 524288) {
      const teil = await (await lokal("/clip/" + clip.id + "/" + start)).arrayBuffer();
      if (teil.byteLength !== Math.min(524288, clip.groesse - start)) throw new Error("Clip unvollständig.");
      teile.push(teil);
    }
    return new File(teile, clip.dateiname, { type: clip.typ });
  },
};

function beschreiben(wert) {
  if (typeof wert === "string") return wert || "leer";
  if (Array.isArray(wert)) return wert.map(i => i + 1).join(", ") || "leer";
  return wert.name + " (" + wert.erledigt.filter(Boolean).length + "/" + wert.saetze + " Sätze)";
}

/** Unabhängige Änderungen kombinieren. Die Reihenfolge bezieht sich auf feste Pool-Plätze. */
export function vereinen(alt, hier, dort, auswahl) {
  const konflikte = [];
  function feld(name, basis, a, b) {
    if (gleich(a, b) || gleich(basis, b)) return a;
    if (gleich(basis, a)) return b;
    konflikte.push(name + " · hier „" + beschreiben(a) + "“, am PC „" + beschreiben(b) + "“");
    return auswahl === "pc" ? b : a;
  }
  const plan = { einheiten: {} };
  for (const tag of ["A", "B"]) {
    plan.einheiten[tag] = hier.einheiten[tag].map((a, i) => {
      const basis = alt.einheiten[tag][i], b = dort.einheiten[tag][i];
      // Keine Häkchen einer neuen Übung oder geänderten Satzzahl zuordnen.
      if ([a, b].every(z => z.name === basis.name && z.saetze === basis.saetze)) {
        return { ...a, erledigt: a.erledigt.map((v, j) => v === basis.erledigt[j] ? b.erledigt[j] : v) };
      }
      return feld(tag + " · Zeile " + (i + 1), basis, a, b);
    });
  }
  for (const gruppe of ["plyo", "pool"]) {
    const titel = gruppe === "pool" ? "Kettlebell " : "Plyo ";
    plan[gruppe] = hier[gruppe].map((a, i) => feld(titel + (i + 1), alt[gruppe][i], a, dort[gruppe][i]));
  }
  plan.reihenfolge = feld("Reihenfolge C", alt.reihenfolge, hier.reihenfolge, dort.reihenfolge);
  return { plan, konflikte };
}

const $ = id => document.getElementById(id);
const istVersion = v => typeof v?.basis === "string" && /^[a-f0-9-]{36}$/.test(v.basis) && istPlan(v.stand);

/** Ein Abgleich umfasst höchstens einen Netzaufruf. Eine neue Kombination wird danach
 * mit der empfangenen Versionsnummer geschrieben, nie blind über fremde Eingaben. */
export function heimnetzEinrichten({ handy, daten, lesen, anwenden, speichern, bereit }) {
  const start = $("heimStart"), andere = $("heimAndere");
  const titel = $("heimTitel"), status = $("heimStatus");
  const verbinden = () => amPC ? "browser" : handy.verbindung()?.fingerabdruck;
  const jetzt = "Jetzt synchronisieren";
  let basis = daten?.abgleich ?? null;
  let gespeichert = !!daten?.wert;
  let laufend = false, konflikt = null, timer, schreibfehler = false;
  const stand = () => trainingsplan(lesen());

  function anzeigen(kopf, text, aktion = jetzt) {
    titel.textContent = kopf;
    if (status.textContent !== text) status.textContent = text;
    start.hidden = !aktion;
    start.textContent = aktion;
    andere.hidden = !konflikt;
    $("heimnetz").classList.toggle("konflikt", !!konflikt);
  }

  function wartend() {
    if (amPC) {
      anzeigen("Warte auf dein Handy", "Öffne die aktualisierte Android-App im Heimnetz und tippe auf „Handystand übertragen“.");
    } else if (!verbinden()) {
      anzeigen("Heimnetz einrichten", "Öffne „PC-Clips“ und wähle „PC verbinden“.", "");
    } else if (!gespeichert) {
      anzeigen("Noch kein Handystand", "Prüfe zuerst deine Übungen. Es wird kein leerer Startplan übertragen.", "");
    } else {
      anzeigen("Heimnetz einrichten", "Dein Handy liefert den ersten Stand. Danach erfolgt der Abgleich automatisch.", "Handystand übertragen");
    }
  }

  function planen(ms = 600) {
    clearTimeout(timer);
    if (!konflikt && (basis || amPC)) timer = setTimeout(() => abgleichen(), ms);
  }

  // Änderungen einschließlich Basis atomar speichern. Einen Fehler nicht mit „aktuell“ verdecken.
  async function sichern() {
    try {
      await speichern(basis);
      gespeichert = true;
      schreibfehler = false;
      if (!basis && !amPC && !laufend) wartend();
    } catch (fehler) {
      schreibfehler = true;
      anzeigen("Speichern fehlgeschlagen", fehler.message, "Speichern wiederholen");
    }
  }

  function geaendert() {
    konflikt = null;
    if (basis) anzeigen("Heimnetz", "Änderungen werden abgeglichen …");
    sichern().then(() => planen());
  }

  async function uebernehmen(antwort, plan, pc) {
    konflikt = null;
    basis = { basis: antwort.basis, stand: antwort.stand, pc };
    if (!gleich(plan, stand())) anwenden(structuredClone(plan));
    await sichern();
    if (schreibfehler) return;
    bereit();
    if (!gleich(stand(), basis.stand)) {
      anzeigen("Heimnetz", "Änderungen werden abgeglichen …");
      planen();
    } else {
      anzeigen("Heimnetz · gespeichert", "Auf dem PC abgeglichen um " +
        new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) + " Uhr.");
    }
  }

  async function abgleichen(manuell = false, auswahl) {
    if (laufend || (konflikt && !auswahl) || (!manuell && document.hidden)) return;
    if (!amPC && !basis && (!manuell || !gespeichert)) return wartend();
    if (schreibfehler) {
      if (!manuell) return;
      await sichern();
      if (schreibfehler) return;
    }
    const pc = verbinden();
    if (!pc || (basis && basis.pc !== pc)) {
      return anzeigen("Abgleich pausiert", "Verbinde unter „PC-Clips“ wieder den ursprünglich gekoppelten PC.", "");
    }
    if (document.querySelector("dialog[open]")) return;
    const hier = structuredClone(stand());
    const senden = basis ? !gleich(hier, basis.stand) : !amPC;
    if (!istPlan(hier) || (basis && !istVersion(basis))) {
      return anzeigen("Abgleich pausiert", "Gespeicherten Trainingsstand prüfen. Es wurde nichts übertragen.", "");
    }
    laufend = start.disabled = andere.disabled = true;
    try {
      // Eine Auswahl bezieht sich nur auf die angezeigte Konfliktversion.
      const anfrage = { basis: basis?.basis ?? null, stand: senden ? hier : null };
      const antwort = konflikt?.antwort ?? (amPC ? await (await lokal("/abgleich", anfrage)).json()
        : await handy.abgleichen(anfrage));
      if (pc !== verbinden()) return;
      if (antwort?.basis === null && antwort.stand === null && !basis && amPC) return wartend();
      if (!istVersion(antwort)) throw new Error("Keine gültige Antwort");
      if (gleich(antwort.stand, hier)) {
        // Auch wenn inzwischen weitergetippt wurde, ist der versandte Stand bestätigt.
        if (basis?.basis !== antwort.basis) await uebernehmen(antwort, stand(), pc);
        else anzeigen("Heimnetz · gespeichert", "PC-Stand aktuell.");
        return;
      }
      if (!gleich(hier, stand()) || document.querySelector("input:focus, dialog[open]")) {
        anzeigen("Heimnetz", "Abgleich nach der Eingabe.");
        return;
      }
      let ergebnis;
      if (basis) {
        ergebnis = vereinen(basis.stand, hier, antwort.stand, auswahl);
      } else if (amPC && !gespeichert) {
        ergebnis = { plan: antwort.stand, konflikte: [] };
      } else {
        ergebnis = { plan: auswahl === "pc" ? antwort.stand : hier,
          konflikte: ["Es gibt bereits unterschiedliche Stände. Welcher soll für beide Geräte gelten?"] };
      }
      if (ergebnis.konflikte.length && !auswahl) {
        konflikt = { antwort };
        return anzeigen("Unterschiedliche Eingaben", ergebnis.konflikte.join("\n"), amPC ? "Hier behalten" : "Handy behalten");
      }
      await uebernehmen(antwort, ergebnis.plan, pc);
    } catch {
      anzeigen("Kein Abgleich", "Starte „Fit mit 90 im Heimnetz“ am PC. Lokale Daten bleiben erhalten.", !basis && !amPC ? "Handystand übertragen" : jetzt);
    } finally {
      laufend = start.disabled = andere.disabled = false;
    }
  }

  $("heimnetz").hidden = false;
  start.onclick = () => abgleichen(true, konflikt ? "hier" : undefined);
  andere.onclick = () => abgleichen(true, "pc");
  const automatisch = () => { if (amPC || basis) abgleichen(); else if (!laufend) wartend(); };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) automatisch(); });
  window.addEventListener("online", automatisch);
  window.addEventListener("focus", automatisch);
  setInterval(() => { if (amPC || basis) abgleichen(); }, amPC ? 3000 : 8000);
  if (amPC && basis) bereit();
  automatisch();
  return { geaendert, automatisch };
}
