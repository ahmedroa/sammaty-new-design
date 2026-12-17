/* =========================================================================
   سماعتي — order-received.js
   WooCommerce "order received" page for the static copy of sammaty.sa.

   Moyasar sends the customer back here as ?id=…&status=…. Those values can be
   typed by anyone, so success is only shown after the project's server
   (/api/verify-payment, see server/verify-payment.js) confirms the payment —
   the same rule the old payment-result page follows.
   ========================================================================= */
(function () {
  'use strict';

  var CFG = window.SAMMATY_PAY || {};
  var WA_NUMBER = '966552007272';
  var host = document.getElementById('sm-order');
  if (!host) return;

  var en = (document.documentElement.lang || '').toLowerCase().indexOf('en') === 0;
  function t(ar, enText) { return en ? enText : ar; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var params = new URLSearchParams(window.location.search);
  var paymentId = params.get('id') || '';
  try { if (!paymentId) paymentId = sessionStorage.getItem('sm-payment-id') || ''; } catch (e) {}
  var urlStatus = (params.get('status') || '').toLowerCase();   // display hint only, never proof
  var urlMessage = params.get('message') || '';
  var isCod = params.get('method') === 'cod';

  var order = null;
  try { order = JSON.parse(sessionStorage.getItem('sm-last-order') || localStorage.getItem('sm-last-order') || 'null'); } catch (e) {}

  /* ---------------- formatting ---------------- */
  function price(n) {
    var s = Number(n || 0).toFixed(2).replace('.', ',');
    return '<span class="woocommerce-Price-amount amount"><bdi>' + s +
      '&nbsp;<span class="woocommerce-Price-currencySymbol" translate="no" dir="auto">&#x20c1;</span></bdi></span>';
  }
  function dateText(iso) {
    var d = iso ? new Date(iso) : new Date();
    try { return d.toLocaleDateString(en ? 'en-GB' : 'ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' }); }
    catch (e) { return d.toISOString().slice(0, 10); }
  }
  var GATEWAY = {
    moyasar_cc: t('الدفع بالبطاقة', 'Card payment'),
    moyasar_stc_pay: 'اس تي سي بنك | STC Bank',
    moyasar_apple_pay: t('أبل باي', 'Apple Pay'),
    cod: t('التحويل عند وصول الأخصائي', 'Bank transfer on specialist arrival')
  };
  function methodText(src) {
    if (src && src.type) {
      var type = String(src.type).toLowerCase();
      if (type === 'stcpay') return GATEWAY.moyasar_stc_pay;
      var base = type === 'applepay' ? GATEWAY.moyasar_apple_pay : GATEWAY.moyasar_cc;
      var brand = src.company ? String(src.company).toLowerCase() : '';
      var last4 = src.number ? String(src.number).slice(-4) : '';
      if (brand) base += ' (' + (brand === 'mada' ? t('مدى', 'mada') : brand.charAt(0).toUpperCase() + brand.slice(1)) + (last4 ? ' •••• ' + last4 : '') + ')';
      return base;
    }
    return order && GATEWAY[order.method] ? GATEWAY[order.method] : '—';
  }
  function checkoutAgainUrl() {
    return 'checkout.html' + (order && order.packageId ? '?service=' + encodeURIComponent(order.packageId) : '');
  }
  function waUrl(extra) {
    var lines = [t('مرحباً سماعتي، أرغب بتأكيد طلبي.', 'Hello Sammaty, I would like to confirm my order.')];
    if (order) {
      lines.push(t('رقم الطلب: ', 'Order no.: ') + order.orderNo);
      lines.push(t('الخدمة: ', 'Service: ') + order.packageLabelAr + ' — ' + order.amount + t(' ريال', ' SAR'));
      lines.push(t('الاسم: ', 'Name: ') + order.name);
      lines.push(t('الجوال: ', 'Mobile: ') + order.phone);
      lines.push(t('العنوان: ', 'Address: ') + [order.city, order.district].filter(Boolean).join('، '));
      if (order.coupon) lines.push(t('كود الخصم: ', 'Discount code: ') + order.coupon + ' (' + order.couponPercent + '%)');
      if (order.note) lines.push(t('ملاحظات: ', 'Notes: ') + order.note);
      lines.push(t('طريقة الدفع: ', 'Payment: ') + (GATEWAY[order.method] || ''));
    }
    if (extra) lines.push(extra);
    return 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(lines.join('\n'));
  }

  /* ---------------- WooCommerce thank-you markup ---------------- */
  function overview(total, method) {
    var o = order || {};
    var b = o.billing || {};
    return '<ul class="woocommerce-order-overview woocommerce-thankyou-order-details order_details">' +
      '<li class="woocommerce-order-overview__order order">' + t('رقم الطلب:', 'Order number:') + ' <strong>' + esc(o.orderNo || (paymentId ? paymentId.slice(0, 8).toUpperCase() : '—')) + '</strong></li>' +
      '<li class="woocommerce-order-overview__date date">' + t('التاريخ:', 'Date:') + ' <strong>' + esc(dateText(o.createdAt)) + '</strong></li>' +
      (b.email ? '<li class="woocommerce-order-overview__email email">' + t('البريد الإلكتروني:', 'Email:') + ' <strong>' + esc(b.email) + '</strong></li>' : '') +
      '<li class="woocommerce-order-overview__total total">' + t('الإجمالي:', 'Total:') + ' <strong>' + price(total) + '</strong></li>' +
      '<li class="woocommerce-order-overview__payment-method method">' + t('وسيلة الدفع:', 'Payment method:') + ' <strong>' + esc(method) + '</strong></li>' +
      '</ul>';
  }
  function vatInside(total) { return Math.round(total * 100 * 15 / 115) / 100; }   // السعر شامل الضريبة
  function details(total, method) {
    var o = order || {};
    var b = o.billing || {};
    var name = en ? (o.packageLabelEn || o.packageLabel) : (o.packageLabelAr || o.packageLabel);
    // كود الخصم يُعرض فقط إن كان المبلغ المدفوع هو مبلغ هذا الطلب بعينه
    var before = o.coupon && Math.abs(o.amount - total) < 0.01 && o.amountBefore > total ? o.amountBefore : total;
    // نفس تقسيم «طلبك» في checkout.js: سعر الخدمة − الخصم + الضريبة = الإجمالي
    var vat = vatInside(total), net = before - vatInside(before), off = net - (total - vat);
    var addr = [
      [b.firstName, b.lastName].filter(Boolean).join(' '), b.company, b.address1, b.address2,
      [b.city, b.state].filter(Boolean).join(t('، ', ', ')), b.postcode, b.country
    ].filter(Boolean).map(esc).join('<br>');
    return '<section class="woocommerce-order-details">' +
      '<h2 class="woocommerce-order-details__title">' + t('تفاصيل الطلب', 'Order details') + '</h2>' +
      '<table class="woocommerce-table woocommerce-table--order-details shop_table order_details">' +
      '<thead><tr><th class="woocommerce-table__product-name product-name" colspan="2" style="text-align:start">' + t('الخدمة', 'Service') + '</th></tr></thead>' +
      '<tbody><tr class="woocommerce-table__line-item order_item"><td class="woocommerce-table__product-name product-name" colspan="2" style="text-align:start">' + esc(name || '—') +
      ' <strong class="product-quantity">&times;&nbsp;1</strong></td></tr></tbody>' +
      '<tfoot><tr><th scope="row">' + t('سعر الخدمة:', 'Service price:') + '</th><td>' + price(net) + '</td></tr>' +
      (before > total ? '<tr><th scope="row">' + t('الخصم', 'Discount') + ' (' + esc(o.coupon) + ' ' + esc(o.couponPercent) + '%):</th><td>' + price(off).replace('<bdi>', '<bdi>&minus;') + '</td></tr>' : '') +
      '<tr><th scope="row">' + t('ضريبة القيمة المضافة (15%):', 'VAT (15%):') + '</th><td>' + price(vat) + '</td></tr>' +
      '<tr><th scope="row">' + t('وسيلة الدفع:', 'Payment method:') + '</th><td>' + esc(method) + '</td></tr>' +
      '<tr><th scope="row">' + t('الإجمالي:', 'Total:') + '</th><td>' + price(total) + '</td></tr>' +
      (o.note ? '<tr><th>' + t('ملاحظة:', 'Note:') + '</th><td>' + esc(o.note) + '</td></tr>' : '') +
      '</tfoot></table></section>' +
      (addr ? '<section class="woocommerce-customer-details"><h2 class="woocommerce-column__title">' + t('عنوان الفاتورة', 'Billing address') + '</h2>' +
        '<address>' + addr +
        (b.phone ? '<p class="woocommerce-customer-details--phone">' + esc(b.phone) + '</p>' : '') +
        (b.email ? '<p class="woocommerce-customer-details--email">' + esc(b.email) + '</p>' : '') +
        '</address></section>' : '');
  }
  function render(html) { host.innerHTML = html; window.scrollTo(0, 0); }

  function renderThanks(total, method, extraHtml) {
    render('<p class="woocommerce-notice woocommerce-notice--success woocommerce-thankyou-order-received">' +
      t('شكرًا لك. تم استلام طلبك.', 'Thank you. Your order has been received.') + '</p>' +
      overview(total, method) + (extraHtml || '') + details(total, method));
  }

  /* تيك توك — حجز مؤكَّد (Lead). الحدث نفسه وما يُرسل معه في tiktok-events.js؛
     هنا نعلن الحجز فقط، فذاك الملف مؤجَّل وقد لا يكون حُمِّل بعد — والصندوق
     الذي ينتظره مُنشأ في <head>. المعرّف يمنع تكرار الحدث لو حُدِّثت الصفحة. */
  function leadToTikTok(total, id) {
    try { window.smTikTok.lead({ value: total, service: order && order.packageId, id: id }); }
    catch (e) { /* التتبع لا يُفشل صفحة الشكر أبداً */ }
  }

  /* ---------------- states ---------------- */
  if (isCod) {
    if (!order) { renderEmpty(); return; }
    // checkout.js sent the order to the admin dashboard (order.leadSaved). If that failed, the team
    // only learns about it from the customer's WhatsApp message — so ask for it.
    renderThanks(order.amount, GATEWAY.cod,
      '<div class="woocommerce-info" role="status">' +
      (order.leadSaved
        ? t('الدفع عند الزيارة. وصل طلبك لفريقنا وسيتواصل معك لتأكيد الموعد.', 'You pay during the visit. Your order has reached our team, and they will contact you to confirm the appointment.') +
          ' <a class="button wc-forward" href="' + waUrl() + '" target="_blank" rel="noopener">' + t('تواصل معنا عبر واتساب', 'Contact us on WhatsApp') + '</a>'
        : t('الدفع عند الزيارة. لتأكيد موعدك أرسل تفاصيل الطلب لفريقنا عبر واتساب.', 'You pay during the visit. To confirm your appointment, send the order details to our team on WhatsApp.') +
          ' <a class="button wc-forward" href="' + waUrl() + '" target="_blank" rel="noopener">' + t('تأكيد الطلب عبر واتساب', 'Confirm on WhatsApp') + '</a>') +
      '</div>');
    leadToTikTok(order.amount, order.orderNo);
    return;
  }

  if (!paymentId) { renderEmpty(); return; }

  render('<div class="woocommerce-info" role="status">' + t('جاري التحقق من عملية الدفع…', 'Verifying your payment…') + '</div>');
  if (window.jQuery && window.jQuery.fn.block) window.jQuery(host).block({ message: null, overlayCSS: { background: '#fff', opacity: 0.6 } });

  var verifyUrl = CFG.verifyUrl || '/api/verify-payment';
  var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 15000);

  fetch(verifyUrl + '?id=' + encodeURIComponent(paymentId), { headers: { Accept: 'application/json' }, signal: ctrl ? ctrl.signal : undefined })
    .then(function (r) { if (!r.ok) throw new Error('verify ' + r.status); return r.json(); })
    .then(function (data) {
      clearTimeout(timer);
      unblock();
      var total = (data.amount || 0) / 100 || (order && order.amount) || 0;
      var method = methodText(data.source);
      if (data.status === 'paid' || data.status === 'captured') {
        renderThanks(total, method, invoiceBlock(data.invoice));
        leadToTikTok(total, paymentId);
        if (data.invoice && data.invoice.reference) loadInvoice(data.invoice);
      } else if (data.status === 'failed' || data.status === 'voided') {
        renderFailed((data.source && data.source.message) || urlMessage);
      } else {
        renderPending();
      }
    })
    .catch(function () {
      clearTimeout(timer);
      unblock();
      // Server unreachable: never claim success from the URL alone.
      if (urlStatus === 'failed') renderFailed(urlMessage);
      else renderPending();
    });

  function unblock() { if (window.jQuery && window.jQuery.fn.unblock) window.jQuery(host).unblock(); }

  function renderFailed(reason) {
    render('<ul class="woocommerce-error" role="alert"><li>' +
      t('للأسف لم تتم عملية الدفع، ولم يُخصم أي مبلغ.', 'Unfortunately the payment did not go through, and nothing was charged.') +
      (reason ? ' <br>' + esc(reason) : '') + '</li></ul>' +
      '<p class="woocommerce-notice woocommerce-notice--error woocommerce-thankyou-order-failed-actions">' +
      '<a href="' + checkoutAgainUrl() + '" class="button pay">' + t('حاول الدفع مرة أخرى', 'Try paying again') + '</a> ' +
      '<a href="' + waUrl(t('رقم عملية الدفع: ', 'Payment ID: ') + paymentId) + '" class="button" target="_blank" rel="noopener">' + t('تواصل معنا عبر واتساب', 'Contact us on WhatsApp') + '</a></p>');
  }
  function renderPending() {
    var total = order ? order.amount : 0;
    render('<div class="woocommerce-info" role="status">' +
      t('استلمنا طلبك ونراجع حالة الدفع الآن. سيتواصل معك فريقنا لتأكيد الموعد. رقم عملية الدفع: ', 'We have your order and are checking the payment status now. Our team will contact you to confirm. Payment ID: ') +
      '<strong dir="ltr">' + esc(paymentId) + '</strong> ' +
      '<a class="button wc-forward" href="' + waUrl(t('رقم عملية الدفع: ', 'Payment ID: ') + paymentId) + '" target="_blank" rel="noopener">' + t('تواصل معنا عبر واتساب', 'Contact us on WhatsApp') + '</a></div>' +
      (order ? overview(total, methodText(null)) + details(total, methodText(null)) : ''));
  }
  function renderEmpty() {
    render('<div class="woocommerce-info" role="status">' + t('لا يوجد طلب لعرضه.', 'There is no order to show.') +
      ' <a class="button wc-forward" href="our-services.html">' + t('تصفح خدماتنا', 'Browse our services') + '</a></div>');
  }

  /* ---------------- official tax invoice (Qoyod) via the project's server ---------------- */
  function invoiceBlock(inv) {
    if (!inv || !inv.reference) return '';
    return '<div class="woocommerce-message" role="status" id="sm-invoice">' +
      t('فاتورتك الضريبية رقم ', 'Your tax invoice ') + '<strong dir="ltr">' + esc(inv.reference) + '</strong> ' +
      '<span id="sm-invoice-note">' + t('جاري تجهيز الملف…', 'Preparing the file…') + '</span></div>';
  }
  function loadInvoice(inv) {
    var url = verifyUrl.replace(/\/verify-payment$/, '') + '/invoice-pdf?id=' + encodeURIComponent(paymentId);
    fetch(url, { headers: { Accept: 'application/json' } })
      .then(function (r) { if (!r.ok) throw new Error('pdf'); return r.json(); })
      .then(function (d) {
        if (!d.url) throw new Error('no url');
        var box = document.getElementById('sm-invoice');
        if (box) box.innerHTML = t('فاتورتك الضريبية رقم ', 'Your tax invoice ') + '<strong dir="ltr">' + esc(inv.reference) + '</strong> ' +
          t('جاهزة.', 'is ready.') + ' <a class="button wc-forward" href="' + esc(d.url) + '" target="_blank" rel="noopener" download="' + esc(inv.reference) + '.pdf">' +
          t('تحميل الفاتورة', 'Download invoice') + '</a>';
      })
      .catch(function () {
        var note = document.getElementById('sm-invoice-note');
        if (note) note.textContent = t('مسجّلة، وسنرسل لك الملف — أو اطلبه منا عبر واتساب.', 'is recorded; we will send you the file — or ask us on WhatsApp.');
      });
  }
})();
