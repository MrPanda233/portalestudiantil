// Si el archivo principal del sitio no baja (mala señal, o se está publicando una versión nueva), se intenta otra vez.
(function () {
  var FLAG = 'intentos-de-carga';
  window.addEventListener(
    'error',
    function (e) {
      if (!e.target || e.target.tagName !== 'SCRIPT') return;
      var tries = 9;
      try {
        tries = Number(sessionStorage.getItem(FLAG)) || 0;
        sessionStorage.setItem(FLAG, String(tries + 1));
      } catch (_) {}
      if (tries < 3) {
        setTimeout(
          function () {
            location.reload();
          },
          1500 * (tries + 1),
        );
        return;
      }
      try {
        sessionStorage.removeItem(FLAG);
      } catch (_) {}
      var text = document.getElementById('cargando');
      if (text) text.textContent = 'No se pudo cargar la página. Revisa tu conexión y vuelve a entrar.';
    },
    true,
  );
  window.addEventListener('load', function () {
    if (!document.getElementById('cargando')) {
      try {
        sessionStorage.removeItem(FLAG);
      } catch (_) {}
    }
  });
})();
