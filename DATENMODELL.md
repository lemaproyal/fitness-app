# Datenmodell — Fit mit 90

Stand 01.01.2027 (`v26`). Trainingsdaten und Clips liegen je Gerät und Adresse in
IndexedDB unter **`fitmit90`**. Der optionale Abgleich sendet den Trainingsplan an den
gekoppelten PC im Heimnetz. Code in [src/speicher.js](src/speicher.js) und [src/heimnetz.js](src/heimnetz.js).

Die Datenbank `fitness` der alten App (bis `v17`) wird nicht mehr gelesen. Ihre
Beschreibung steht in der Git-Historie bis Commit `1bac4a2`.

## Speicher

| Speicher | Schlüssel | Inhalt |
|---|---|---|
| `zustand` | `id` = `"app"` | `{ id, wert, abgleich? }` mit Auswahl, Häkchen und optionaler Vergleichsbasis |
| `clips` | `schluessel` | Je Übungsname ein Videoclip als Blob |

## `zustand.wert`

```js
{
  tag: "A" | "B" | "C",                 // zuletzt geöffnete Einheit
  einheiten: {
    A: [ { name, saetze, erledigt: [bool, …] }, … ],   // je Planzeile aus PLAN in plan.js
    B: [ … ],
  },
  plyo: [ "", … ],                       // 6 freie Namen
  pool: [ "", … ],                       // 10 Kettlebell-Namen
  reihenfolge: [ 3, 0, … ],              // heutige Kettlebell-Auswahl als Index in pool
  trainingswerte: {                      // nur belegte Einträge
    "kraft:Langhantel-Kniebeuge": { gewicht: 42.5, kurzinfo: "inklusive Stange" },
  },
  ausdauer: {
    pool: [ "", … ],                     // 10 gemeinsame Übungsnamen für A, B und C
    A: [ { index, minuten, erledigt }, … ],
    B: [ { index, minuten, erledigt }, … ],
    C: [ { index, minuten, erledigt }, … ],
  },
}
```

Beim Laden prüft `zustandLesen()` alles gegen den Plan. Unbekannte Übungsnamen oder
Satzzahlen außerhalb von 0–15 (bei der gesetzten Kniebeuge 1–15) fallen auf die
Vorgabe zurück. Ändert sich der Plan im Code, bleibt der gespeicherte Zustand also
lesbar.

Seit `v26` gibt es pro Kraftübungsname (`kraft:<Name>`), Kettlebell-Platz
(`kb:<Index>`) und Ausdauer-Platz (`ausdauer:<Index>`) jeweils ein aktuelles
Gewicht in kg und eine Kurzinfo. Beide sind optional. Ein leeres Gewicht ist
`null`, eine leere Kurzinfo ist `""`. Sind beide leer, entfällt der Eintrag.
Das Gewicht erlaubt 0 bis 9999,99 kg mit höchstens zwei Nachkommastellen, die
Kurzinfo bis zu 120 UTF-16-Codeeinheiten. Beim Laden älterer Pläne startet
`trainingswerte` als leeres Objekt. Beim Abgleich entfällt ein leeres Objekt,
damit alte Vergleichsstände und offene Schreibaufträge gültig bleiben.
Der Abgleich vergleicht Gewicht und Kurzinfo einzeln.

Die Ausdauerlisten enthalten pro Tag jeden benannten Poolplatz höchstens einmal,
in der Reihenfolge der Auswahl. `index` verweist auf Platz 0 bis 9, `minuten` ist
eine ganze Zahl von 1 bis 999 oder `null` für ein leeres Feld. `erledigt` ist
ein einzelner Wahrheitswert. Vor `v22` gespeicherte Pläne ohne `ausdauer` erhalten
beim Laden einen leeren Pool und drei leere Listen. Pläne aus `v22` und `v23`
erhalten für C eine leere Liste. Beim Abgleich entfällt eine leere Liste C.
Ist auch der übrige Ausdauerbereich leer, entfällt `ausdauer` ganz.
So bleiben ältere Vergleichsstände und noch offene Schreibaufträge gültig.
Der Abgleich vergleicht die Übung je Tag einschließlich Dauer und Häkchen.
Bei einer Namensänderung betrachtet er alle drei Tage zusammen mit dem Poolplatz.

## Optionaler Heimnetz-Abgleich

Ältere Datensätze bleiben lesbar. Keine neue Datenbankversion. Für den Abgleich
prüft `istPlan` den vollständigen Stand ohne `tag` und lehnt unbekannte Felder ab.
Mit jedem lokalen Stand wird in derselben Transaktion `abgleich` gespeichert.
Es enthält die letzte gemeinsame Versionskennung `basis`, ihren `stand`, die
PC-Zuordnung `pc` und gegebenenfalls den noch unbestätigten Schreibstand `versuch`
mit seiner eindeutigen Kennung `auftrag`.

Der gekoppelte Android-Client nutzt HTTPS auf Port 5174 mit Zertifikatsprüfung
und Zugangsschlüssel. Die PC-Seite läuft separat auf der Loopback-Adresse
`127.0.0.1:5175` mit Host-, Herkunfts- und Headerprüfung, ohne Service Worker.
`POST /abgleich` verarbeitet höchstens 32 KiB JSON. Anfrage und Antwort enthalten
`{ basis, stand }`. Ein leerer Stand (`null`) fordert nur die aktuelle Fassung an.
Nur das Handy darf die erste Version mit leerer Basis anlegen. Weitere
Schreibvorgänge benötigen die aktuelle Versionskennung. Bei abweichender
Version vergleicht der Client beide Seiten mit der gemeinsamen Basis.
Beim Schreiben übergibt die App zusätzlich `auftrag`. Der PC speichert mit
dem Plan die jeweils zuletzt angenommene Kennung für Handy und Browser.
Die Antwort enthält bei einem Schreibauftrag zusätzlich `bestaetigt`.
Kann die Antwort erst nach einem Abbruch zugestellt werden, verwendet die
App den bestätigten Schreibstand als Vergleichsbasis. Das funktioniert
auch dann, wenn die Gegenseite den Wert inzwischen wieder zurückgesetzt hat.
Die App kombiniert unabhängige Eingaben und zeigt widersprüchliche Änderungen an.
Der Ablauf ist für ein gekoppeltes Handy und ein PC-Browserprofil ausgelegt.

## `clips`

| Feld | Typ | Bedeutung |
|---|---|---|
| `schluessel` | String | Übungsname, getrimmt, Leerzeichen vereinheitlicht, klein geschrieben |
| `name` | String | Übungsname, wie er angezeigt wurde |
| `blob` | Blob | Die Videodatei selbst |
| `typ` | String | MIME-Typ, z. B. `video/mp4` |
| `groesse` | Zahl | Bytes |
| `dateiname` | String | Name der Originaldatei |
| `gespeichertAm` | ISO-Zeit | Zeitpunkt der Zuordnung |
| `ordnerId` | String, optional | Version der aus dem PC-Ordner importierten Datei. Bei einer manuellen Zuordnung fehlt das Feld. |

Die Android-App speichert ihre PC-Verbindungsdaten separat im lokalen Speicher der
WebView. Der PC liefert die Clip-Daten direkt über die gekoppelte HTTPS-Verbindung.

## Am PC übernommene Übungsclips

Nur das lokale Heimnetz-Lesezeichen kann über `POST /uebungsclip` mit
`X-Fit-90`, URL-kodiertem `X-Fit-Name` und dem Video als Anfrageinhalt eine
Kopie für das Handy speichern. Der PC prüft Herkunft, Medientyp und Größe.
Unter `.clip-ordner\uebungsclips\` liegen die privaten Videos mit zufälliger
Versionskennung und eine JSON-Zuordnung je normalisiertem Übungsnamen.
Die Zuordnung enthält `name`, `typ`, `id` und `groesse`. Ein neuer Eintrag
wird erst nach vollständigem Schreiben sichtbar. Die ursprüngliche Videodatei
bleibt unverändert. `DELETE /uebungsclip` entfernt die zugehörige PC-Kopie.

Über die bestehende Clip-Liste wird der Übungsname mit passender Endung angeboten.
Das Handy ab `v24` kann die Datei wie einen Ordnerclip abrufen und automatisch
aktualisieren. Manuelle Zuordnungen auf dem Handy behalten Vorrang. Der
Trainingsplan selbst enthält weiterhin keine Videos.

## Sicherung

Beim Abgleich liegen unter `.clip-ordner` die Dateien `training.json`
(aktuell), `training-erster-stand.json` (erste Handyübernahme) und nach Änderungen
`training-vorher.json` (vorherige Version). Diese privaten Dateien bleiben
außerhalb von Git und enthalten keine Videos. Eine beschädigte aktuelle Datei
stoppt den Abgleich. Bei Problemen den Dienst beenden und zuerst den ganzen
Ordner sichern. Es gibt keinen Datei-Export in der App.
Die Clips lassen sich aus den Originalen in `Clips Exercises\` erneut
automatisch importieren oder manuell zuordnen.

## Schemaänderungen

`DB_VERSION` in `speicher.js` erhöhen und in `onupgradeneeded` neue Speicher anlegen.
Vorhandene Speicher nie löschen, ohne die Daten vorher zu übernehmen.
