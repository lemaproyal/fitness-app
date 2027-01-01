import { AUSDAUERTAGE, ausdauerLesen, gleich, istPlan, KRAFTNAMEN, KRAFTTAGE, trainingsplan, zustandLesen } from "./plan.js";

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
  async uebernehmen(name, datei) {
    if (!amPC) throw new Error("Öffne das Heimnetz-Lesezeichen am PC.");
    const typ = datei.type || ({
      mp4: "video/mp4", m4v: "video/x-m4v", mov: "video/quicktime", webm: "video/webm", "3gp": "video/3gpp",
    })[datei.name.split(".").pop().toLowerCase()];
    const antwort = await fetch("/uebungsclip", {
      method: "POST", body: datei, redirect: "error", cache: "no-store",
      headers: { "X-Fit-90": "1", "X-Fit-Name": encodeURIComponent(name), "Content-Type": typ || "application/octet-stream" },
      signal: AbortSignal.timeout(120000),
    }).catch(() => { throw new Error("PC-Dienst nicht erreichbar. Bitte erneut übernehmen."); });
    if (antwort.status === 413) throw new Error("Der Clip darf höchstens 256 MiB groß sein.");
    if (antwort.status === 415) throw new Error("Bitte MP4, M4V, MOV, WebM oder 3GP wählen.");
    if (antwort.status === 400) throw new Error("Bitte Übungsnamen und Videodatei prüfen.");
    if (antwort.status !== 201) throw new Error("Der PC konnte die Kopie für das Handy nicht speichern.");
    return antwort.json();
  },
  async entfernen(name) {
    if (!amPC) throw new Error("Öffne das Heimnetz-Lesezeichen am PC.");
    const antwort = await fetch("/uebungsclip", {
      method: "DELETE", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
      headers: { "X-Fit-90": "1", "X-Fit-Name": encodeURIComponent(name) },
    });
    if (!antwort.ok) throw new Error("Die Kopie am PC konnte nicht entfernt werden.");
  },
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
  if (wert === null) return "nicht gewählt";
  if (typeof wert === "boolean") return wert ? "erledigt" : "offen";
  if (typeof wert === "string") return wert || "leer";
  if (typeof wert === "number") return wert.toLocaleString("de-DE") + " kg";
  if (Array.isArray(wert)) return wert.map(i => i + 1).join(", ") || "leer";
  if ("minuten" in wert) return (wert.minuten === null ? "ohne Dauer" : wert.minuten + " Min.") +
    ", " + beschreiben(wert.erledigt);
  if ("trainingswert" in wert) {
    const teile = [wert.name || "leer"];
    if ("A" in wert) teile.push(...AUSDAUERTAGE.map(tag => tag + " " + beschreiben(wert[tag])));
    if (wert.trainingswert?.gewicht != null) teile.push(beschreiben(wert.trainingswert.gewicht));
    if (wert.trainingswert?.kurzinfo) teile.push(wert.trainingswert.kurzinfo);
    return teile.join(" · ");
  }
  return wert.name + " (" + wert.erledigt.filter(Boolean).length + "/" + wert.saetze + " Sätze)";
}

function trainingswertVereinen(titel, werte, feld) {
  const gewicht = feld(titel + " · Gewicht", ...werte.map(w => w?.gewicht ?? null));
  const kurzinfo = feld(titel + " · Kurzinfo", ...werte.map(w => w?.kurzinfo ?? ""));
  return gewicht !== null || kurzinfo !== "" ? { gewicht, kurzinfo } : null;
}

// Bei gleichbleibendem Namen Gewicht und Kurzinfo getrennt vergleichen.
// Bei einer Umbenennung braucht ein Konflikt die ganze Übung samt Eingaben.
function poolplatzVereinen(titel, schluessel, plaetze, feld, trainingswerte) {
  const umbenannt = plaetze.some(p => p.name !== plaetze[0].name);
  const platz = umbenannt ? feld(titel, ...plaetze) : plaetze[0];
  const wert = umbenannt ? platz.trainingswert :
    trainingswertVereinen(platz.name || titel, plaetze.map(p => p.trainingswert), feld);
  if (wert) trainingswerte[schluessel] = wert;
  return { platz, umbenannt };
}

function ausdauerVereinen(plaene, feld, trainingswerte) {
  const staende = plaene.map(plan => ausdauerLesen(plan.ausdauer));
  const neu = ausdauerLesen();
  for (const index of neu.pool.keys()) {
    const schluessel = "ausdauer:" + index;
    const plaetze = staende.map((s, i) => ({
      name: s.pool[index],
      trainingswert: plaene[i].trainingswerte?.[schluessel] ?? null,
      ...Object.fromEntries(AUSDAUERTAGE.map(tag => [tag, s[tag].find(e => e.index === index) ?? null])),
    }));
    // Beim Umbenennen gehören alle Tage zum Platz. Sonst könnten Häkchen
    // oder Minuten der bisherigen Übung bei einer anderen Übung landen.
    const titel = "Ausdauer " + (index + 1);
    const { platz, umbenannt } = poolplatzVereinen(titel, schluessel, plaetze, feld, trainingswerte);
    neu.pool[index] = platz.name;
    for (const tag of AUSDAUERTAGE) {
      const eintrag = umbenannt ? platz[tag] :
        feld(tag + " · " + titel + " · " + platz.name, ...plaetze.map(p => p[tag]));
      if (eintrag) neu[tag].push(eintrag);
    }
  }
  for (const tag of AUSDAUERTAGE) {
    const gewaehlt = new Set(neu[tag].map(e => e.index));
    const folgen = staende.map(s => s[tag].map(e => e.index).filter(i => gewaehlt.has(i)));
    const folge = feld(tag + " · Ausdauer-Reihenfolge", ...folgen);
    // Bei abgelehnter Löschung die Position der erhaltenen Übung bewahren.
    // Bei unabhängigen Ergänzungen die jeweils andere Auswahl anhängen.
    const reihenfolge = [folge, folgen[1], folgen[2]].find(f => f.length === gewaehlt.size)
      ?? [...folge, ...folgen[1], ...folgen[2]];
    neu[tag].sort((a, b) => reihenfolge.indexOf(a.index) - reihenfolge.indexOf(b.index));
  }
  return neu;
}

/** Unabhängige Änderungen kombinieren. Die Reihenfolge bezieht sich auf feste Pool-Plätze. */
export function vereinen(alt, hier, dort, auswahl, versuch = hier) {
  const konflikte = [];
  function feld(name, basis, a, b, gesendet) {
    if (gleich(a, b) || gleich(basis, b)) return a;
    // Nach einer unterbrochenen Übertragung kann ein Zurücksetzen wie
    // „unverändert“ aussehen. Im Zweifel die Entscheidung anzeigen.
    if (gleich(basis, a) && gleich(gesendet, a)) return b;
    konflikte.push(name + " · hier „" + beschreiben(a) + "“, am PC „" + beschreiben(b) + "“");
    return auswahl === "pc" ? b : a;
  }
  const plaene = [alt, hier, dort, versuch];
  const plan = { einheiten: {}, trainingswerte: {} };
  for (const tag of KRAFTTAGE) {
    plan.einheiten[tag] = hier.einheiten[tag].map((a, i) => {
      const basis = alt.einheiten[tag][i], b = dort.einheiten[tag][i];
      const gesendet = versuch.einheiten[tag][i];
      const zeile = tag + " · Zeile " + (i + 1);
      // Keine Häkchen einer neuen Übung oder geänderten Satzzahl zuordnen.
      if ([a, b, gesendet].every(z => z.name === basis.name && z.saetze === basis.saetze)) {
        return { ...a, erledigt: a.erledigt.map((v, j) =>
          feld(zeile + " · Satz " + (j + 1), basis.erledigt[j], v, b.erledigt[j], gesendet.erledigt[j])) };
      }
      return feld(zeile, basis, a, b, gesendet);
    });
  }
  for (const name of new Set(KRAFTNAMEN)) {
    const schluessel = "kraft:" + name;
    const wert = trainingswertVereinen(name, plaene.map(p => p.trainingswerte?.[schluessel]), feld);
    if (wert) plan.trainingswerte[schluessel] = wert;
  }
  plan.plyo = hier.plyo.map((_, i) => feld("Plyo " + (i + 1), ...plaene.map(p => p.plyo[i])));
  plan.pool = hier.pool.map((_, i) => {
    const schluessel = "kb:" + i;
    const plaetze = plaene.map(p => ({ name: p.pool[i], trainingswert: p.trainingswerte?.[schluessel] ?? null }));
    return poolplatzVereinen("Kettlebell " + (i + 1), schluessel, plaetze, feld, plan.trainingswerte).platz.name;
  });
  plan.reihenfolge = feld("Reihenfolge C", alt.reihenfolge, hier.reihenfolge, dort.reihenfolge, versuch.reihenfolge);
  plan.ausdauer = ausdauerVereinen(plaene, feld, plan.trainingswerte);
  return { plan: trainingsplan(plan), konflikte };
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
  const vorlage = trainingsplan(zustandLesen(null));
  let gespeichert = !!daten?.wert && !gleich(trainingsplan(daten.wert), vorlage);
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
    if (konflikt || schreibfehler) return;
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
      gespeichert = !gleich(stand(), vorlage);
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
    if (laufend || (!manuell && document.hidden)) return;
    const pc = verbinden();
    if (basis && basis.pc !== pc) {
      konflikt = null;
      return anzeigen("Abgleich pausiert", "Verbinde unter „PC-Clips“ wieder den ursprünglich gekoppelten PC.", "");
    }
    if (konflikt && !auswahl) return;
    if (schreibfehler) {
      if (!manuell) return;
      await sichern();
      if (schreibfehler) return;
    }
    if (!amPC && !basis && (!manuell || !gespeichert || !pc)) return wartend();
    if (document.querySelector("dialog[open]")) return;
    const hier = structuredClone(stand());
    const ersterVersuch = !amPC && basis?.basis === null && basis.stand === null && istPlan(basis.versuch);
    if (!istPlan(hier) || (basis && !istVersion(basis) && !ersterVersuch)
        || (basis?.versuch && !istPlan(basis.versuch))) {
      return anzeigen("Abgleich pausiert", "Gespeicherten Trainingsstand prüfen. Es wurde nichts übertragen.", "");
    }
    laufend = start.disabled = andere.disabled = true;
    try {
      // Vor dem ersten Netzbyte auch den Auftrag sichern. Nach einem Abbruch
      // bleibt die alte Versionsnummer erhalten. Sie verhindert doppeltes Schreiben.
      if (!basis?.versuch && (basis ? !gleich(hier, basis.stand) : !amPC)) {
        basis = { basis: basis?.basis ?? null, stand: basis?.stand ?? null,
          pc, versuch: hier, auftrag: crypto.randomUUID() };
        await sichern();
        if (schreibfehler || pc !== verbinden()) return;
      }
      const anfrage = { basis: basis?.basis ?? null, stand: basis?.versuch ?? null };
      if (basis?.auftrag) anfrage.auftrag = basis.auftrag;
      const antwort = konflikt?.antwort ?? (amPC ? await (await lokal("/abgleich", anfrage)).json()
        : await handy.abgleichen(anfrage));
      if (pc !== verbinden()) return;
      if (antwort?.basis === null && antwort.stand === null && !basis && amPC) return wartend();
      if (!istVersion(antwort)) throw new Error("Keine gültige Antwort");
      const bestaetigt = basis?.versuch && antwort.bestaetigt === true;
      // Gleiche Werte allein sind keine Quittung. Die Gegenseite könnte
      // unabhängig denselben Satz abgehakt haben, während wir offline waren.
      if ((gleich(antwort.stand, hier) && gleich(hier, stand()))
          || (bestaetigt && gleich(antwort.stand, basis.versuch))) {
        if (basis?.versuch || basis?.basis !== antwort.basis) await uebernehmen(antwort, stand(), pc);
        else anzeigen("Heimnetz · gespeichert", "PC-Stand aktuell.");
        return;
      }
      if (!gleich(hier, stand()) || document.querySelector("input:focus, dialog[open]")) {
        anzeigen("Heimnetz", "Abgleich nach der Eingabe.");
        return;
      }
      let ergebnis;
      if (bestaetigt) {
        // Der PC hat den Auftrag bereits ausgeführt und danach weitergearbeitet.
        // Die bestätigte Eingabe ist die letzte gemeinsame Vergleichsbasis.
        ergebnis = vereinen(basis.versuch, hier, antwort.stand, auswahl);
      } else if (basis?.stand) {
        ergebnis = vereinen(basis.stand, hier, antwort.stand, auswahl, basis.versuch);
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
