/* سماعتي — تفاعلات التصميم الجديد (v5): قائمة الجوال، ظهور الأقسام، العدّادات،
   قائمة المدن، وعدّاد أحرف الرسالة (كما في v2). إرسال النماذج نفسه في clone.js. */
(function () {
  'use strict';
  var d = document, root = d.documentElement, en = (root.lang || '').toLowerCase().indexOf('en') === 0;
  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---- قائمة الجوال ---- */
  var burger = d.querySelector('.burger'), sheet = d.getElementById('sheet');
  function toggle(open) {
    if (!sheet) return;
    sheet.hidden = !open;
    burger.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  if (burger) {
    burger.addEventListener('click', function () { toggle(sheet.hidden); });
    d.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !sheet.hidden) { toggle(false); burger.focus(); } });
    d.addEventListener('click', function (e) { if (!sheet.hidden && !e.target.closest('.top')) toggle(false); });
  }

  /* ---- ظهور الأقسام، والعدّادات (الرقم النهائي مكتوب في الصفحة أصلاً) ---- */
  var rv = [].slice.call(d.querySelectorAll('.rv'));
  function count(el) {
    var to = +el.getAttribute('data-n'), t0 = null;
    (function step(ts) {
      if (ts) {
        t0 = t0 || ts;
        var p = Math.min(1, (ts - t0) / 1300);
        el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3))).toLocaleString('en-US');
        if (p === 1) return;
      }
      requestAnimationFrame(step);
    })();
  }
  function show(el) {
    el.classList.add('in');
    if (!calm) [].forEach.call(el.querySelectorAll('[data-n]'), count);
  }
  if (calm || !('IntersectionObserver' in window)) rv.forEach(show);
  else {
    rv.forEach(function (el) {                       // المتجاورة تظهر واحدة بعد الثانية
      var sib = [].filter.call(el.parentNode.children, function (c) { return c.classList.contains('rv'); }), i = sib.indexOf(el);
      if (i > 0) el.style.setProperty('--wait', Math.min(i, 5) * 80 + 'ms');
    });
    var io = new IntersectionObserver(function (list) {
      list.forEach(function (x) { if (x.isIntersecting) { io.unobserve(x.target); show(x.target); } });
    }, { rootMargin: '0px 0px -7% 0px', threshold: 0.06 });
    rv.forEach(function (el) { io.observe(el); });
  }

  /* ---- قائمة المدن في نموذج التوظيف (نفس ملف v2) ---- */
  var city = d.querySelector('select[data-src]');
  if (city) fetch(city.getAttribute('data-src')).then(function (r) { return r.json(); }).then(function (list) {
    list.forEach(function (c) {
      var o = d.createElement('option');
      o.value = c.value; o.textContent = c.label;
      if (c.value) city.appendChild(o);
    });
  }).catch(function () { /* تبقى «اختر المدينة» */ });

  /* ---- عدّاد أحرف الرسالة: 500 كحد أقصى (كما في v2) ---- */
  [].forEach.call(d.querySelectorAll('.elementor-form textarea'), function (ta) {
    var c = d.createElement('div'), word = en ? 'Character' : 'حرف';
    ta.maxLength = 500; c.className = 'count'; ta.after(c);
    function paint() { c.textContent = ta.value.length + ' / 500 ' + word; c.classList.toggle('near', ta.value.length > 470); }
    ta.addEventListener('input', paint); paint();
  });
})();
