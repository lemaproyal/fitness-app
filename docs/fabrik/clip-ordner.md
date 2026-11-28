# Clip-Ordner für Fit mit 90

Stufe 2 seit 28.11.2026, 23:30 Uhr. Bearbeitungsbeginn 23:29 Uhr (Berlin). Basis `046f0a9`, Branch `codex/feature/clip-ordner`. Der vorhandene Ordner am PC ist die Quelle, PC und Android-Handy dürfen im selben WLAN sein.

## Kriterien

1. Das Handy lässt sich einmalig mit dem PC verbinden. Nur der verbundene Client kann Videos aus `Clips Exercises` abrufen.
2. Beim Öffnen der Android-App und beim Zurückkehren in die App werden neue Clips übernommen. Starten ohne PC klappt mit bereits importierten Dateien.
3. Passende Dateinamen und die vorhandenen Plyo-/KB-Präfixe führen zu den Übungen. Weitere Dateien erscheinen im Clip-Ordner in der App. Vorhandene manuelle Zuordnungen und Trainingsdaten bleiben erhalten.
4. Ein erneuter Abgleich dupliziert nichts. Unvollständige Übertragungen werden beim nächsten Abgleich wiederholt.

## Stationen

- [x] Station. GitHub abgefragt und isolierten Worktree angelegt. Vorher am Stand `046f0a9` im Code geprüft. `index.html` hat nur einen Einzelpicker, `src/app.js` erwartet eine Datei je Übung und speichert erst über „Übernehmen“. Kein PC-Abgleich. Die alte Android-Emulatorprüfung und Pages-Warteschleife referenzieren inzwischen entfernte Seiten.
- [x] Montage. Android-Tests aktualisiert, PC-Bereitstellung und Android-Brücke gebaut, Import und Zuordnung ergänzt. Veröffentlichungspaket v20 lokal erstellt.
- [x] Lokale Qualitätskontrolle. [Prüfskript](beweise/clip-ordner-pruefen.cjs) mit echtem HTTPS und Chrome bei 412 px bestanden. Android-Brücke dabei simuliert. [Ansicht nach dem Import](beweise/clip-ordner-mobil.png).
- [x] Versand. Eine unabhängige Reviewrunde mit gezielter Nachprüfung. Android-Testlauf nach ausdrücklicher Freigabe auf dem Arbeitsbranch bestanden.

## Nachher-Belege

1. Zugriff ohne Kopplung liefert 403. Entwicklungsserver liefert für private Dateien 404. Der lokale Suchruf enthält keinen Zugangsschlüssel.
2. Die Oberfläche übernahm die Testdateien aus dem echten PC-Server. Eine weitere Datei kam beim Sichtbarwerden hinzu. Nach Offline-Neustart lief der importierte Testclip in Chrome.
3. Poly- und KB-Präfixe füllten freie Felder. Eine Datei ohne passenden Übungsnamen erschien in der Liste. Der manuell gespeicherte Clip für Beinpresse blieb bestehen.
4. Der unveränderte Clip behielt seinen Speicherzeitpunkt und wurde auch nach einer Umbenennung ohne Präfix nicht dupliziert. Bei veränderter Datei-ID verweigerte der PC einen alten Abschnitt mit 409.

Alle drei Java-Quelldateien mit JDK 17 gegen Android API 35 und AndroidX WebKit 1.12.1 kompiliert. Die von Gradle erzeugten Klassen R und BuildConfig wurden beim lokalen Java-Test durch Platzhalter ersetzt. Warnungen betrafen fehlende Kotlin-Annotationstypen im reduzierten Prüfpfad und eine bestehende veraltete API in MainActivity. App-Paket, PWA-Prüfung und Bash-Syntax waren erfolgreich. Windows-Autostart und die Wiedererkennung einer geänderten PC-Adresse sind am echten Handy noch nicht geprüft.

Der erste Browserlauf kam vor der Anwendungsausführung ins Zeitlimit. Die Testumgebung aktiviert jetzt die DevTools-Domänen Page und Runtime vor der Navigation. Die Ausführung mit dieser Korrektur bestand. Danach wurden die vier Reviewbefunde gezielt bearbeitet. Der nochmalige lokale Durchlauf nach den Änderungen war erfolgreich.

## Unabhängige Prüfung

Eine Runde durch einen unabhängigen Prüfer mit frischem Kontext. Erster Prüfdurchgang 2 min 49 s, von 23:43:03 bis 23:45:52 Uhr. Vertrauenswert zunächst 2/5, nach 52 s gezielter Nachprüfung in derselben Runde **4/5**. Der Entwicklungsserver liefert nur App-Dateien. Unveränderte Quellclips behalten ihren Speicherkey, eine während des Abgleichs gewählte Verbindungsdatei wird nachgereicht und ein wiedergefundener PC wird erst nach Zertifikatsprüfung verbunden. Ein ungültiges erstes UDP-Paket beendet den jeweiligen Suchversuch. Der tatsächliche Adresswechsel mit der APK bleibt offen. Die Nachprüfung meldete keine blockierenden Befunde.

## Übergabe

### Android-Build und Emulatortest

Der [GitHub-Testlauf](https://github.com/lemaproyal/fitness-app/actions/runs/46198572278) vom 28.11.2026 für Commit `d18394c` bestand den Test-APK-Bau, den Android-Emulatortest und die Prüfung der signierten APK. Der erste PC-Clip wurde vollständig einschließlich des letzten Abschnitts übertragen. Nach dem Zurückkehren in die App erschien ein neuer Clip automatisch. Der Lauf enthält das Artefakt `test-ergebnis`. Der Test nutzte eine PC-HTTPS-Quelle über adb reverse. Der Zugriff aus Hapes Heimnetz und der Windows-Autostart wurden dabei nicht bedient.

Der Code liegt auf dem Testbranch. Die Veröffentlichung der APK ist eine separate Freigabe.

Tokenverbrauch: Nicht gemessen.
