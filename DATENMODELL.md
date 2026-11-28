# Datenmodell — Fit mit 90

Stand 28.11.2026 (`v20`). Alle Trainingsdaten und Clips liegen in IndexedDB unter dem Namen **`fitmit90`**,
ausschließlich auf dem Gerät. Nichts wird an einen Server gesendet. Code: [src/speicher.js](src/speicher.js).

Die Datenbank `fitness` der alten App (bis `v17`) wird nicht mehr gelesen. Ihre
Beschreibung steht in der Git-Historie bis Commit `1bac4a2`.

## Speicher

| Speicher | Schlüssel | Inhalt |
|---|---|---|
| `zustand` | `id` = `"app"` | Ein Datensatz `{ id, wert }` mit allem, was gewählt und abgehakt ist |
| `clips` | `schluessel` | Je Übungsname ein Videoclip als Blob |

## `zustand.wert`

```js
{
  tag: "A" | "B" | "C",                 // zuletzt geöffnete Einheit
  einheiten: {
    A: [ { name, saetze, erledigt: [bool, …] }, … ],   // je Planzeile aus PLAN in app.js
    B: [ … ],
  },
  plyo: [ "", … ],                       // 6 freie Namen
  pool: [ "", … ],                       // 10 Kettlebell-Namen
  reihenfolge: [ 3, 0, … ],              // heutige Kettlebell-Auswahl als Index in pool
}
```

Beim Laden prüft `zustandLesen()` alles gegen den Plan. Unbekannte Übungsnamen oder
Satzzahlen außerhalb von 0–15 (bei der gesetzten Kniebeuge 1–15) fallen auf die
Vorgabe zurück. Ändert sich der Plan im Code, bleibt der gespeicherte Zustand also
lesbar.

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

## Sicherung

Es gibt keinen Export (Entscheidung 28.11.2026). Der Zustand ist schnell neu
gesetzt. Die Clips lassen sich aus den Originalen in `Clips Exercises\` erneut
automatisch importieren oder manuell zuordnen.

## Schemaänderungen

`DB_VERSION` in `speicher.js` erhöhen und in `onupgradeneeded` neue Speicher anlegen.
Vorhandene Speicher nie löschen, ohne die Daten vorher zu übernehmen.
