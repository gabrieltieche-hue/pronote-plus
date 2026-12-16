/* Pronote+ — démarrage avant React : thème + splash.
   Fichier externe même origine (pas de script inline) pour permettre
   une CSP script-src 'self' sans 'unsafe-inline'. Chargé en bloquant
   dans le <head> de index.html : le thème doit être posé avant le
   premier rendu pour éviter un flash clair/sombre. */
(function () {
  try {
    var t = localStorage.getItem('pronoteplus-theme');
    if (t !== 'dark' && t !== 'light') {
      t = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.classList.add(t);
    var meta = document.getElementById('theme-color-meta');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#000000' : '#F2F2F7');
  } catch (e) {
    document.documentElement.classList.add('light');
  }

  window.addEventListener('load', function () {
    setTimeout(function () {
      var s = document.getElementById('splash');
      if (s) {
        s.classList.add('fade-out');
        setTimeout(function () { s.remove(); }, 500);
      }
    }, 200);
  });
})();
