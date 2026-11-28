/**
 * Fit mit 90 — Trainingsplan A/B/C mit Übungsclips.
 *
 * Plan und Übungspools stehen hier im Code (Stand 28.11.2026, festgelegt am
 * 26.11.2026, Schlitten schieben ergänzt am 28.11.2026). Gespeichert wird nur,
 * was gewählt und abgehakt wird, dazu je Übung ein Clip — alles auf dem Gerät.
 */

import { zustand, clips, clipSchluessel, groesseText } from "./speicher.js";
import { serviceWorkerAnmelden, dauerhaftSpeichern, inAndroidApp } from "./dienst.js";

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
 */
function clipKnopf(name) {
  const knopf = element("button", "clip");
  knopf.type = "button";
  knopf.dataset.clip = "";
  knopf.clipName = name;
  knopf.addEventListener("click", () => clipOeffnen(knopf.clipName()));
  clipKnopfZeichnen(knopf);
  return knopf;
}

function clipKnopfZeichnen(knopf) {
  const name = knopf.clipName();
  const da = !!name && vorhandeneClips.has(clipSchluessel(name));
  knopf.textContent = da ? "▶ Clip" : "+ Clip";
  knopf.classList.toggle("da", da);
  knopf.classList.toggle("leer", !da);
  knopf.setAttribute("aria-label", da ? `Clip ansehen: ${name}` : `Clip zuordnen: ${name || "Übung ohne Namen"}`);
}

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
    const knopf = clipKnopf(() => namen[i]);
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
    zeile.append(element("span", "", nameBei(i)), clipKnopf(() => stand.pool[i]), weg);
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

let offenerClip = null;     // Name der Übung im Clip-Fenster
let clipAdresse = null;     // Blob-URL des laufenden Clips

function clipAnzeigeLeeren() {
  const video = $("clipAnzeige").querySelector("video");
  if (video) { video.pause(); video.removeAttribute("src"); video.load(); }
  if (clipAdresse) { URL.revokeObjectURL(clipAdresse); clipAdresse = null; }
}

async function clipFensterFuellen() {
  clipAnzeigeLeeren();
  const eintrag = await clips.holen(offenerClip);
  $("clipTitel").textContent = offenerClip;
  $("clipEntfernen").hidden = !eintrag;
  $("clipWaehlen").textContent = eintrag ? "Anderen Clip wählen" : "Clip wählen";

  if (!eintrag) {
    $("clipAnzeige").replaceChildren(element("div", "kein-clip",
      "Noch kein Clip. Wähle eine Videodatei vom Gerät — sie wird in die App kopiert und läuft danach auch ohne Internet."));
    $("clipInfo").textContent = "";
    return;
  }

  const video = element("video");
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.controls = true;
  video.autoplay = true;
  clipAdresse = URL.createObjectURL(eintrag.blob);
  video.src = clipAdresse;
  $("clipAnzeige").replaceChildren(video);
  video.play().catch(() => { /* Autoplay verweigert — Wiedergabe per Steuerleiste */ });
  $("clipInfo").textContent = [eintrag.dateiname, groesseText(eintrag.groesse), "auf dem Gerät"]
    .filter(Boolean).join(" · ");
}

async function clipOeffnen(name) {
  if (!name?.trim()) return melden("Erst einen Übungsnamen eintragen.");
  offenerClip = name.trim();
  $("clipFenster").showModal();
  await clipFensterFuellen();
}

function clipSchliessen() {
  clipAnzeigeLeeren();
  if ($("clipFenster").open) $("clipFenster").close();
  offenerClip = null;
}

async function clipUebernehmen(datei) {
  if (!datei || !offenerClip) return;
  if (datei.type && !datei.type.startsWith("video/")) {
    return melden("Das ist keine Videodatei.");
  }
  melden("Clip wird gespeichert …");
  try {
    await clips.speichern(offenerClip, datei);
    vorhandeneClips = await clips.schluessel();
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
  clipUebernehmen(datei);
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
})().catch(fehler => {
  hinweisZeigen(`Speicher nicht verfügbar: ${fehler.message}. Gewähltes wird nicht gesichert.`);
});
