/* سماعتي — أحداث TikTok Pixel (تكملة للكود الأساسي في <head> كل صفحة)
   ------------------------------------------------------------------------
   رقم البكسل: DAC0H0JC77U21D59TKIG

   الكود الأساسي في <head> هو من يرسل حدثي فتح الصفحة:
     PageView     في كل صفحة من صفحات الموقع.
     ViewContent  في صفحة الخدمة (our-services) وحدها.
   وهذا الملف يرسل الحدثين الباقيين:
     Contact      ضغط زر واتساب أو الاتصال، في أي صفحة.
     Lead         حجز فعلي مؤكَّد — تناديه order-received.js بعد أن يتحقق
                  السيرفر من الدفع، أو بعد تأكيد طلب «الدفع عند الاستلام».

   خصوصية العملاء — شرط العميل: لا يذهب إلى تيك توك أي اسم ولا جوال ولا بريد
   ولا عنوان، ولا أي تفاصيل فحص أو حالة سمعية. المُرسل مع Lead ثلاثة حقول
   تسويقية فقط: المبلغ، وعملته، ورمز الخدمة (review / new / kids). وحدث
   Contact يُرسل فارغاً — مجرّد «ضغط زر تواصل». ودالة ttq.identify معطّلة
   في <head> فلا يستطيع أي وسم آخر (GTM مثلاً) تمرير بيانات شخصية.

   البوّابة التي تمنع التكرار شُرحت في الكود الأساسي داخل <head>. */
(function (w, d) {
  'use strict';

  if (!w.ttq) return;                   // لا كود أساسي في هذه الصفحة

  function track(event, params) {
    try { w.ttq.track(event, params || {}); } catch (e) { /* التتبع لا يُفشل الصفحة أبداً */ }
  }

  /* ---------------- Contact — واتساب أو اتصال ----------------
     أزرار Chaty العائمة وروابط واتساب في صفحة الشكر وفي نموذجَي التواصل
     والتوظيف كلها تُبنى بـ JS بعد تحميل الصفحة، فنستمع للنقر على المستند
     بدل ربط كل زر على حدة. */
  function isContact(href) {
    var h = String(href || '').trim().toLowerCase();
    if (h.indexOf('tel:') === 0 || h.indexOf('whatsapp:') === 0) return true;
    try {
      var host = new URL(h, d.location.href).hostname.replace(/^www\./, '');
      return host === 'wa.me' || /(^|\.)whatsapp\.com$/.test(host);
    } catch (e) {
      return /wa\.me|whatsapp/.test(h);          // رابط غير قابل للتحليل
    }
  }

  d.addEventListener('click', function (e) {
    var el = e.target && e.target.closest && e.target.closest('a[href]');
    if (el && isContact(el.getAttribute('href'))) track('Contact');
  }, true);

  /* ---------------- Lead — حجز مؤكَّد ----------------
     تناديه order-received.js. المفتاح يمنع تكرار الحدث لو حدّث العميل صفحة
     الشكر أو رجع إليها لاحقاً (رقم الدفعة ثابت في الرابط). */
  function firstTime(id) {
    var k = 'sm_tt_lead_' + id;
    try {
      if (localStorage.getItem(k)) return false;
      localStorage.setItem(k, '1');
    } catch (e) { /* تصفّح خاص: نرسل، وبوّابة <head> تمنع التكرار داخل الصفحة */ }
    return true;
  }

  function lead(o) {
    o = o || {};
    if (o.id && !firstTime(o.id)) return;
    track('Lead', {
      content_type: 'product',
      content_id: o.service || 'booking',
      value: Number(o.value) || 0,
      currency: 'SAR'
    });
  }

  /* صندوق البريد: الكود في <head> أنشأه ليجمع ما تسجّله order-received.js
     قبل أن يُحمَّل هذا الملف المؤجَّل. نستبدل الدالة ونصرف ما تجمّع. */
  var box = w.smTikTok = w.smTikTok || { queue: [] };
  var pending = (box.queue || []).slice();
  if (box.queue) box.queue.length = 0;
  box.lead = lead;
  for (var i = 0; i < pending.length; i++) lead(pending[i]);
})(window, document);
