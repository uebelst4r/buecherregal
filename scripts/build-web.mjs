// Kopiert die Web-App nach www/, von dort übernimmt Capacitor sie in die Android-App.
import { cpSync, mkdirSync, rmSync } from 'node:fs';

rmSync('www', { recursive: true, force: true });
mkdirSync('www');
for (const f of ['index.html', 'styles.css', 'platform.js', 'app.js', 'manifest.webmanifest', 'fonts', 'icons']) {
  cpSync(f, `www/${f}`, { recursive: true });
}
