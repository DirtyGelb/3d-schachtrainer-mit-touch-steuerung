/* Installation als App und Offline-Betrieb */
(function () {
  if (!('serviceWorker' in navigator) || !isSecureContext) return;
  const $ = id => document.getElementById(id);
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let prompt = null;

  addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; $('btn-install').hidden = false; });
  addEventListener('appinstalled', () => { $('btn-install').hidden = true; });
  $('btn-install').addEventListener('click', async () => {
    if (!prompt) return;
    prompt.prompt();
    await prompt.userChoice;
    prompt = null;
    $('btn-install').hidden = true;
  });

  navigator.serviceWorker.register('sw.js')
    .then(() => navigator.serviceWorker.ready)
    .then(() => {
      const note = $('offline-note');
      note.textContent = 'Offline bereit.' + (!installed && ios ? ' Zum Installieren in Safari „Teilen“ und dann „Zum Home-Bildschirm“ wählen.' : '');
      note.hidden = false;
    })
    .catch(() => { /* ohne Offline-Speicher läuft das Spiel normal weiter */ });
})();
