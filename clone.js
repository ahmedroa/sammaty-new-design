/* Static-copy glue for the sammaty.sa mirror.
   The original Elementor forms post to WordPress (admin-ajax.php), which does not exist here.
   Both forms go to the site server (server/bookings.js) and on to the admin dashboard:
     contact («أرسل لنا رسالة») → POST /api/contact → «رسائل التواصل»
     employment                 → POST /api/job     → «طلبات التوظيف»
   If the server can't take it, the visitor gets a WhatsApp link so nothing is lost. */
(function () {
  'use strict';
  var WA_NUMBER = '966552007272';
  function isEN() { return (document.documentElement.lang || '').toLowerCase().indexOf('en') === 0; }

  function waLink(form, isJob, en) {
    var lines = [isJob ? (en ? 'New job application — Sammaty' : 'طلب توظيف جديد — سماعتي')
                       : (en ? 'New message from the Sammaty website' : 'رسالة جديدة من موقع سماعتي')];
    Array.prototype.forEach.call(form.querySelectorAll('.elementor-field-group'), function (g) {
      var input = g.querySelector('input:not([type=hidden]), select, textarea');
      if (!input) return;
      var v = input.tagName === 'SELECT' ? (input.options[input.selectedIndex] || {}).text : input.value;
      v = (v || '').trim();
      if (!v) return;
      var label = g.querySelector('label');
      var name = label ? label.textContent.replace('*', '').trim() : (input.placeholder || input.name);
      lines.push(name + ': ' + v);
    });
    return 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(lines.join('\n'));
  }

  // A small box of its own: Elementor's .elementor-message is 24px here and its icon font isn't loaded.
  function showMessage(form, ok, text, link) {
    var old = form.querySelector('.sm-form-message');
    if (old) old.parentNode.removeChild(old);
    var msg = document.createElement('div');
    msg.className = 'sm-form-message';
    msg.setAttribute('role', 'alert');
    msg.style.cssText = 'width:100%;margin-top:12px;padding:10px 14px;border-radius:8px;font-size:15px;line-height:1.6;' +
      (ok ? 'background:#ecfdf5;color:#065f46;border:1px solid #a7f3d0' : 'background:#fef2f2;color:#991b1b;border:1px solid #fecaca');
    msg.textContent = text;
    if (link) {
      var a = document.createElement('a');
      a.href = link.href; a.target = '_blank'; a.rel = 'noopener';
      a.textContent = link.text;
      a.style.cssText = 'font-size:inherit;color:inherit;font-weight:700;text-decoration:underline';
      msg.appendChild(document.createTextNode(' '));
      msg.appendChild(a);
    }
    form.appendChild(msg);
  }

  function field(form, key) {
    var el = form.querySelector('[name="form_fields[' + key + ']"]');
    return el ? String(el.value || '').trim() : '';
  }

  // 5XXXXXXXX, 05XXXXXXXX, +9665XXXXXXXX, 009665… → 05XXXXXXXX (or '' if it isn't a Saudi mobile)
  function saudiMobile(v) {
    var d = String(v || '').replace(/[٠-٩]/g, function (c) { return c.charCodeAt(0) - 0x660; }).replace(/\D/g, '');
    d = d.replace(/^00/, '').replace(/^966/, '');
    if (/^5\d{8}$/.test(d)) d = '0' + d;
    return /^05\d{8}$/.test(d) ? d : '';
  }

  // The visible text of a <select> — the city list's values are Arabic names already, but this
  // stays right if they ever become codes.
  function selected(form, key) {
    var el = form.querySelector('[name="form_fields[' + key + ']"]');
    var o = el && el.options[el.selectedIndex];
    return o && o.value ? String(o.textContent || o.value).trim() : '';
  }

  /* What each form sends. Specialty and experience go as the option values; the server maps the
     English ones to Arabic so the dashboard groups both pages together. */
  var FORMS = {
    contact: {
      url: '/api/contact', idPrefix: 'msg-',
      body: function (form) { return { message: field(form, 'message') }; },
      ok:   ['شكراً لك — وصلتنا رسالتك وبنتواصل معك قريباً.', 'Thank you — we received your message and will contact you soon.'],
      fail: ['تعذّر إرسال رسالتك الآن.', 'We could not send your message right now.']
    },
    job: {
      url: '/api/job', idPrefix: 'job-',
      body: function (form) {
        return { city: selected(form, 'city'), specialty: field(form, 'field_9785b79'),
                 experience: field(form, 'field_d7a8304'), about: field(form, 'message') };
      },
      ok:   ['شكراً لك — وصلنا طلبك، وبنتواصل معك إذا كان مناسباً.', 'Thank you — we received your application and will contact you if it is a match.'],
      fail: ['تعذّر إرسال طلبك الآن.', 'We could not send your application right now.']
    }
  };

  function sendForm(form, en, kind) {
    var cfg = FORMS[kind];
    var phone = saudiMobile(field(form, 'field_a31a869'));
    if (!phone) {
      showMessage(form, false, en ? 'Please enter a valid Saudi mobile number, e.g. 5XXXXXXXX.'
                                  : 'رقم الجوال غير صحيح — اكتبه هكذا: 5XXXXXXXX');
      return;
    }
    // One id per submission, kept until it is saved — a retry after a timeout is never saved twice.
    form.dataset.leadId = form.dataset.leadId || cfg.idPrefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    var btn = form.querySelector('[type="submit"]');
    if (btn) btn.disabled = true;
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 10000);

    var body = cfg.body(form);
    body.id = form.dataset.leadId; body.name = field(form, 'name'); body.phone = phone;
    body.email = field(form, 'email'); body.page = location.pathname; body.lang = en ? 'en' : 'ar';

    fetch(cfg.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl ? ctrl.signal : undefined
    })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (b) { return { status: r.status, body: b }; }); },
            function () { return { status: 0, body: {} }; })
      .then(function (r) {
        clearTimeout(timer);
        if (btn) btn.disabled = false;
        if (r.status === 200 && r.body.ok) {
          delete form.dataset.leadId;
          form.reset();
          Array.prototype.forEach.call(form.querySelectorAll('textarea'), function (t) { t.dispatchEvent(new Event('input')); });
          showMessage(form, true, cfg.ok[en ? 1 : 0]);
        } else if (r.status === 400 && r.body.message && !en) {
          showMessage(form, false, r.body.message);
        } else {
          showMessage(form, false, cfg.fail[en ? 1 : 0],
                      { href: waLink(form, kind === 'job', en), text: en ? 'Send it on WhatsApp instead' : 'أرسلها عبر واتساب' });
        }
      });
  }

  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || !form.classList || !form.classList.contains('elementor-form')) return;
    // Capture phase on document runs before Elementor's own handler — stop it from posting to WordPress.
    e.preventDefault();
    e.stopImmediatePropagation();
    if (form.reportValidity && !form.reportValidity()) return;

    var isJob = !!form.querySelector('[name="form_fields[city]"]');
    sendForm(form, isEN(), isJob ? 'job' : 'contact');
  }, true);
})();
