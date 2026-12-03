/* =====================================================================
   SORTILEGIO — landing.js
   Menú móvil, contador de ENTRADAS, cuenta atrás y formulario (demo).
   Sin dependencias. Funciona con file:// y en GitHub Pages.
   ===================================================================== */
(function () {
  'use strict';

  var STORAGE_KEY = 'sortilegio:s07:entries';

  var MSG = {
    required: 'Este campo es obligatorio.',
    email: 'Revisa el email, parece que falta algo.',
    bases: 'Necesitamos que aceptes las bases para registrar tu participación.',
    duplicate: 'Este email ya tiene una participación en este sorteo.'
  };

  /* -------------------------------------------------------------------
     Almacenamiento seguro (localStorage puede no existir o lanzar)
     ------------------------------------------------------------------- */
  function readEntries() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      var list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function writeEntries(list) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
      return true;
    } catch (e) {
      return false;
    }
  }

  // Si no hay almacenamiento, mantenemos las entradas de esta visita en memoria.
  var memoryEntries = null;

  function getEntries() {
    return memoryEntries || readEntries();
  }

  function addEntry(email) {
    var list = getEntries().slice();
    list.push(email);
    if (!writeEntries(list)) memoryEntries = list;
    renderEntries();
  }

  function renderEntries() {
    var n = getEntries().length;
    var nodes = document.querySelectorAll('[data-entries-count]');
    for (var i = 0; i < nodes.length; i++) nodes[i].textContent = String(n);
  }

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

  /* -------------------------------------------------------------------
     Cuenta atrás
     ------------------------------------------------------------------- */
  function pad(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function initCountdown() {
    var root = document.getElementById('countdown');
    if (!root) return;

    var deadline = new Date(root.getAttribute('data-deadline')).getTime();
    if (isNaN(deadline)) return;

    var units = {
      days: root.querySelector('[data-unit="days"]'),
      hours: root.querySelector('[data-unit="hours"]'),
      minutes: root.querySelector('[data-unit="minutes"]'),
      seconds: root.querySelector('[data-unit="seconds"]')
    };
    var mini = document.querySelector('[data-countdown-mini]');
    var timer = null;

    function tick() {
      var diff = deadline - Date.now();
      if (diff <= 0) {
        closeRaffle();
        if (timer) clearTimeout(timer);
        return;
      }
      var s = Math.floor(diff / 1000);
      var d = Math.floor(s / 86400);
      var h = Math.floor((s % 86400) / 3600);
      var m = Math.floor((s % 3600) / 60);
      var sec = s % 60;

      units.days.textContent = pad(d);
      units.hours.textContent = pad(h);
      units.minutes.textContent = pad(m);
      units.seconds.textContent = pad(sec);
      if (mini) mini.textContent = pad(d) + ' d · ' + pad(h) + ' h · ' + pad(m) + ' min';

      // Alinea el siguiente tic al cambio de segundo.
      timer = setTimeout(tick, (diff % 1000) || 1000);
    }

    tick();
  }

  function closeRaffle() {
    document.body.classList.add('is-closed');

    var labels = document.querySelectorAll('[data-status-label]');
    for (var i = 0; i < labels.length; i++) labels[i].textContent = 'Participaciones cerradas';

    var closed = document.querySelectorAll('[data-countdown-closed]');
    for (var j = 0; j < closed.length; j++) closed[j].hidden = false;

    var mini = document.querySelector('[data-countdown-mini]');
    if (mini) mini.textContent = 'Participaciones cerradas';

    var fieldset = document.querySelector('.entry-form__fieldset');
    if (fieldset) fieldset.disabled = true;
  }

  /* -------------------------------------------------------------------
     Bases completas: abrir <details> al llegar por enlace
     ------------------------------------------------------------------- */
  function initDetailsLinks() {
    var details = document.getElementById('bases-completas');
    if (!details) return;

    function openIfTarget() {
      var hash = window.location.hash;
      if (hash === '#bases-completas' || hash === '#privacidad') details.open = true;
    }

    document.addEventListener('click', function (ev) {
      var a = ev.target.closest && ev.target.closest('a[href="#bases-completas"], a[href="#privacidad"]');
      if (a) details.open = true;
    });
    window.addEventListener('hashchange', openIfTarget);
    openIfTarget();
  }

  /* -------------------------------------------------------------------
     Formulario (demo sin backend)
     ------------------------------------------------------------------- */
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function initForm() {
    var form = document.getElementById('entry-form');
    if (!form) return;

    var success = document.getElementById('entry-success');
    var status = document.getElementById('entry-form-status');
    var fields = {
      nombre: form.elements.nombre,
      email: form.elements.email,
      bases: form.elements.bases
    };
    var attempted = false;

    function setError(input, message) {
      var err = document.getElementById(input.id + '-error');
      if (message) {
        input.setAttribute('aria-invalid', 'true');
        if (err) { err.textContent = message; err.hidden = false; }
      } else {
        input.removeAttribute('aria-invalid');
        if (err) { err.textContent = ''; err.hidden = true; }
      }
    }

    function validateField(name) {
      var input = fields[name];
      var value = input.type === 'checkbox' ? input.checked : input.value.trim();
      var message = '';

      if (name === 'nombre') {
        if (!value) message = MSG.required;
      } else if (name === 'email') {
        if (!value) message = MSG.required;
        else if (!EMAIL_RE.test(value)) message = MSG.email;
        else if (getEntries().indexOf(value.toLowerCase()) !== -1) message = MSG.duplicate;
      } else if (name === 'bases') {
        if (!value) message = MSG.bases;
      }

      setError(input, message);
      return !message;
    }

    Object.keys(fields).forEach(function (name) {
      var input = fields[name];
      var evt = input.type === 'checkbox' ? 'change' : 'blur';
      input.addEventListener(evt, function () {
        if (attempted || input.hasAttribute('aria-invalid')) validateField(name);
      });
      if (input.type !== 'checkbox') {
        input.addEventListener('input', function () {
          if (input.hasAttribute('aria-invalid')) validateField(name);
        });
      }
    });

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      if (document.body.classList.contains('is-closed')) return;
      attempted = true;

      var firstInvalid = null;
      ['nombre', 'email', 'bases'].forEach(function (name) {
        if (!validateField(name) && !firstInvalid) firstInvalid = fields[name];
      });

      if (firstInvalid) {
        status.textContent = 'Revisa los campos marcados para continuar.';
        firstInvalid.focus();
        return;
      }

      status.textContent = '';
      submitEntry(form, function (email) {
        addEntry(email);
        success.querySelector('[data-success-email]').textContent = email;
        form.hidden = true;
        success.hidden = false;
        success.focus();
      });
    });
  }

  /*
   * Envío simulado. AQUÍ SE CONECTA EL SERVICIO REAL.
   * Ejemplo con Formspree (añade action="https://formspree.io/f/TU_ID" al <form>):
   *
   *   fetch(form.action, {
   *     method: 'POST',
   *     body: new FormData(form),
   *     headers: { Accept: 'application/json' }
   *   }).then(function (res) {
   *     if (res.ok) done(email);
   *     else // muestra un error general junto al botón
   *   });
   */
  function submitEntry(form, done) {
    var email = form.elements.email.value.trim().toLowerCase();
    done(email);
  }

  /* -------------------------------------------------------------------
     Arranque
     ------------------------------------------------------------------- */
  renderEntries();
  initMenu();
  initCountdown();
  initDetailsLinks();
  initForm();
})();
