# Die Fitness-App als Android-App (APK)

Die APK zeigt dieselbe App wie die Web-Version, speichert die Daten aber im
**eigenen Speicher der App**. „Browserdaten löschen“ in Chrome erreicht sie
nicht mehr. Weg sind die Daten nur, wenn die App deinstalliert wird oder in den
Android-Einstellungen bei der App „Speicher leeren“ getippt wird.

Den Programmcode holt die APK von GitHub Pages. Seit der Webversion `v23`
(28.12.2026) übernimmt sie veröffentlichte Updates automatisch, sobald die
Dateien vollständig geladen und Eingaben abgeschlossen sind.
Eine neue APK braucht es nur, wenn sich im Ordner `android/` etwas ändert.

**Die App nie deinstallieren** – das löscht ihre Daten. Eine neue APK wird
einfach darüber installiert.

## Einmalig: Signaturschlüssel bei GitHub hinterlegen

Jede APK wird mit einem Schlüssel unterschrieben. Android installiert ein Update
nur, wenn es mit **demselben** Schlüssel unterschrieben ist. Mit einem anderen
Schlüssel ginge es nur über Deinstallieren, und dabei gehen alle Daten verloren.

Der lokale Ordner `Fitness-Signatur` enthält den Schlüssel und das Passwort.
Git ignoriert den gesamten Ordner. **Nie per Zwangsaufnahme, manuellem
Upload oder Projektarchiv veröffentlichen.** Den Ablageort nennt der lokale Projektindex.

1. github.com/lemaproyal/fitness-app → **Settings** → **Secrets and variables**
   → **Actions** → **New repository secret**
2. Name `SIGNATUR_BASE64`, Wert: kompletter Inhalt von `signatur-base64.txt`
3. Noch einmal **New repository secret**: Name `SIGNATUR_PASSWORT`, Wert: Inhalt
   von `passwort.txt`

**Den Ordner `Fitness-Signatur` zusätzlich sichern**, z. B. auf einem USB-Stick.
Geht er verloren, lässt sich die App nicht mehr aktualisieren, ohne sie neu zu
installieren.

## Bevor die APK aufs Handy kommt

1. Die Secrets sind hinterlegt (siehe oben) – am besten **vor** dem Merge.
2. Der Pull Request mit der APK ist gemergt. Dadurch sind auch die angepassten
   Web-Dateien (Stand 28.11.2026: `index.html`, `src/`, `sw.js`) auf GitHub Pages.
3. Unter **Releases** (rechte Spalte auf der Repository-Seite) steht „Fitness-App
   für Android“, und in dessen Beschreibung „Stand: Commit … vom <heutiges Datum>“. Ein grüner Lauf allein reicht nicht – ohne
   Secrets ist er auch grün, veröffentlicht aber nichts. Fehlt das Release:
   **Actions → Android-APK → Run workflow** (Branch `main`).

## Am Handy installieren

1. Fit mit 90 (seit 28.11.2026) hat keinen Export. Clips und Auswahl fangen in einer
   neuen Installation leer an. **Eine bestehende APK nie deinstallieren**, sondern
   die neue darüberlegen. Dann bleiben die Clips erhalten.
2. Am Handy öffnen:
   https://github.com/lemaproyal/fitness-app/releases/download/apk/fitness.apk
3. Die heruntergeladene Datei antippen. Beim ersten Mal fragt Android, ob der
   Browser Apps installieren darf → **Zulassen**. Danach **Installieren**.
   Google Play Protect warnt möglicherweise vor einer unbekannten App → **Trotzdem
   installieren**. Die App stammt von dir selbst.
4. App öffnen. Einzelclips über „+ Clip“ zuordnen oder den
   [automatischen Import vom PC](PROJEKT.md#automatischer-import-vom-pc-im-heimnetz) einrichten.

## Sichern

Seit dem 27.12.2026 benötigt der optionale Trainingsabgleich die neue APK mit
`FitnessHeimnetz`. Sie nutzt die bestehende Kopplung. Nach dem Update einmal
**Handystand übertragen** wählen. Die PC-Kopien sind im [Datenmodell](DATENMODELL.md)
beschrieben. Die vollständige [Bedienung](PROJEKT.md#trainingsstand-im-heimnetz-abgleichen)
führt durch die Ersteinrichtung.

Fit mit 90 hat keinen Export. Als Sicherung dienen die Originalclips
im PC-Ordner. Die alte Exportfunktion der APK-Brücke (`DateiBruecke.java`) bleibt
in der Hülle, wird von der neuen Seite aber nicht genutzt.

## Für Entwickler

- Gebaut und geprüft wird von `.github/workflows/apk.yml`: Test-APK bauen, im
  Android-Emulator prüfen (`android/test/emulator-test.sh`, Screenshots unter
  **Artifacts → test-ergebnis**), dann die signierte APK bauen. Der Test prüft mit
  Fit mit 90 die Clip-Auswahl, den PC-Import und den Trainingsabgleich über eine lokale HTTPS-Testquelle.
- Der Lauf vergleicht den Schlüssel mit `android/signatur-fingerabdruck.txt`. So
  fällt ein falsch hinterlegtes Secret auf, bevor eine unpassende APK erscheint.
- Die Versionsnummer ist die Zahl der Commits und steigt deshalb immer. Die Historie
  von `main` nie umschreiben (kein Force-Push), sonst könnte sie sinken.
