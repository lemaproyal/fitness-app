/**
 * Fit mit 90 — Trainingsplan A/B/C mit Übungsclips.
 *
 * Plan und Übungspools stehen hier im Code (Stand 28.11.2026, festgelegt am
 * 26.11.2026, Schlitten schieben ergänzt am 28.11.2026). Gespeichert wird nur,
 * was gewählt und abgehakt wird, dazu je Übung ein Clip — alles auf dem Gerät.
 */

import { zustand, clips, clipSchluessel, groesseText } from "./speicher.js";
import { serviceWorkerAnmelden, dauerhaftSpeichern, inAndroidApp } from "./dienst.js";
import { pcClips } from "./clip-ordner.js";

const $ = id => document.getElementById(id);

// ------------------------------------------------------------------ Plan

const RICHTWERT = 15;
const ruecken = ["Stange am Seilzug", "Klimmzugmaschine", "Rudern am Seilzug"];
const brust = ["Seilzug am Stuhl", "Butterfly auf der Schrägbank"];
const beine = ["Beinpresse", "Bosu Ball", "Pistol Squat", "Schlitten schieben"];
const schulter = [
  "Face Pull", "Farmer’s Walk mit zwei Kettlebells",
  "Rudern am Seilzug mit körpernahen Ellenbogen", "Vorgebeugtes Seitheben über Kreuz am Seilzug",
];
const PLAN = {
  A: {
    titel: "Beine & Rücken",
    zeilen: [
      { gruppe: "Beine", optionen: ["Langhantel-Kniebeuge"], saetze: 3, haupt: true, fest: true },
      { gruppe: "Rücken", optionen: ruecken, saetze: 3, haupt: true },
      { gruppe: "Beine · Ergänzung", optionen: beine, saetze: 3 },
      { gruppe: "Rücken · Ergänzung", optionen: ruecken, wahl: 2, saetze: 2 },
      { gruppe: "Bizeps", optionen: ["Konzentrationscurls"], saetze: 2 },
    ],
  },
  B: {
    titel: "Brust & Schulter",
    zeilen: [
      { gruppe: "Brust", optionen: brust, saetze: 3, haupt: true },
      { gruppe: "Schulter", optionen: schulter, saetze: 3, haupt: true },
      { gruppe: "Beine", optionen: beine, saetze: 2 },
      { gruppe: "Trizeps", optionen: ["Trizeps am Kabelturm", "Seilzug mit Seil", "Seilzug mit Stange"], saetze: 3, haupt: true },
      { gruppe: "Griff und Tragen", optionen: ["Farmer’s Walk mit zwei Kettlebells"], saetze: 2 },
    ],
  },
};
const KRAFTTAGE = ["A", "B"];
const KRAFTNAMEN = Object.values(PLAN).flatMap(tag => tag.zeilen.flatMap(zeile => zeile.optionen));

// --------------------------------------------------------------- Zustand

/** Baut aus dem Gespeicherten einen gültigen Zustand; Unpassendes fällt auf die Vorgabe zurück. */
function zeilenFormen(tag, gespeichert) {
  return PLAN[tag].zeilen.map((zeile, i) => {
    const alt = gespeichert?.[i];
    const altWahl = zeile.optionen.indexOf(alt?.name);
    const wahl = altWahl >= 0 ? altWahl : zeile.wahl ?? 0;
    const minimum = zeile.fest ? 1 : 0;
    const saetze = Number.isInteger(alt?.saetze) && alt.saetze >= minimum && alt.saetze <= RICHTWERT
      ? alt.saetze : zeile.saetze;
    const erledigt = Array.from({ length: saetze }, (_, s) => altWahl >= 0 && alt.erledigt?.[s] === true);
    return { name: zeile.optionen[wahl], saetze, erledigt };
  });
}

const namenKopieren = (alt, anzahl) => Array.from({ length: anzahl }, (_, i) =>
  typeof alt?.[i] === "string" ? alt[i].slice(0, 80) : "");

function zustandLesen(q) {
  const reihenfolge = Array.isArray(q?.reihenfolge) ? q.reihenfolge : [];
  return {
    tag: ["A", "B", "C"].includes(q?.tag) ? q.tag : "A",
    einheiten: Object.fromEntries(KRAFTTAGE.map(t => [t, zeilenFormen(t, q?.einheiten?.[t])])),
    plyo: namenKopieren(q?.plyo, 6),
    pool: namenKopieren(q?.pool, 10),
    reihenfolge: [...new Set(reihenfolge.filter(i => Number.isInteger(i) && i >= 0 && i < 10))],
  };
}

let stand = zustandLesen(null);
let vorhandeneClips = new Set();

function sichern() {
  zustand.schreiben(stand).catch(fehler => melden("Speichern fehlgeschlagen: " + fehler.message));
}

// -------------------------------------------------------------- Bausteine

function element(tag, klasse, text) {
  const knoten = document.createElement(tag);
  if (klasse) knoten.className = klasse;
  if (text !== undefined) knoten.textContent = text;
  return knoten;
}

/**
 * Knopf, der den Clip zu einer Übung zeigt oder zuordnet. `name` liefert den
 * aktuellen Übungsnamen — er kann sich ändern, wenn eine andere Übung gewählt wird.
 * `namenSetzen` gibt es nur bei freien Namensfeldern (Plyo, Kettlebell): Ist das
 * Feld leer, schlägt die App den Dateinamen des gewählten Clips als Namen vor.
 */
function clipKnopf(name, namenSetzen = null) {
  const knopf = element("button", "clip");
  knopf.type = "button";
  knopf.dataset.clip = "";
  knopf.clipName = name;
  knopf.namenSetzen = namenSetzen;
  knopf.addEventListener("click", () => clipOeffnen(knopf.clipName(), knopf.namenSetzen));
  clipKnopfZeichnen(knopf);
  return knopf;
}

function clipKnopfZeichnen(knopf) {
  const name = knopf.clipName();
  const da = !!name && vorhandeneClips.has(clipSchluessel(name));
  knopf.textContent = da ? "▶ Clip" : "+ Clip";
  knopf.classList.toggle("da", da);
  knopf.classList.toggle("leer", !da);
  knopf.setAttribute("aria-label", da ? `Clip ansehen: ${name}`
    : name ? `Clip zuordnen: ${name}` : "Clip ansehen und seinen Namen übernehmen");
}

/** „Poly Twin Hop.mp4“ → „Poly Twin Hop“: Endung weg, Leerzeichen vereinheitlicht. */
const nameAusDatei = dateiname => String(dateiname ?? "")
  .replace(/\.[^.]+$/, "").replace(/\s+/g, " ").trim().slice(0, 80);

const alleClipKnoepfeZeichnen = () =>
  document.querySelectorAll("button[data-clip]").forEach(clipKnopfZeichnen);

// ------------------------------------------------------------ Krafttage

function summenZeigen() {
  const zeilen = stand.einheiten[stand.tag];
  const geplant = zeilen.reduce((s, z) => s + z.saetze, 0);
  const erledigt = zeilen.reduce((s, z) => s + z.erledigt.filter(Boolean).length, 0);
  $("satzsumme").textContent = `${geplant} Arbeitssätze geplant`;
  $("erledigt").textContent = `Richtwert ${RICHTWERT} · ${erledigt} abgehakt`;
  $("fortschritt").max = Math.max(1, geplant);
  $("fortschritt").value = erledigt;
}

function kraftZeichnen() {
  const tag = stand.tag;
  $("schwerpunkt").textContent = PLAN[tag].titel;
  $("uebungen").replaceChildren(...PLAN[tag].zeilen.map((zeile, i) => {
    const eintrag = stand.einheiten[tag][i];
    const reihe = element("div", "uebungszeile");

    const gruppe = element("div", "gruppenname");
    gruppe.append(element("strong", "", zeile.gruppe));
    if (zeile.haupt) gruppe.append(element("span", "rollenname",
      zeile.fest ? "Gesetzt · ca. 6 Wdh." : "Hauptübung · ca. 6 Wdh."));

    const uebung = element("div", "uebungsname");
    const knopf = clipKnopf(() => eintrag.name);

    const satzFeld = element("label", "satzfeld");
    const anzahl = element("input");
    anzahl.type = "number";
    anzahl.min = zeile.fest ? 1 : 0;
    anzahl.max = RICHTWERT;
    anzahl.step = 1;
    anzahl.inputMode = "numeric";
    anzahl.value = eintrag.saetze;
    anzahl.setAttribute("aria-label", `Arbeitssätze für ${zeile.gruppe}`);
    satzFeld.append(element("span", "", "Sätze"), anzahl);

    const haken = element("div", "satzgruppe");
    haken.setAttribute("role", "group");
    haken.setAttribute("aria-label", `Sätze abhaken · ${zeile.gruppe}`);
    const hakenZeichnen = () => {
      haken.replaceChildren(...eintrag.erledigt.map((fertig, s) => {
        const b = element("button", "", fertig ? "✓" : String(s + 1));
        b.type = "button";
        b.setAttribute("aria-label", `${eintrag.name}, Satz ${s + 1}`);
        b.setAttribute("aria-pressed", String(fertig));
        b.addEventListener("click", () => {
          eintrag.erledigt[s] = !eintrag.erledigt[s];
          b.textContent = eintrag.erledigt[s] ? "✓" : String(s + 1);
          b.setAttribute("aria-pressed", String(eintrag.erledigt[s]));
          summenZeigen();
          sichern();
        });
        return b;
      }));
    };

    if (zeile.optionen.length > 1) {
      const auswahl = element("select");
      auswahl.setAttribute("aria-label", `Übung für ${zeile.gruppe}`);
      auswahl.append(...zeile.optionen.map(n => new Option(n, n)));
      auswahl.value = eintrag.name;
      auswahl.addEventListener("change", () => {
        eintrag.name = auswahl.value;
        eintrag.erledigt.fill(false);
        hakenZeichnen();
        clipKnopfZeichnen(knopf);
        summenZeigen();
        sichern();
      });
      uebung.append(auswahl);
    } else {
      uebung.append(element("span", "", eintrag.name));
    }
    uebung.append(knopf);

    anzahl.addEventListener("change", () => {
      const zahl = Number.isFinite(anzahl.valueAsNumber) ? Math.trunc(anzahl.valueAsNumber) : eintrag.saetze;
      eintrag.saetze = Math.max(Number(anzahl.min), Math.min(RICHTWERT, zahl));
      eintrag.erledigt = Array.from({ length: eintrag.saetze }, (_, s) => eintrag.erledigt[s] === true);
      anzahl.value = eintrag.saetze;
      hakenZeichnen();
      summenZeigen();
      sichern();
    });

    hakenZeichnen();
    reihe.append(gruppe, uebung, satzFeld, haken);
    return reihe;
  }));
  summenZeigen();
}

// ------------------------------------------------- Plyo und Kettlebell-Pool

function namensFelder(behaelter, namen, praefix, beiAenderung) {
  behaelter.replaceChildren(...namen.map((name, i) => {
    const beschriftung = element("label");
    const zeile = element("div", "mitclip");
    const feld = element("input");
    feld.type = "text";
    feld.maxLength = 80;
    feld.placeholder = "Übungsname";
    feld.value = name;
    const knopf = clipKnopf(() => namen[i], neuerName => {
      namen[i] = neuerName;
      feld.value = neuerName;
      clipKnopfZeichnen(knopf);
      beiAenderung?.();
      sichern();
    });
    feld.addEventListener("change", () => {
      namen[i] = feld.value.trim();
      feld.value = namen[i];
      clipKnopfZeichnen(knopf);
      beiAenderung?.();
      sichern();
    });
    zeile.append(feld, knopf);
    beschriftung.append(element("span", "", `${praefix} ${i + 1}`), zeile);
    return beschriftung;
  }));
}

function kettlebellZeichnen() {
  const vorher = $("c-wahl").value;
  const nameBei = i => stand.pool[i] || `Kettlebell ${i + 1}`;
  const frei = stand.pool.map((_, i) => i).filter(i => !stand.reihenfolge.includes(i));
  $("c-wahl").replaceChildren(...frei.map(i => new Option(nameBei(i), i)));
  if (frei.some(i => String(i) === vorher)) $("c-wahl").value = vorher;
  $("c-wahl").disabled = $("c-hinzufuegen").disabled = frei.length === 0;
  if (!frei.length) $("c-wahl").append(new Option("Alle Übungen ausgewählt", ""));
  $("c-anzahl").textContent = stand.reihenfolge.length === 1
    ? "1 Übung gewählt" : `${stand.reihenfolge.length} Übungen gewählt`;
  $("c-leer").hidden = stand.reihenfolge.length > 0;
  $("c-liste").replaceChildren(...stand.reihenfolge.map(i => {
    const punkt = element("li");
    const zeile = element("div");
    const weg = element("button", "", "Entfernen");
    weg.type = "button";
    weg.setAttribute("aria-label", `${nameBei(i)} entfernen`);
    weg.addEventListener("click", () => {
      stand.reihenfolge = stand.reihenfolge.filter(x => x !== i);
      kettlebellZeichnen();
      $("c-wahl").focus();
      sichern();
    });
    zeile.append(element("span", "", nameBei(i)), clipKnopf(() => stand.pool[i], neuerName => {
      stand.pool[i] = neuerName;
      allesZeichnen(); // Pool-Felder und Liste zeigen den neuen Namen
      sichern();
    }), weg);
    punkt.append(zeile);
    return punkt;
  }));
}

// ----------------------------------------------------------------- Ansicht

function tagZeichnen() {
  document.querySelectorAll("[data-tag]").forEach(b =>
    b.setAttribute("aria-pressed", String(b.dataset.tag === stand.tag)));
  $("kraft").hidden = stand.tag === "C";
  $("kettlebell").hidden = !$("kraft").hidden;
  if ($("kraft").hidden) kettlebellZeichnen();
  else kraftZeichnen();
}

function allesZeichnen() {
  namensFelder($("plyo"), stand.plyo, "Plyo");
  namensFelder($("pool"), stand.pool, "Kettlebell", kettlebellZeichnen);
  tagZeichnen();
}

// --------------------------------------------------------------- Clips

let offenerClip = "";       // Name der Übung im Clip-Fenster ("" = freies Feld noch ohne Namen)
let namensZiel = null;      // bei freien Feldern: übernimmt den Namen ins Feld
let vorschauDatei = null;   // gewählte, noch nicht gespeicherte Datei
let clipAdresse = null;     // Blob-URL des laufenden Clips

function clipAnzeigeLeeren() {
  const video = $("clipAnzeige").querySelector("video");
  if (video) { video.pause(); video.removeAttribute("src"); video.load(); }
  if (clipAdresse) { URL.revokeObjectURL(clipAdresse); clipAdresse = null; }
}

function videoZeigen(blob) {
  const video = element("video");
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.controls = true;
  video.autoplay = true;
  clipAdresse = URL.createObjectURL(blob);
  video.src = clipAdresse;
  $("clipAnzeige").replaceChildren(video);
  video.play().catch(() => { /* Autoplay verweigert — Wiedergabe per Steuerleiste */ });
}

/**
 * Drei Zustände: eine gewählte Datei zur Ansicht (noch nicht gespeichert), ein
 * gespeicherter Clip, oder noch gar keiner.
 */
async function clipFensterFuellen() {
  clipAnzeigeLeeren();
  const eintrag = !vorschauDatei && offenerClip ? await clips.holen(offenerClip) : null;
  $("clipTitel").textContent = offenerClip || "Clip ansehen und benennen";
  $("clipEntfernen").hidden = !eintrag;
  $("clipUebernehmen").hidden = !vorschauDatei;
  $("clipBenennen").hidden = !(vorschauDatei && namensZiel);
  $("clipWaehlen").textContent = vorschauDatei || eintrag ? "Anderen Clip wählen" : "Clip wählen";
  $("clipWaehlen").classList.toggle("aktion", !vorschauDatei);

  if (vorschauDatei) {
    videoZeigen(vorschauDatei);
    $("clipInfo").textContent = [vorschauDatei.name, groesseText(vorschauDatei.size),
      "noch nicht gespeichert"].filter(Boolean).join(" · ");
    return;
  }
  if (!eintrag) {
    $("clipAnzeige").replaceChildren(element("div", "kein-clip", namensZiel && !offenerClip
      ? "Wähle eine Videodatei vom Gerät. Du siehst sie hier zuerst an, ihr Dateiname wird als Übungsname vorgeschlagen."
      : "Noch kein Clip. Wähle eine Videodatei vom Gerät — Du siehst sie hier zuerst an und übernimmst sie dann."));
    $("clipInfo").textContent = "";
    return;
  }
  videoZeigen(eintrag.blob);
  $("clipInfo").textContent = [eintrag.dateiname, groesseText(eintrag.groesse), "auf dem Gerät"]
    .filter(Boolean).join(" · ");
}

async function clipOeffnen(name, setzen = null) {
  const sauber = name?.trim() ?? "";
  if (!sauber && !setzen) return melden("Erst einen Übungsnamen eintragen.");
  offenerClip = sauber;
  namensZiel = setzen;
  vorschauDatei = null;
  $("clipFenster").showModal();
  await clipFensterFuellen();
}

function clipSchliessen() {
  clipAnzeigeLeeren();
  if ($("clipFenster").open) $("clipFenster").close();
  offenerClip = "";
  namensZiel = null;
  vorschauDatei = null;
}

/** Gewählte Datei erst zeigen — gespeichert wird sie erst mit „Übernehmen“. */
async function clipAnsehen(datei) {
  if (!datei) return;
  if (datei.type && !datei.type.startsWith("video/")) return melden("Das ist keine Videodatei.");
  vorschauDatei = datei;
  // Ein freies Feld bekommt den Dateinamen als Vorschlag, ein vorhandener Name bleibt stehen.
  if (namensZiel) $("clipName").value = offenerClip || nameAusDatei(datei.name);
  await clipFensterFuellen();
}

async function clipUebernehmen() {
  if (!vorschauDatei) return;
  const name = namensZiel ? $("clipName").value.replace(/\s+/g, " ").trim() : offenerClip;
  if (!name) return melden("Bitte einen Namen eintragen.");
  melden("Clip wird gespeichert …");
  try {
    await clips.speichern(name, vorschauDatei);
    vorhandeneClips = await clips.schluessel();
    if (namensZiel && name !== offenerClip) namensZiel(name);
    offenerClip = name;
    vorschauDatei = null;
    alleClipKnoepfeZeichnen();
    await clipFensterFuellen();
    melden("Clip gespeichert — läuft jetzt auch offline.");
  } catch (fehler) {
    melden("Speichern fehlgeschlagen: " + fehler.message);
  }
}

async function clipEntfernen() {
  if (!offenerClip) return;
  await clips.loeschen(offenerClip);
  vorhandeneClips = await clips.schluessel();
  alleClipKnoepfeZeichnen();
  await clipFensterFuellen();
  melden("Clip entfernt.");
}

// ----------------------------------------------------------- PC-Ordner

let pcAbgleichLaeuft = false;
let naechstePcVerbindungsdatei = null;

function pcClipZuordnen(dateiname) {
  const name = nameAusDatei(dateiname);
  const schluessel = clipSchluessel(name);
  const imPlan = KRAFTNAMEN.find(eintrag => clipSchluessel(eintrag) === schluessel);
  if (imPlan) return { name: imPlan };
  for (const gruppe of ["plyo", "pool"]) {
    const bekannt = stand[gruppe].find(eintrag => clipSchluessel(eintrag) === schluessel);
    if (bekannt) return { name: bekannt, gruppe };
  }
  const praefix = /^(plyo|poly|kettlebell|kb)[ _.-]+(.+)$/i.exec(name);
  if (!praefix) return { name };
  const gruppe = /^(plyo|poly)$/i.test(praefix[1]) ? "plyo" : "pool";
  const bekannt = stand[gruppe].find(eintrag => clipSchluessel(eintrag) === clipSchluessel(praefix[2]));
  return { name: bekannt || name, gruppe };
}

function pcClipInsFreieFeld(gruppe, name) {
  if (!gruppe || $("clipFenster").open) return;
  const namen = stand[gruppe];
  if (namen.some(eintrag => clipSchluessel(eintrag) === clipSchluessel(name))) return;
  const felder = $(gruppe).querySelectorAll("input");
  const frei = namen.findIndex((eintrag, i) => !eintrag && !felder[i].value && felder[i] !== document.activeElement);
  if (frei < 0) return;
  const feld = felder[frei];
  feld.value = name;
  feld.dispatchEvent(new Event("change"));
}

function pcClipListeZeigen(stand) {
  const namen = [...stand.values()].filter(eintrag => eintrag.ordnerId).map(eintrag => eintrag.name);
  const knoepfe = namen.sort((a, b) => a.localeCompare(b, "de")).map(name => {
    const knopf = element("button", "", name);
    knopf.type = "button";
    knopf.addEventListener("click", () => {
      $("pcClipsFenster").close();
      clipOeffnen(name);
    });
    const zeile = element("li");
    zeile.append(knopf);
    return zeile;
  });
  $("pcClipsListe").replaceChildren(...knoepfe);
  return namen.length;
}

async function pcClipsAbgleichen(datei) {
  if (pcAbgleichLaeuft) {
    if (datei) naechstePcVerbindungsdatei = datei;
    return;
  }
  let verbindung = pcClips.verbindung();
  if (!datei && !verbindung) return;
  pcAbgleichLaeuft = true;
  $("pcClipsVerbinden").disabled = $("pcClipsPruefen").disabled = true;
  $("pcClipsStatus").textContent = "PC-Ordner wird geprüft …";
  try {
    let liste;
    if (datei) ({ verbindung, liste } = await pcClips.verbinden(datei));
    else liste = await pcClips.liste(verbindung);
    const uebersicht = await clips.ordnerStand();
    const schonImportiert = new Map([...uebersicht.values()].filter(clip => clip.ordnerId)
      .map(clip => [clip.dateiname, clip]));
    const geprueft = new Set();
    let neu = 0;
    let fehler = 0;
    for (const clip of liste.dateien) {
      const zuordnung = pcClipZuordnen(clip.dateiname);
      const name = schonImportiert.get(clip.dateiname)?.name ?? zuordnung.name;
      const key = clipSchluessel(name);
      if (!key || geprueft.has(key)) continue;
      geprueft.add(key);
      const alt = uebersicht.get(key);
      try {
        if (!alt || (alt.ordnerId && alt.ordnerId !== clip.id)) {
          const datei = await pcClips.holen(verbindung, liste.adresse, clip);
          if (await clips.speichern(name, datei, clip.id)) {
            vorhandeneClips.add(key);
            neu++;
          }
        }
        if (name === zuordnung.name) pcClipInsFreieFeld(zuordnung.gruppe, name);
      } catch {
        fehler++;
      }
    }
    vorhandeneClips = await clips.schluessel();
    alleClipKnoepfeZeichnen();
    const anzahl = pcClipListeZeigen(await clips.ordnerStand());
    $("pcClipsStatus").textContent = fehler
      ? anzahl + " PC-Clips auf dem Gerät. " + fehler + " konnten noch nicht geladen werden."
      : anzahl + " PC-Clips auf dem Gerät.";
    if (neu) melden(neu === 1 ? "1 PC-Clip übernommen." : neu + " PC-Clips übernommen.");
  } catch (fehler) {
    $("pcClipsStatus").textContent = fehler.message;
  } finally {
    pcAbgleichLaeuft = false;
    $("pcClipsPruefen").hidden = !verbindung;
    $("pcClipsVerbinden").disabled = $("pcClipsPruefen").disabled = false;
    if (naechstePcVerbindungsdatei) {
      const datei = naechstePcVerbindungsdatei;
      naechstePcVerbindungsdatei = null;
      pcClipsAbgleichen(datei);
    }
  }
}

function pcClipsEinrichten() {
  if (!pcClips.verfuegbar) return;
  $("pcClipsOeffnen").hidden = false;
  $("pcClipsPruefen").hidden = !pcClips.verbindung();
  $("pcClipsOeffnen").addEventListener("click", () => {
    $("pcClipsFenster").showModal();
    clips.ordnerStand().then(pcClipListeZeigen).catch(fehler => melden(fehler.message));
  });
  $("pcClipsVerbinden").addEventListener("click", () => $("pcClipsDatei").click());
  $("pcClipsPruefen").addEventListener("click", () => pcClipsAbgleichen());
  $("pcClipsDatei").addEventListener("change", ev => {
    const datei = ev.target.files[0];
    ev.target.value = "";
    if (datei) pcClipsAbgleichen(datei);
  });
  const wennSichtbar = () => { if (!document.hidden) pcClipsAbgleichen(); };
  document.addEventListener("visibilitychange", wennSichtbar);
  setInterval(wennSichtbar, 60000);
  wennSichtbar();
}

// ----------------------------------------------------------------- Meldung

let meldungsUhr = null;
function melden(text) {
  $("meldung").textContent = text;
  $("meldung").classList.add("an");
  clearTimeout(meldungsUhr);
  meldungsUhr = setTimeout(() => $("meldung").classList.remove("an"), 2600);
}

function hinweisZeigen(text, knopfText, beiKlick) {
  const el = $("hinweis");
  el.replaceChildren(element("div", "", text));
  if (knopfText) {
    const b = element("button", "aktion", knopfText);
    b.type = "button";
    b.addEventListener("click", beiKlick);
    el.append(b);
  }
  el.hidden = false;
}

// ------------------------------------------------------------ Verdrahtung

document.querySelectorAll("[data-tag]").forEach(b => b.addEventListener("click", () => {
  if (stand.tag === b.dataset.tag) return;
  stand.tag = b.dataset.tag;
  tagZeichnen();
  sichern();
}));

$("btnZuruecksetzen").addEventListener("click", () => {
  for (const z of stand.einheiten[stand.tag]) z.erledigt.fill(false);
  kraftZeichnen();
  sichern();
  melden("Häkchen zurückgesetzt.");
});

$("c-hinzufuegen").addEventListener("click", () => {
  if ($("c-wahl").disabled) return;
  stand.reihenfolge.push(Number($("c-wahl").value));
  kettlebellZeichnen();
  sichern();
});

$("clipZu").addEventListener("click", clipSchliessen);
$("clipFenster").addEventListener("close", clipSchliessen);
$("clipWaehlen").addEventListener("click", () => $("clipDatei").click());
$("clipEntfernen").addEventListener("click", clipEntfernen);
$("clipDatei").addEventListener("change", ev => {
  const datei = ev.target.files[0];
  ev.target.value = ""; // sonst löst dieselbe Datei beim zweiten Mal kein change aus
  clipAnsehen(datei);
});
$("clipUebernehmen").addEventListener("click", clipUebernehmen);
$("clipName").addEventListener("keydown", ev => {
  if (ev.key === "Enter") { ev.preventDefault(); clipUebernehmen(); }
});

serviceWorkerAnmelden({
  beiUpdate: uebernehmen => hinweisZeigen("Neue Fassung verfügbar.", "Jetzt aktualisieren", uebernehmen),
});
if (!inAndroidApp()) dauerhaftSpeichern().catch(() => {});

(async () => {
  allesZeichnen(); // sofort etwas zeigen, auch wenn die Datenbank noch lädt
  stand = zustandLesen(await zustand.lesen());
  vorhandeneClips = await clips.schluessel();
  allesZeichnen();
  pcClipsEinrichten();
})().catch(fehler => {
  hinweisZeigen(`Speicher nicht verfügbar: ${fehler.message}. Gewähltes wird nicht gesichert.`);
});
