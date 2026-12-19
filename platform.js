'use strict';

/* =========================================================
   Geräteschicht: Alles, was in der Android-App (Capacitor)
   anders läuft als im Browser, steht hier und nicht in app.js.
   ========================================================= */
const platform = (() => {
  const cap = window.Capacitor;
  const native = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  const P = native ? cap.Plugins : null;

  // Schreibvorgänge nacheinander, damit nie ein alter Stand einen neuen überschreibt
  let writes = Promise.resolve();

  return {
    native,

    /** Gespeicherten Text lesen. Android kann localStorage löschen, deshalb dort Preferences. */
    async read(key) {
      if (!native) return localStorage.getItem(key);
      return (await P.Preferences.get({ key })).value;
    },

    write(key, value) {
      if (!native) {
        try { localStorage.setItem(key, value); return Promise.resolve(); } catch (e) { return Promise.reject(e); }
      }
      const job = writes.then(() => P.Preferences.set({ key, value }));
      writes = job.catch(() => {});
      return job;
    },

    /** Textdatei an den Nutzer geben: im Browser als Download, in der App über „Teilen“. */
    async saveFile(name, text, type) {
      if (native) {
        const { uri } = await P.Filesystem.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
        try {
          await P.Share.share({ title: name, files: [uri] });
        } catch (e) {
          if (!/cancel/i.test(String(e && e.message))) throw e;
        }
        return;
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type }));
      a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    },

    /** Zurück-Taste: handler gibt true zurück, wenn er sie verarbeitet hat. */
    onBack(handler) {
      if (native) P.App.addListener('backButton', () => { if (!handler()) P.App.minimizeApp(); });
    },
  };
})();
