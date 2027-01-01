/**
 * Fit mit 90 — Trainingsplan A/B/C mit Übungsclips.
 *
 * Der Trainingsplan liegt in plan.js. Die App bleibt offline verwendbar.
 * Ein gekoppeltes Handy kann seinen Plan mit dem lokalen PC abgleichen.
 */

import { zustand, clips, clipSchluessel, groesseText } from "./speicher.js";
import { serviceWorkerAnmelden, dauerhaftSpeichern, inAndroidApp } from "./dienst.js";
import { pcClips as handy } from "./clip-ordner.js";
import { amPC, heimnetzEinrichten, lokaleClips } from "./heimnetz.js";
import {
  PLAN, RICHTWERT, KRAFTNAMEN, AUSDAUERTAGE, FARMERS_WALK, MAX_GEWICHT, KURZINFO_LAENGE,
  kurzinfoLesen, zustandLesen, istPlan, trainingsplan,
} from "./plan.js";

const $ = id => document.getElementById(id);

const pcClips = amPC ? lokaleClips : handy;
let heimnetz;
let stand = zustandLesen(null);
let vorhandeneClips = new Set();

function sichern() {
  if (heimnetz) return heimnetz.geaendert();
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
 * `namenSetzen` gibt es nur bei freien Namensfeldern (Plyo, Kettlebell, Ausdauer). Ist das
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

// --------------------------------------------------- Gewicht und Kurzinfo

const kgFormat = new Intl.NumberFormat("de-DE", { useGrouping: false, maximumFractionDigits: 2 });

function werteKnopfZeichnen(knopf) {
  const werte = stand.trainingswerte[knopf.dataset.wertSchluessel];
  const kg = werte?.gewicht == null ? "" : kgFormat.format(werte.gewicht) + " kg";
  const text = [kg, werte?.kurzinfo].filter(Boolean).join(" · ");
  knopf.textContent = text || "Gewicht & Kurzinfo";
  knopf.classList.toggle("belegt", !!text);
  knopf.setAttribute("aria-description", text);
}

function werteKnopf(schluessel, name) {
  const knopf = element("button", "trainingswerte");
  knopf.type = "button";
  knopf.dataset.wertSchluessel = schluessel;
  knopf.setAttribute("aria-label", "Gewicht & Kurzinfo für " + name);
  knopf.setAttribute("aria-haspopup", "dialog");
  knopf.addEventListener("click", () => werteOeffnen(schluessel, name));
  werteKnopfZeichnen(knopf);
  return knopf;
}

function werteOeffnen(schluessel, name) {
  const fenster = $("werteFenster");
  const kg = $("werteGewicht");
  const info = $("werteKurzinfo");
  const vorher = stand.trainingswerte[schluessel];
  $("werteTitel").textContent = name;
  $("werteFehler").hidden = true;
  kg.setCustomValidity("");
  kg.value = vorher?.gewicht == null ? "" : kgFormat.format(vorher.gewicht);
  info.maxLength = KURZINFO_LAENGE;
  info.value = vorher?.kurzinfo ?? "";
  $("werteFormular").onsubmit = async ev => {
    ev.preventDefault();
    if ($("werteSpeichern").disabled) return;
    const text = kg.value.trim();
    const gewicht = text ? Number(text.replace(",", ".")) : null;
    if (text && (!/^(?:\d+(?:[.,]\d{0,2})?|[.,]\d{1,2})$/.test(text) || gewicht > MAX_GEWICHT)) {
      kg.setCustomValidity("Bitte ein Gewicht zwischen 0 und " + kgFormat.format(MAX_GEWICHT) +
        " kg mit höchstens zwei Nachkommastellen eintragen.");
      kg.reportValidity();
      return;
    }
    const kurzinfo = kurzinfoLesen(info.value).trim();
    if (gewicht === null && !kurzinfo) delete stand.trainingswerte[schluessel];
    else stand.trainingswerte[schluessel] = { gewicht, kurzinfo };
    $("werteSpeichern").disabled = $("werteAbbrechen").disabled = true;
    try {
      sichern();
      await zustand.letzteSicherung;
      for (const knopf of document.querySelectorAll("button.trainingswerte")) {
        if (knopf.dataset.wertSchluessel === schluessel) werteKnopfZeichnen(knopf);
      }
      fenster.close();
    } catch {
      if (vorher) stand.trainingswerte[schluessel] = vorher;
      else delete stand.trainingswerte[schluessel];
      $("werteFehler").textContent = "Speichern fehlgeschlagen. Bitte erneut versuchen.";
      $("werteFehler").hidden = false;
    } finally {
      $("werteSpeichern").disabled = $("werteAbbrechen").disabled = false;
    }
  };
  fenster.showModal();
  kg.select();
}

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
    const trainingswerte = () => werteKnopf("kraft:" + eintrag.name, eintrag.name);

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
        reihe.querySelector(".trainingswerte").replaceWith(trainingswerte());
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
    reihe.append(gruppe, uebung, satzFeld, haken, trainingswerte());
    return reihe;
  }));
  summenZeigen();
}

// ------------------------------------------------- Freie Übungsnamen

function namensFelder(behaelter, namen, praefix, beiAenderung, pruefen) {
  behaelter.replaceChildren(...namen.map((name, i) => {
    const beschriftung = element("label");
    const zeile = element("div", "mitclip");
    const feld = element("input");
    feld.type = "text";
    feld.maxLength = 80;
    feld.placeholder = "Übungsname";
    feld.value = name;
    function uebernehmen(neuerName) {
      const hinweis = pruefen?.(i, neuerName);
      if (hinweis) {
        feld.value = namen[i];
        return melden(hinweis);
      }
      namen[i] = neuerName;
      feld.value = neuerName;
      clipKnopfZeichnen(knopf);
      beiAenderung?.(i, neuerName);
      sichern();
    }
    const knopf = clipKnopf(() => namen[i], uebernehmen);
    feld.addEventListener("change", () => uebernehmen(feld.value.trim()));
    zeile.append(feld, knopf);
    beschriftung.append(element("span", "", `${praefix} ${i + 1}`), zeile);
    return beschriftung;
  }));
}

// -------------------------------------------------------------- Ausdauer

function ausdauerPoolZeichnen() {
  const { ausdauer } = stand;
  namensFelder($("ausdauer-pool"), ausdauer.pool, "Ausdauer", (index, name) => {
    if (!name) delete stand.trainingswerte["ausdauer:" + index];
    ausdauerZeichnen();
  }, (index, name) => {
    if (name && ausdauer.pool.some((n, i) => i !== index && clipSchluessel(n) === clipSchluessel(name))) {
      return "Diese Übung steht schon im Ausdauer-Pool.";
    }
    const tage = AUSDAUERTAGE.filter(tag => ausdauer[tag].some(e => e.index === index));
    if (!name && tage.length) return "Entferne die Übung zuerst aus " + new Intl.ListFormat("de").format(tage) + ".";
  });
}

function ausdauerHinzufuegen(vorschlag) {
  const feld = $("ausdauer-wahl");
  const name = vorschlag ?? feld.value.trim();
  if (!name) return feld.focus();
  const { pool } = stand.ausdauer;
  const heute = stand.ausdauer[stand.tag];
  let index = pool.findIndex(n => clipSchluessel(n) === clipSchluessel(name));
  if (index === -1) {
    index = pool.indexOf("");
    if (index === -1) return melden("Alle Plätze belegt. Bearbeite den Ausdauer-Pool.");
    pool[index] = name;
    ausdauerPoolZeichnen();
  }
  const vorhanden = heute.findIndex(e => e.index === index);
  if (vorhanden === -1) {
    heute.push({ index, minuten: null, erledigt: false });
    ausdauerZeichnen();
    sichern();
  }
  if (!vorschlag) feld.value = "";
  $("ausdauer-liste").querySelectorAll("input").item(vorhanden < 0 ? heute.length - 1 : vorhanden).focus();
}

function ausdauerStandZeigen() {
  const heute = stand.ausdauer[stand.tag];
  const minuten = heute.reduce((summe, e) => summe + (e.minuten ?? 0), 0);
  const anzahl = heute.filter(e => e.erledigt).length;
  $("ausdauer-stand").textContent = heute.length
    ? (minuten ? minuten + " Min. · " : "") + anzahl + " von " + heute.length + " abgehakt"
    : stand.tag === "C" ? "Übung auswählen" : "20–30 Min. zum Schluss";
  $("c-zuruecksetzen").hidden = stand.tag !== "C" || !anzahl;
}

function ausdauerZeichnen() {
  const { ausdauer, tag } = stand;
  const heute = ausdauer[tag];
  $("farmers-walk").hidden = tag !== "C" || heute.some(e =>
    clipSchluessel(ausdauer.pool[e.index]) === clipSchluessel(FARMERS_WALK));
  const frei = ausdauer.pool.filter((name, i) => name && !heute.some(e => e.index === i));
  $("ausdauer-optionen").replaceChildren(...frei.map(name => new Option(name, name)));
  $("ausdauer-liste").replaceChildren(...heute.map(eintrag => {
    const punkt = element("li");
    const name = ausdauer.pool[eintrag.index];
    const titel = element("div", "ausdauer-name");
    titel.append(element("strong", "", name), clipKnopf(() => name));
    const dauer = element("label", "minuten");
    const feld = element("input");
    feld.type = "number";
    feld.min = 1;
    feld.max = 999;
    feld.inputMode = "numeric";
    feld.value = eintrag.minuten ?? "";
    feld.setAttribute("aria-label", "Minuten für " + name);
    feld.addEventListener("input", () => {
      if (!feld.validity.valid) return;
      eintrag.minuten = feld.value === "" ? null : feld.valueAsNumber;
      ausdauerStandZeigen();
      sichern();
    });
    feld.addEventListener("blur", () => {
      if (feld.validity.valid) return;
      feld.value = eintrag.minuten ?? "";
      melden("Bitte ganze Minuten von 1 bis 999 eintragen.");
    });
    dauer.append(feld, "Min.");
    const haken = element("button", "erledigen");
    haken.type = "button";
    haken.setAttribute("aria-label", name + " abhaken");
    function hakenZeichnen() {
      haken.textContent = eintrag.erledigt ? "✓ Erledigt" : "Abhaken";
      haken.setAttribute("aria-pressed", String(eintrag.erledigt));
    }
    hakenZeichnen();
    haken.addEventListener("click", () => {
      eintrag.erledigt = !eintrag.erledigt;
      hakenZeichnen();
      ausdauerStandZeigen();
      sichern();
    });
    const weg = element("button", "", "Entfernen");
    weg.type = "button";
    weg.setAttribute("aria-label", name + " aus " + tag + " entfernen");
    weg.addEventListener("click", () => {
      ausdauer[tag] = heute.filter(e => e !== eintrag);
      ausdauerZeichnen();
      $("ausdauer-wahl").focus();
      sichern();
    });
    punkt.append(titel, dauer, haken, weg, werteKnopf("ausdauer:" + eintrag.index, name));
    return punkt;
  }));
  ausdauerStandZeigen();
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
    punkt.append(zeile, werteKnopf("kb:" + i, nameBei(i)));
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
  ausdauerZeichnen();
}

function allesZeichnen() {
  namensFelder($("plyo"), stand.plyo, "Plyo");
  namensFelder($("pool"), stand.pool, "Kettlebell", kettlebellZeichnen);
  ausdauerPoolZeichnen();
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
      amPC ? "Erst beim Übernehmen für das gekoppelte Handy bereitstellen" : "noch nicht gespeichert"].filter(Boolean).join(" · ");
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
  if (amPC) $("clipInfo").textContent += " · Entfernen am PC lässt die Kopie auf dem Handy bestehen.";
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

function clipAktionSperren(gesperrt) {
  for (const id of ["clipUebernehmen", "clipWaehlen", "clipName", "clipZu", "clipEntfernen"]) {
    $(id).disabled = gesperrt;
  }
}

async function clipUebernehmen() {
  if (!vorschauDatei || $("clipUebernehmen").disabled) return;
  const name = namensZiel ? $("clipName").value.replace(/\s+/g, " ").trim() : offenerClip;
  if (!name) {
    $("clipInfo").textContent = "Bitte einen Namen eintragen.";
    return $("clipName").focus();
  }
  const datei = vorschauDatei;
  clipAktionSperren(true);
  $("clipInfo").textContent = "Clip wird gespeichert …";
  let kopie;
  try {
    if (amPC) kopie = await lokaleClips.uebernehmen(name, datei);
    await clips.speichern(name, datei);
    vorhandeneClips = await clips.schluessel();
    if (namensZiel && name !== offenerClip) namensZiel(name);
    offenerClip = name;
    vorschauDatei = null;
    alleClipKnoepfeZeichnen();
    await clipFensterFuellen();
    if (kopie) {
      $("clipInfo").textContent += kopie.automatisch
        ? " · Für den automatischen Handy-Abgleich bereit."
        : " · Am PC gespeichert. Zum Übertragen „Clips aufs Handy“ starten.";
    } else melden("Clip gespeichert — läuft jetzt auch offline.");
  } catch (fehler) {
    $("clipInfo").textContent = (kopie ? "Kopie am PC gespeichert. Browserfehler: " : "Speichern fehlgeschlagen: ") + fehler.message;
  } finally {
    clipAktionSperren(false);
  }
}

async function clipEntfernen() {
  if (!offenerClip) return;
  clipAktionSperren(true);
  try {
    if (amPC) await lokaleClips.entfernen(offenerClip);
    await clips.loeschen(offenerClip);
    vorhandeneClips = await clips.schluessel();
    alleClipKnoepfeZeichnen();
    await clipFensterFuellen();
    melden("Clip entfernt.");
  } catch (fehler) {
    $("clipInfo").textContent = "Entfernen fehlgeschlagen: " + fehler.message;
  } finally {
    clipAktionSperren(false);
  }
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
        // Der Trainingsabgleich darf die Auswahl nie aus Dateinamen rekonstruieren.
        if (!amPC && !clip.nurClips && name === zuordnung.name) pcClipInsFreieFeld(zuordnung.gruppe, name);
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
    if (datei) heimnetz?.automatisch();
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
  $("pcClipsVerbinden").hidden = amPC;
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

function hinweisZeigen(text) {
  const el = $("hinweis");
  el.textContent = text;
  el.hidden = false;
}

// ------------------------------------------------------------ Verdrahtung

$("werteGewicht").addEventListener("input", ev => ev.target.setCustomValidity(""));
$("werteAbbrechen").addEventListener("click", () => $("werteFenster").close());
$("werteFenster").addEventListener("cancel", ev => {
  if ($("werteSpeichern").disabled) ev.preventDefault();
});

document.querySelectorAll("[data-tag]").forEach(b => b.addEventListener("click", () => {
  if (stand.tag === b.dataset.tag) return;
  $("ausdauer-wahl").value = "";
  stand.tag = b.dataset.tag;
  tagZeichnen();
  sichern();
}));

function hakenZuruecksetzen() {
  for (const z of stand.einheiten[stand.tag] ?? []) z.erledigt.fill(false);
  for (const e of stand.ausdauer[stand.tag]) e.erledigt = false;
  tagZeichnen();
  sichern();
  melden("Häkchen zurückgesetzt.");
}

$("btnZuruecksetzen").addEventListener("click", hakenZuruecksetzen);
$("c-zuruecksetzen").addEventListener("click", hakenZuruecksetzen);
$("farmers-walk").addEventListener("click", () => ausdauerHinzufuegen(FARMERS_WALK));
$("ausdauer-hinzufuegen").addEventListener("click", () => ausdauerHinzufuegen());
$("ausdauer-wahl").addEventListener("keydown", ev => {
  if (ev.key === "Enter" && !ev.isComposing) ausdauerHinzufuegen();
});

$("c-hinzufuegen").addEventListener("click", () => {
  if ($("c-wahl").disabled) return;
  stand.reihenfolge.push(Number($("c-wahl").value));
  kettlebellZeichnen();
  sichern();
});

$("clipZu").addEventListener("click", clipSchliessen);
$("clipFenster").addEventListener("cancel", ev => {
  if ($("clipUebernehmen").disabled) ev.preventDefault();
});
$("clipFenster").addEventListener("close", () => {
  clipSchliessen();
  if (amPC) heimnetz?.automatisch();
});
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

if (!amPC) serviceWorkerAnmelden();
if (!inAndroidApp()) dauerhaftSpeichern().catch(() => {});

async function starten() {
  const daten = await zustand.laden();
  const mitAbgleich = amPC || handy.abgleichMoeglich;
  if (mitAbgleich && daten && (!daten.wert || !istPlan(trainingsplan(daten.wert)))) {
    throw new Error("Unbekannter Trainingsstand. Die gespeicherten Daten bleiben unverändert.");
  }
  stand = zustandLesen(daten?.wert);
  vorhandeneClips = await clips.schluessel();
  allesZeichnen();
  function bereit() {
    if (!$("training").hidden) return;
    $("training").hidden = false;
    pcClipsEinrichten();
  }
  if (mitAbgleich) {
    heimnetz = heimnetzEinrichten({
      handy, daten, lesen: () => stand, bereit,
      speichern: basis => zustand.schreiben(stand, basis),
      anwenden(plan) {
        stand = zustandLesen({ tag: stand.tag, ...plan });
        allesZeichnen();
      },
    });
  } else if (inAndroidApp()) {
    $("heimnetz").hidden = false;
    $("heimStart").hidden = true;
    $("heimStatus").textContent = "Für den Trainingsabgleich die neue APK über die bisherige installieren.";
  } else {
    $("heimInfo").hidden = false;
  }
  if (!amPC) bereit();
}

// Erst gespeicherte Daten laden, dann Eingaben zulassen. Ein weiteres PC-Fenster
// darf keine ältere lokale Kopie über noch nicht abgeglichene Eingaben schreiben.
$("training").hidden = true;
function startfehler(fehler) {
  hinweisZeigen("Start nicht möglich. " + fehler.message + " Bitte App erneut öffnen. Keine Daten löschen.");
}
if (amPC && navigator.locks) {
  navigator.locks.request("fitmit90-pc", { ifAvailable: true }, async sperre => {
    if (!sperre) {
      hinweisZeigen("Das Training ist schon in einem anderen Fenster geöffnet. Schließe es und lade diese Seite neu.");
      return;
    }
    await starten();
    await new Promise(fertig => window.addEventListener("pagehide", fertig, { once: true }));
  }).catch(startfehler);
  window.addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
} else starten().catch(startfehler);
