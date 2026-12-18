# Mein Bücherregal

Web-App (PWA) für Android: gelesene Bücher stehen als gemütliches Bücherregal, **ein Regal pro Jahr**.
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
- Funktioniert offline. Die Daten liegen nur auf dem Handy (localStorage). Über **Backup speichern/laden** lassen sie sich sichern.

## Aufs Handy bringen
Die App braucht HTTPS-Hosting, zum Beispiel kostenlos mit **GitHub Pages**:
1. Ein neues GitHub-Repository anlegen und die Dateien `index.html`, `styles.css`, `app.js`, `sw.js`, `manifest.webmanifest` und den Ordner `icons/` hochladen.
2. Unter *Settings → Pages* die Quelle „Deploy from a branch“, Branch `main`, Ordner `/ (root)` wählen.
3. Die angezeigte Adresse (`https://<name>.github.io/<repo>/`) am Handy in **Chrome** öffnen.
4. Im Chrome-Menü (⋮) auf **„Zum Startbildschirm hinzufügen“ / „App installieren“** tippen. Dann hat die App ein eigenes Icon und läuft im Vollbild.

## Goodreads-Export holen
1. Am Handy in Chrome `https://www.goodreads.com/review/import` öffnen (ggf. „Desktopwebsite“ aktivieren) und einloggen.
2. **Export Library** antippen, kurz warten, dann den Link „Your export from …“ antippen.
3. In der App: Menü (☰) → **Goodreads-Export importieren** → `goodreads_library_export.csv` auswählen.

## Später: echte APK
Die PWA lässt sich ohne Codeänderung als Trusted Web Activity (z. B. mit PWABuilder.com) oder mit Capacitor in eine APK verpacken.
