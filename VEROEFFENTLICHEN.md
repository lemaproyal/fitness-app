# Die App aufs Handy bringen

Ohne Play Store, ohne Android Studio. Der Weg führt über GitHub Pages:
Dateien hochladen, Adresse am Handy öffnen, zum Startbildschirm hinzufügen.

Besser ist inzwischen die Android-App (APK) aus `APK.md`: Sie lädt dieselbe Seite,
hält die Daten aber im eigenen Speicher der App, wo „Browserdaten löschen“ in
Chrome sie nicht erreicht. Das Hochladen hier bleibt trotzdem nötig, denn die
APK holt ihren Programmcode von GitHub Pages.

## Warum überhaupt hochladen?

Damit die App offline im Gym läuft, braucht sie einen Service Worker. Den lässt
Chrome nur über **https** oder **localhost** zu — über die WLAN-Adresse deines
Rechners (`http://192.168.…`) verweigert er ihn. GitHub Pages liefert https
kostenlos.

Nach der Installation ist die App vollständig auf dem Handy. Der Server wird
danach nur noch für Aktualisierungen gebraucht.

## Was hochgeladen wird

```
index.html
manifest.webmanifest
sw.js
.nojekyll
src/          (alle .js-Dateien)
icons/        (alle .png-Dateien)
```

Genau diese Liste stellt `node werkzeuge/paket-bauen.js` im Ordner
`veroeffentlichen/` zusammen — von Hand zusammensuchen muss man sie nicht.

**Nicht** nötig: `server.js`, `Fitness starten.bat`, `werkzeuge/`, `.claude/`. Die stören nicht, gehören aber nicht zur App.

Deine Auswahl, Häkchen und Clips werden **nicht** hochgeladen — die liegen in
der Datenbank der App, also auf dem jeweiligen Gerät. Stand 28.11.2026 (Fit mit 90, `v18`):
Seit dem Umstieg auf Git wird `main` gepusht statt im Browser hochgeladen.

## Einmalige Einrichtung

1. Konto auf [github.com](https://github.com) anlegen, falls noch keins da ist.
2. **New repository** → Name z. B. `fitness` → **Public** → *Create*.
   (Im kostenlosen Tarif muss das Repository öffentlich sein, damit Pages
   funktioniert. Hochgeladen wird nur Programmcode.)
3. Im leeren Repository auf **uploading an existing file** klicken und die oben
   genannten Dateien und Ordner ins Browserfenster ziehen. Ordnerstruktur bleibt
   erhalten. Unten **Commit changes**.
4. **Settings → Pages** → unter *Source* „Deploy from a branch", Branch `main`,
   Ordner `/ (root)` → *Save*.
5. Ein bis zwei Minuten warten. Oben auf derselben Seite erscheint die Adresse:
   `https://DEINNAME.github.io/fitness/`

## Auf dem Handy installieren

1. Adresse in **Chrome** öffnen.
2. Menü (drei Punkte) → **Zum Startbildschirm hinzufügen** oder **App installieren**.
3. Symbol erscheint auf dem Startbildschirm, die App startet im Vollbild.
4. Einmal die App öffnen, solange noch Internet da ist — dann legt der Service
   Worker alles ab. Danach läuft sie ohne Netz.

Die Clips liegen als Datei in der App und laufen ebenfalls offline.

## Aktualisieren

1. Geänderte Dateien im Repository ersetzen (erneut hochladen oder direkt im
   Browser bearbeiten).
2. **Wichtig:** In `sw.js` die Zeile `const VERSION = "v1";` hochzählen —
   `"v2"`, `"v3"` und so weiter.

   Ohne das behalten bereits installierte Geräte den alten Stand, weil der
   Service Worker seine gespeicherte Fassung bevorzugt.
3. Die App über die bisherige Adresse oder auf dem Handy öffnen. Seit `v23`
   (28.12.2026) lädt sie nach einem vollständigen Update automatisch neu.
   Eine noch geöffnete ältere Fassung bei Bedarf einmal neu öffnen.
   Die letzte vollständige Fassung bleibt auch bei einem abgebrochenen Download
   offline nutzbar.

## Daten zwischen Geräten

Stand 27.12.2026 (`v21`). Die Datenbank liegt pro Gerät und Adresse getrennt.
Nur die aktualisierte APK und die lokale PC-Seite gleichen den Trainingsplan
über den [Heimnetz-Dienst](PROJEKT.md#trainingsstand-im-heimnetz-abgleichen)
ab. GitHub Pages erhält nur den Programmcode. Die Android-Brücke muss als
APK-Update über die bestehende Installation kommen, siehe [APK.md](APK.md).

## Vor dem Hochladen prüfen

```
node werkzeuge/pwa-pruefen.js
```

Prüft Manifest, Symbole und ob jede vom Service Worker vorgemerkte Datei
tatsächlich existiert. Nach jeder Änderung an der Dateiliste sinnvoll.
