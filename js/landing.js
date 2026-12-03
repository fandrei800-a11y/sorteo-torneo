/* =====================================================================
   SORTILEGIO — landing.js
   Menú móvil del header. El registro de participantes y los contadores
   están en js/registro.js (datos compartidos con sorteo.html).
   Sin dependencias. Funciona con file:// y en GitHub Pages.
   ===================================================================== */
(function () {
  'use strict';

  /* -------------------------------------------------------------------
     Menú móvil
     ------------------------------------------------------------------- */
  function initMenu() {
    var header = document.querySelector('.site-header');
    var toggle = document.querySelector('.site-header__toggle');
    var nav = document.getElementById('site-nav');
    if (!header || !toggle || !nav) return;

    function setOpen(open) {
      header.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    toggle.addEventListener('click', function () {
      setOpen(toggle.getAttribute('aria-expanded') !== 'true');
    });

    nav.addEventListener('click', function (ev) {
      if (ev.target.closest && ev.target.closest('a')) setOpen(false);
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && header.classList.contains('is-open')) {
        setOpen(false);
        toggle.focus();
      }
    });

    var mq = window.matchMedia('(min-width: 1024px)');
    var onChange = function (e) { if (e.matches) setOpen(false); };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }

  initMenu();
})();
