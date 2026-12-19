# Mein Bücherregal

Android-App (Capacitor) und Web-App (PWA) aus derselben Codebasis: gelesene Bücher stehen als gemütliches Bücherregal, **ein Regal pro Jahr**.
Am 1. Januar entsteht automatisch das neue Regal fürs neue Jahr.

## Funktionen
- **Goodreads-Import** über die CSV-Datei aus „Export Library“ (Goodreads hat keine öffentliche API mehr).
  Alle Bücher im Regal „read“ werden nach *Date Read* auf die Jahre verteilt; Bücher ohne Datum landen unter „Ohne Datum“.
  Ein erneuter Import aktualisiert vorhandene Bücher, ohne sie doppelt einzustellen.
- Bücher auch von Hand hinzufügen und bearbeiten (Datum, Seiten, Reihe/Band, Sterne, Rückenfarbe).
- Antippen: Buch wird herausgezogen und zeigt die Details mit Cover (Open Library).
- „Cover nach vorn“: einzelne Lieblingsbücher stehen mit dem Cover zum Betrachter.
- Optionaler **Regal-Schmuck**: Efeu, Sprössling, Sukkulente, Kerze, Teetasse, Bücherstapel, Mondlampe, dazu eine Lichterkette. Alles einzeln abschaltbar, die Deko lässt sich neu anordnen, das Holz ist wählbar.
- Jahresziel mit Fortschrittsbalken, Statistik (Bücher und Seiten).
- Wischen nach links/rechts wechselt das Jahr.
- Funktioniert offline. Die Daten liegen nur auf dem Gerät. Über **Backup speichern/laden** lassen sie sich sichern.

## Web-Version aufs Handy bringen
Die App braucht HTTPS-Hosting, zum Beispiel kostenlos mit **GitHub Pages**:
1. Ein neues GitHub-Repository anlegen und die Dateien `index.html`, `styles.css`, `platform.js`, `app.js`, `sw.js`, `manifest.webmanifest` und die Ordner `icons/` und `fonts/` hochladen.
2. Unter *Settings → Pages* die Quelle „Deploy from a branch“, Branch `main`, Ordner `/ (root)` wählen.
3. Die angezeigte Adresse (`https://<name>.github.io/<repo>/`) am Handy in **Chrome** öffnen.
4. Im Chrome-Menü (⋮) auf **„Zum Startbildschirm hinzufügen“ / „App installieren“** tippen. Dann hat die App ein eigenes Icon und läuft im Vollbild.

## Goodreads-Export holen
1. Am Handy in Chrome `https://www.goodreads.com/review/import` öffnen (ggf. „Desktopwebsite“ aktivieren) und einloggen.
2. **Export Library** antippen, kurz warten, dann den Link „Your export from …“ antippen.
3. In der App: Menü (☰) → **Goodreads-Export importieren** → `goodreads_library_export.csv` auswählen.

## Android-App
Voraussetzungen: Node.js 24+, JDK 21, Android SDK (API 37). Einmalig `npm install`, danach:

| Befehl | Ergebnis |
|---|---|
| `npm run apk` | Test-APK: `android/app/build/outputs/apk/debug/app-debug.apk` |
| `npm run studio` | Projekt in Android Studio öffnen, dort auf ▶ im Emulator starten |
| `npm run bundle` | Store-Bundle: `android/app/build/outputs/bundle/release/app-release.aab` |

- Die App-Dateien im Hauptordner bearbeiten, nie in `www/` oder `android/app/src/main/assets/` (werden überschrieben).
- Alles, was in der Android-App anders läuft als im Browser (Speichern, Teilen, Zurück-Taste), steht in `platform.js`.
- Die Version steht nur in `package.json`. Für jedes Store-Update erhöhen.

## Vor einer Veröffentlichung im Play Store
- [ ] **App-ID** `io.github.uebelst4r.buecherregal` endgültig festlegen (`capacitor.config.json`, `android/app/build.gradle`, `strings.xml`, Paketordner von `MainActivity`). Nach dem ersten Upload ist sie nicht mehr änderbar.
- [ ] **Upload-Schlüssel** erzeugen, Daten in `android/keystore.properties` eintragen (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`) und außerhalb des Repos sichern. Beides wird von Git ignoriert.
- [ ] **Datenschutzerklärung** unter öffentlicher Adresse. Die App sendet Titel, Autor:in und ISBN an Open Library, um Cover zu laden; die Regal-Daten können in der Google-Datensicherung des Geräts landen.
- [ ] **Impressum und Gewerbe/Steuern** klären, sobald Geld verlangt wird.
- [ ] **Goodreads**: Die Nutzungsbedingungen erlauben nur private, nicht-kommerzielle Nutzung. Eine automatische Synchronisierung gehört ohne schriftliche Erlaubnis nicht in eine verkaufte App. Auch der CSV-Import und die Nennung des Namens sollten vorher geprüft werden; kein Logo verwenden.
- [ ] **Open Library**: Nutzungsregeln für Cover bei vielen Nutzern und die Bildrechte prüfen.
- [ ] **Google Play**: Neue private Entwicklerkonten brauchen vor der Veröffentlichung einen geschlossenen Test mit mindestens 12 Testpersonen über 14 Tage.
- [ ] **Repo**: Solange es öffentlich ist, kann jeder den Code lesen und die Web-Version kostenlos nutzen.
