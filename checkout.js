/* =========================================================================
   سماعتي — checkout.js (static copy of the sammaty.sa WooCommerce checkout)

   The page markup is the live site's checkout. WooCommerce and the Moyasar
   plugin normally send everything through WordPress; here there is no
   WordPress, so this file does the same job in the browser:

     1. fills "طلبك" with the package from ?service=review|new|kids
     2. payment-method tabs, discount code, card formatting (like the plugin)
     3. validates the billing form and shows WooCommerce-style errors
     4. creates the payment directly at Moyasar with the project's publishable
        key (assets/js/payment-config.js) — card → 3-D Secure page,
        STC Pay → OTP step, cash on delivery → no payment
     5. hands over to order-received.html, which verifies the payment with
        the project's server (/api/verify-payment) before confirming anything.

   No secret key is used or needed here; card data goes only to Moyasar.
   ========================================================================= */
(function () {
  'use strict';

  var CFG = window.SAMMATY_PAY || {};
  var API = 'https://api.moyasar.com/v1/payments';
  var WA_NUMBER = '966552007272';

  // Same names as the service cards (our-services.html / index.html).
  var PACKAGES = {
    review: { ar: 'خدمة العناية السمعية المنزلية للبالغين', en: 'Home hearing care for adults', price: 460 },
    'new':  { ar: 'خدمات العناية السمعية للبالغين', en: 'Two visits for adults', price: 490 },
    kids:   { ar: 'خدمات العناية السمعية للأطفال والرضّع (ABR)', en: 'Home ABR hearing test for children and infants', price: 990 }
  };
  var ALIASES = { adults: 'review' }; // old links from the first version of the site

  var $ = window.jQuery;
  var form = document.querySelector('form.checkout');
  if (!form) return;

  // WooCommerce's own checkout script turns native browser validation off and shows its
  // error list instead; without it, hidden "required" card fields would block every submit.
  form.setAttribute('novalidate', 'novalidate');

  var en = (document.documentElement.lang || '').toLowerCase().indexOf('en') === 0;
  function t(ar, enText) { return en ? enText : ar; }

  /* ---------------- 1. Package → "طلبك" ---------------- */
  var params = new URLSearchParams(window.location.search);
  var key = (params.get('service') || 'review').toLowerCase();
  key = ALIASES[key] || key;
  if (!PACKAGES[key]) key = 'review';
  var pkg = PACKAGES[key];

  function priceText(n) { return n.toFixed(2).replace('.', ',') + ' '; } // "460,00 " like WooCommerce (ar)
  /* سعر الزيارة = سعر شريحة المسافة لموقع العميل (قسم «نطاق التغطية» في
     لوحة التحكم). وسعر PACKAGES مبدئيٌّ يُعرض قبل أن يحدد موقعه فقط —
     ومن حدّد موقعاً خارج التغطية لا يصل إلى الدفع أصلاً. */
  var quote = null;
  function unitPrice() {
    return quote && quote.allowed && isFinite(quote.price) ? Number(quote.price) : pkg.price;
  }

  /* السعر شامل الضريبة (مثل فاتورة قيود: is_inclusive في server/qoyod.js)،
     فالضريبة تُستخرج منه ولا تُضاف فوقه، ويُعرض في «طلبك» مفصّلاً:
     سعر الخدمة 426.09 + الضريبة 63.91 = الإجمالي 490. */
  function vatInside(total) { return Math.round(total * 100 * 15 / 115) / 100; }

  /* كود الخصم المطبَّق: { code, percent } أو null — السيرفر وحده يقرّر صحته
     (GET /api/coupon) ويعيد حساب الخصم بنفسه عند حفظ الطلب. نفس الحساب في
     server/coupons.js (applyTo) — بالهللات حتى لا يفرقا بهللة. */
  var coupon = null;
  function discountOf(price) { return coupon ? Math.round(price * coupon.percent) / 100 : 0; }
  function dueAmount() { var p = unitPrice(); return Math.round((p - discountOf(p)) * 100) / 100; }

  function paintPrices() {
    /* الخصم قبل الضريبة، والضريبة سطر واحد دائماً وعلى المبلغ المدفوع — نفس
       ضريبة فاتورة قيود. والصفوف تُجمع بالضبط: net − off + vat = total.
       نفس التقسيم في صفحة الشكر (order-received.js) والداشبورد (priceRows). */
    var total = dueAmount(), vat = vatInside(total);
    var net = unitPrice() - vatInside(unitPrice()), off = net - (total - vat);
    var offRow = document.querySelector('.woocommerce-checkout-review-order-table .sm-discount');
    if (offRow) {
      offRow.style.display = coupon ? '' : 'none';
      if (coupon) offRow.querySelector('th').textContent = t('الخصم', 'Discount') + ' (' + coupon.percent + '%)';
    }
    paintCoupon();
    Array.prototype.forEach.call(
      document.querySelectorAll('.woocommerce-checkout-review-order-table .woocommerce-Price-amount'),
      function (amount) {
        var bdi = amount.querySelector('bdi');
        var has = function (c) { return amount.classList.contains(c); };
        var n = has('sm-vat') ? vat : has('sm-net') ? net : has('sm-off') ? off : total;
        if (bdi && bdi.firstChild && bdi.firstChild.nodeType === 3) {
          bdi.firstChild.nodeValue = (has('sm-off') ? '\u2212' : '') + priceText(n);
        }
      }
    );
  }

  (function paintReview() {
    var nameCell = document.querySelector('.woocommerce-checkout-review-order-table .cart_item .product-name');
    if (nameCell && nameCell.firstChild && nameCell.firstChild.nodeType === 3) {
      // Swap only the name; the live page's "&nbsp;&nbsp;" + spacing before "× 1" stays untouched.
      nameCell.firstChild.nodeValue = nameCell.firstChild.nodeValue.replace(/[^\s][^\u00a0]*/, t(pkg.ar, pkg.en));
    }
    paintPrices();
    var msg = document.querySelector('.woocommerce-notices-wrapper .woocommerce-message');
    if (msg && msg.firstChild && msg.firstChild.nodeType === 3) {
      msg.firstChild.nodeValue = t('تم إضافة “' + pkg.ar + '” إلى سلة مشترياتك. ', '“' + pkg.en + '” has been added to your cart. ');
    }
  })();

  /* خطوة الموقع (في checkout.html) تسأل السيرفر عن سعر المسافة وترسله هنا.
     الملفان منفصلان، فالحدث هو الوصل بينهما. */
  document.addEventListener('sm:coverage', function (e) {
    quote = e.detail && e.detail.allowed ? e.detail : null;
    paintPrices();
  });

  // خطوة الموقع تحتاج مفتاح الباقة لتسأل عن سعر هذه الخدمة بالذات
  window.SAMMATY_SERVICE_KEY = key;

  // Saudi Arabia is the only market; preselect it like the live store does for local visitors.
  var country = document.getElementById('billing_country');
  if (country && !country.value) {
    country.value = 'SA';
    if ($) $(country).trigger('change');
  }

  /* ---------------- 2. Payment method tabs ---------------- */
  // Apple Pay works only in Safari on Apple devices with a card in Wallet, over HTTPS. Everywhere
  // else the option is removed — the live Moyasar plugin hides it the same way (moyasar-apple-pay.js).
  var appleLi = document.querySelector('.wc_payment_method.payment_method_moyasar_apple_pay');
  var appleReady = !!(CFG.applePay && CFG.applePay.enabled && CFG.applePay.validationUrl) && applePaySupported();
  if (appleLi && !appleReady) appleLi.parentNode.removeChild(appleLi);

  function applePaySupported() {
    try {
      return !!window.ApplePaySession && window.location.protocol === 'https:' && window.ApplePaySession.canMakePayments();
    } catch (e) { return false; } // canMakePayments() throws on insecure pages
  }

  function selectedMethod() {
    var r = form.querySelector('input[name="payment_method"]:checked');
    return r ? r.value : '';
  }
  function syncBoxes(animate) {
    Array.prototype.forEach.call(form.querySelectorAll('.wc_payment_method'), function (li) {
      var radio = li.querySelector('input[name="payment_method"]');
      var box = li.querySelector('.payment_box');
      if (!box) return;
      var on = radio && radio.checked;
      if ($ && animate) { on ? $(box).slideDown(230) : $(box).slideUp(230); }
      else box.style.display = on ? '' : 'none';
    });
  }
  form.addEventListener('change', function (e) {
    if (e.target && e.target.name === 'payment_method') { clearNotices(); syncBoxes(true); toggleApplePayButton(); }
  });
  syncBoxes(false);

  /* ---------------- 3. Discount code ----------------
     The codes live in the admin dashboard («كوبونات الخصم»). The old WooCommerce coupon form is
     still in the markup but hidden; this is the box under "طلبك". */
  var couponInput = document.getElementById('sm_coupon');
  var couponBtn = document.getElementById('sm_coupon_btn');
  var couponMsg = document.getElementById('sm_coupon_msg');
  var couponSeq = 0;          // ردّ قديم لا يكتب فوق محاولة أحدث
  var couponRejected = '';    // آخر كود رُفض — لا نسأل عنه ثانيةً عند التأكيد

  function couponText(raw) { return toLatin(raw).replace(/\s+/g, '').toUpperCase(); }
  function couponSay(text, kind) {
    if (!couponMsg) return;
    couponMsg.textContent = text || '';
    couponMsg.className = 'sm-coupon-msg' + (text ? ' show' : '') + (kind ? ' ' + kind : '');
  }
  function paintCoupon() {
    if (!couponInput || !couponBtn) return;
    couponInput.readOnly = !!coupon;
    couponBtn.textContent = coupon ? t('إزالة', 'Remove') : t('تطبيق', 'Apply');
    couponBtn.classList.toggle('sm-btn-ghost', !!coupon);
    if (coupon) {
      couponInput.value = coupon.code;
      // السعر قبل وبعد لا «وفّرت»: سطر الخصم بلا ضريبة، ورقمان للخصم يربكان العميل
      couponSay(t('تم تطبيق الكود ✓ السعر صار ', 'Code applied ✓ You pay ') + priceText(dueAmount()) +
                t('بدل ', 'instead of ') + priceText(unitPrice()) + t('ر.س', 'SAR'), 'ok');
    }
  }
  /* رمز STC Pay المعلّق مرتبط بمبلغ دفعته — تغيّر المبلغ يلغيه ويُطلب غيره */
  function setCoupon(c) {
    coupon = c;
    var otp = document.getElementById('sm-stc-otp');
    if (otp) otp.parentNode.removeChild(otp);
    paintPrices();
  }
  function applyCoupon() {
    var code = couponText(couponInput.value);
    if (!code) { couponSay(t('اكتب كود الخصم أولاً.', 'Type your discount code first.'), 'err'); couponInput.focus(); return; }
    var seq = ++couponSeq;
    couponBtn.disabled = true;
    couponSay(t('نتحقق من الكود…', 'Checking the code…'));
    var url = (CFG.verifyUrl || '/api/verify-payment').replace(/\/verify-payment$/, '') + '/coupon?code=' + encodeURIComponent(code);
    fetch(url, { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json().catch(function () { return {}; }); }, function () { return {}; })
      .then(function (d) {
        couponBtn.disabled = false;
        if (seq !== couponSeq) return;
        if (d.ok && d.code && d.percent > 0 && d.percent < 100) { setCoupon({ code: d.code, percent: Number(d.percent) }); return; }
        if (d.ok === false) couponRejected = code;
        couponSay(d.message || t('تعذّر التحقق من الكود الآن — جرّب بعد لحظات.', 'The code could not be checked right now. Please try again in a moment.'), 'err');
      });
  }
  if (couponInput && couponBtn) {
    couponBtn.addEventListener('click', function () {
      if (busy) return;
      if (!coupon) { applyCoupon(); return; }
      setCoupon(null);
      couponInput.value = '';
      couponSay('');
      couponInput.focus();
    });
    // Enter here applies the code; without this it would submit the whole order.
    couponInput.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (!coupon && !couponBtn.disabled) applyCoupon();
    });
    couponInput.addEventListener('input', function () { couponSeq++; couponSay(''); });
  }
  /* كتب كوداً ونسي «تطبيق»: ننبّهه قبل الدفع بدل أن يدفع السعر كاملاً وهو
     يظن أن الخصم طُبّق. والمرفوض لا يوقفه — عرف بالرفض. */
  function couponForgotten() {
    var code = couponInput && !coupon ? couponText(couponInput.value) : '';
    return !!code && code !== couponRejected;
  }

  /* ---------------- 4. Card fields (same behaviour as the Moyasar plugin) ---------------- */
  var ccName = document.getElementById('moyasar_cc_name');
  var ccNumber = document.getElementById('moyasar_cc_number');
  var ccExpiry = document.getElementById('moyasar_cc_expiry');
  var ccCvc = document.getElementById('moyasar_cc_cvc');
  var brandImg = document.getElementById('moyasar_card_brand_img');
  var brandPh = document.getElementById('moyasar_card_brand_placeholder');
  var ICONS = { visa: 'visa', mastercard: 'master-card', mada: 'mada', amex: 'amex', unionpay: 'unionpay' };
  var iconBase = (document.querySelector('.moyasar-supported-brands img') || {}).getAttribute
    ? document.querySelector('.moyasar-supported-brands img').getAttribute('src').replace(/[^\/]+\.svg.*$/, '')
    : 'wp-content/plugins/moyasar/assets/images/';

  // Saudi mada BIN prefixes (published by Saudi Payments); mada cards must be detected
  // before the generic Visa/Mastercard ranges they share.
  var MADA = ('22337902 22337986 22402030 40177800 403024 40545400 406136 406996 40719700 40728100 40739500 407520 409201 ' +
    '410621 410685 410834 412565 417633 419593 420132 421141 42222200 422817 422818 422819 428331 428671 428672 428673 431361 ' +
    '432328 434107 439954 440533 440647 440795 442429 442463 445564 446393 446404 446672 45488707 45501701 455036 455708 457865 ' +
    '457997 458456 462220 468540 468541 468542 468543 474491 483010 483011 483012 484783 486094 486095 486096 489318 489319 ' +
    '49098000 49098001 492464 504300 513213 515079 516138 520058 521076 52166100 524130 524514 524940 529415 529741 530060 ' +
    '531196 535825 535989 536023 537767 53973776 543085 543357 549760 554180 555610 558563 588845 588848 588850 604906 636120 ' +
    '968201 968202 968203 968204 968205 968206 968207 968208 968209 968211 968212').split(' ');

  function brandOf(n) {
    for (var i = 0; i < MADA.length; i++) if (n.indexOf(MADA[i]) === 0) return 'mada';
    if (/^4/.test(n)) return 'visa';
    if (/^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d\d|27[01]\d|2720)/.test(n)) return 'mastercard';
    if (/^3[47]/.test(n)) return 'amex';
    if (/^(58|63|96)/.test(n)) return 'mada';
    if (/^(62|60|81)/.test(n)) return 'unionpay';
    return '';
  }
  // Arabic-Indic (٠-٩) and Persian (۰-۹) digits are common on Saudi keyboards — treat them as 0-9.
  function toLatin(v) {
    return String(v || '').replace(/[\u0660-\u0669]/g, function (c) { return c.charCodeAt(0) - 0x0660; })
                          .replace(/[\u06F0-\u06F9]/g, function (c) { return c.charCodeAt(0) - 0x06F0; });
  }
  function digits(v) { return toLatin(v).replace(/\D/g, ''); }
  function maxLen(n) { return /^3[47]/.test(n) ? 15 : (/^(62|60|81)/.test(n) ? 19 : 16); }

  if (ccNumber) ccNumber.addEventListener('input', function () {
    var n = digits(ccNumber.value);
    n = n.slice(0, maxLen(n));
    var brand = brandOf(n);
    if (brandImg && brandPh) {
      if (brand) { brandImg.src = iconBase + ICONS[brand] + '.svg'; brandImg.style.display = ''; brandPh.style.display = 'none'; }
      else { brandImg.style.display = 'none'; brandPh.style.display = ''; }
    }
    var out = /^3[47]/.test(n)
      ? [n.slice(0, 4), n.slice(4, 10), n.slice(10, 15)].filter(Boolean).join(' ')
      : n.replace(/(\d{4})(?=\d)/g, '$1 ');
    ccNumber.value = out;
  });
  if (ccExpiry) ccExpiry.addEventListener('input', function (e) {
    var v = digits(ccExpiry.value).slice(0, 4);
    if (e.inputType === 'deleteContentBackward' && v.length <= 2) { ccExpiry.value = v; return; }
    if (v.length >= 2) {
      var m = v.slice(0, 2);
      if (parseInt(m, 10) > 12) m = '12';
      ccExpiry.value = m + ' / ' + v.slice(2);
      if (v.length === 4 && ccCvc) ccCvc.focus();
    } else ccExpiry.value = v;
  });
  if (ccCvc) ccCvc.addEventListener('input', function () {
    ccCvc.value = digits(ccCvc.value).slice(0, /^3[47]/.test(digits(ccNumber && ccNumber.value)) ? 4 : 3);
  });

  function luhn(n) {
    var sum = 0, alt = false;
    for (var i = n.length - 1; i >= 0; i--) {
      var d = +n[i];
      if (alt) { d *= 2; if (d > 9) d -= 9; }
      sum += d; alt = !alt;
    }
    return sum % 10 === 0;
  }

  /* ---------------- 5. WooCommerce-style notices + validation ---------------- */
  function clearNotices() {
    Array.prototype.forEach.call(document.querySelectorAll('.woocommerce-NoticeGroup-checkout, .sm-coupon-notice'), function (n) { n.parentNode.removeChild(n); });
  }
  function showNotices(items, where) {
    clearNotices();
    var box = document.createElement('div');
    box.className = 'woocommerce-NoticeGroup woocommerce-NoticeGroup-checkout' + (where ? ' sm-coupon-notice' : '');
    box.innerHTML = '<ul class="woocommerce-error" role="alert"><li>' + items.join('</li><li>') + '</li></ul>';
    if (where) where.insertBefore(box, where.firstChild);
    else {
      // The form starts with the page's blue title band; WooCommerce would prepend the errors above
      // it (under the fixed header). Put them right before the billing / order columns instead.
      var cols = form.querySelector('.woocommerce-billing-fields, #customer_details, .woocommerce-checkout-review-order-table');
      var section = cols && cols.closest('.e-parent');
      if (section && section.parentNode) { box.style.marginTop = '40px'; section.parentNode.insertBefore(box, section); }
      else form.insertBefore(box, form.firstChild);
    }
    var top = box.getBoundingClientRect().top + window.pageYOffset - 120;
    window.scrollTo({ top: top, behavior: 'smooth' });
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function labelOf(row) {
    var l = row.querySelector('label');
    if (!l) return '';
    return l.textContent.replace(/\*|\(اختياري\)|\(optional\)/gi, '').replace(/\s+/g, ' ').trim();
  }
  function setInvalid(row, bad, extraClass) {
    row.classList.toggle('woocommerce-invalid', bad);
    row.classList.toggle('woocommerce-invalid-required-field', bad && !extraClass);
    if (extraClass) row.classList.toggle(extraClass, bad);
    if (!bad) row.classList.add('woocommerce-validated'); else row.classList.remove('woocommerce-validated');
  }
  function val(id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; }
  function normalizePhone(raw) {
    var d = digits(raw);
    if (d.indexOf('966') === 0) d = '0' + d.slice(3);
    if (d.length === 9 && d.charAt(0) === '5') d = '0' + d;
    return d;
  }

  function validate() {
    var errors = [];
    Array.prototype.forEach.call(form.querySelectorAll('.form-row.validate-required'), function (row) {
      if (row.closest('.payment_box')) return;
      var input = row.querySelector('input, select, textarea');
      if (!input) return;
      var empty = !input.value.trim();
      setInvalid(row, empty);
      if (empty) errors.push('<strong>' + esc(labelOf(row)) + '</strong> ' + t('هو حقل مطلوب.', 'is a required field.'));
    });
    var phoneRow = document.getElementById('billing_phone_field');
    if (val('billing_phone') && !/^05\d{8}$/.test(normalizePhone(val('billing_phone')))) {
      if (phoneRow) setInvalid(phoneRow, true, 'woocommerce-invalid-phone');
      errors.push('<strong>' + esc(phoneRow ? labelOf(phoneRow) : t('الهاتف', 'Phone')) + '</strong> ' +
        t('ليس رقم جوال سعودي صحيح (05xxxxxxxx).', 'is not a valid Saudi mobile number (05xxxxxxxx).'));
    }
    var emailRow = document.getElementById('billing_email_field');
    if (val('billing_email') && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val('billing_email'))) {
      if (emailRow) setInvalid(emailRow, true, 'woocommerce-invalid-email');
      errors.push(t('عنوان البريد الإلكتروني غير صالح.', 'Invalid billing email address.'));
    }
    var pc = val('billing_postcode');
    if (pc && (!country || country.value === 'SA') && !/^\d{5}$/.test(toLatin(pc).replace(/\s/g, ''))) {
      var pcRow = document.getElementById('billing_postcode_field');
      if (pcRow) setInvalid(pcRow, true, 'woocommerce-invalid-postcode');
      errors.push(t('الرمز البريدي غير صالح — 5 أرقام.', 'Please enter a valid postcode (5 digits).'));
    }

    if (couponForgotten()) {
      errors.push(t('كتبت كود خصم ولم يُطبَّق بعد — اضغط «تطبيق»، أو امسح الكود لتكمل بدونه.', 'You typed a discount code but did not apply it. Press “Apply”, or clear it to continue without it.'));
    }

    var method = selectedMethod();
    if (!method) errors.push(t('يرجى اختيار طريقة الدفع.', 'Please select a payment method.'));
    if (method === 'moyasar_cc') {
      var n = digits(ccNumber && ccNumber.value);
      var exp = digits(ccExpiry && ccExpiry.value);
      var cvc = digits(ccCvc && ccCvc.value);
      if (!val('moyasar_cc_name') || !n || !exp || !cvc) {
        errors.push(t('فضلاً أكمل جميع حقول البطاقة.', 'Please complete all card fields.'));
      } else {
        if (n.length < 15 || !luhn(n) || !brandOf(n)) errors.push(t('رقم البطاقة غير صحيح.', 'The card number is invalid.'));
        var mm = parseInt(exp.slice(0, 2), 10), yy = parseInt(exp.slice(2, 4), 10);
        var now = new Date(), cy = now.getFullYear() % 100, cm = now.getMonth() + 1;
        if (exp.length !== 4 || mm < 1 || mm > 12 || yy < cy || (yy === cy && mm < cm)) {
          errors.push(t('تاريخ الانتهاء غير صحيح.', 'The expiry date is invalid.'));
        }
        if (cvc.length !== (/^3[47]/.test(n) ? 4 : 3)) errors.push(t('رمز التحقق (CVC) غير صحيح.', 'The security code (CVC) is invalid.'));
      }
    }
    if (method === 'moyasar_stc_pay' && !/^05\d{8}$/.test(normalizePhone(val('moyasar_stc_pay_mobile')))) {
      errors.push(t('فضلاً أدخل رقم جوال STC Bank صحيح (05xxxxxxxx).', 'Please enter a valid STC Bank mobile number (05xxxxxxxx).'));
    }
    return errors;
  }

  // Clear a field's red state as soon as it is corrected (WooCommerce does this on change).
  form.addEventListener('input', function (e) {
    var row = e.target.closest && e.target.closest('.form-row');
    if (row && row.classList.contains('woocommerce-invalid') && e.target.value.trim()) {
      row.classList.remove('woocommerce-invalid', 'woocommerce-invalid-required-field', 'woocommerce-invalid-phone', 'woocommerce-invalid-email', 'woocommerce-invalid-postcode');
    }
  });

  /* ---------------- 6. Order + hand-off ---------------- */
  function collectOrder(method) {
    var name = [val('billing_first_name'), val('billing_last_name')].filter(Boolean).join(' ');
    var countryName = country && country.selectedIndex >= 0 ? country.options[country.selectedIndex].text : '';
    return {
      // same fields as the project's booking.js → payment.js → server contract
      name: name,
      phone: normalizePhone(val('billing_phone')),
      email: val('billing_email'),
      city: val('billing_city'),
      district: [val('billing_address_1'), val('billing_address_2'), val('billing_state'), val('billing_postcode')].filter(Boolean).join('، '),
      lat: quote ? String(quote.lat) : '',
      lng: quote ? String(quote.lng) : '',
      mapUrl: quote ? 'https://www.google.com/maps/search/?api=1&query=' + quote.lat + ',' + quote.lng : '',
      note: val('order_comments'),
      packageId: key,
      packageLabel: t(pkg.ar, pkg.en),
      packageLabelAr: pkg.ar,
      packageLabelEn: pkg.en,
      amount: dueAmount(),
      coupon: coupon ? coupon.code : '',
      couponPercent: coupon ? coupon.percent : 0,
      amountBefore: unitPrice(),
      currency: 'SAR',
      // shown on the WooCommerce "order received" page
      method: method,
      orderNo: String(Date.now()).slice(-6),
      createdAt: new Date().toISOString(),
      billing: {
        firstName: val('billing_first_name'), lastName: val('billing_last_name'), company: val('billing_company'),
        country: countryName, address1: val('billing_address_1'), address2: val('billing_address_2'),
        city: val('billing_city'), state: val('billing_state'), postcode: val('billing_postcode'),
        phone: val('billing_phone'), email: val('billing_email')
      }
    };
  }
  function saveOrder(order) {
    var s = JSON.stringify(order);
    try { sessionStorage.setItem('sm-last-order', s); } catch (e) {}
    try { localStorage.setItem('sm-last-order', s); } catch (e) {}
  }
  /* Cash on delivery → POST /api/cod-order (server/verify-payment.js) → new customer in the
     admin dashboard. The id is made here once per order, so a retry never creates a second one. */
  function sendCodOrder(order) {
    var url = (CFG.verifyUrl || '/api/verify-payment').replace(/\/verify-payment$/, '') + '/cod-order';
    order.leadId = order.leadId || 'cod-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 8000);
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({
        id: order.leadId, packageId: order.packageId, orderNo: order.orderNo,
        name: order.name, phone: order.phone, email: order.email,
        city: order.city, district: order.district, note: order.note,
        // السيرفر يعيد حساب السعر من هذه الإحداثيات — لا يثق بالمبلغ المعروض
        lat: order.lat, lng: order.lng, mapUrl: order.mapUrl,
        coupon: order.coupon
      }),
      signal: ctrl ? ctrl.signal : undefined
    })
      .then(function (r) {
        if (r.ok) return { saved: true };
        return r.json().catch(function () { return {}; })
          .then(function (d) { return { saved: false, couponError: d.error === 'coupon_invalid' ? d.message : '' }; });
      }, function () { return { saved: false }; })
      .then(function (res) { clearTimeout(timer); return res; });
  }

  function receivedUrl(extra) {
    var base = window.location.href.replace(/[?#].*$/, '').replace(/[^\/]*$/, '');
    return base + 'order-received.html' + (extra || '');
  }

  var placeBtn = document.getElementById('place_order');
  var busy = false;
  function block(on) {
    busy = on;
    if (placeBtn) placeBtn.disabled = on;
    if (!$ || !$.fn.block) return;
    if (on) $(form).addClass('processing').block({ message: null, overlayCSS: { background: '#fff', opacity: 0.6 } });
    else $(form).removeClass('processing').unblock();
  }

  function moyasarPayment(order, source) {
    var keyPk = (CFG.publishableKey || '').trim();
    if (keyPk.indexOf('pk_') !== 0) {
      return Promise.reject({ message: t('بوابة الدفع غير مهيأة بعد. تواصل معنا عبر واتساب لإتمام الحجز.', 'The payment gateway is not configured yet. Please contact us on WhatsApp to complete your booking.') });
    }
    var body = {
      publishable_api_key: keyPk,
      amount: Math.round(order.amount * 100), // halalas
      currency: 'SAR',
      description: order.packageLabelAr + ' — ' + order.name + ' — ' + order.phone,
      callback_url: receivedUrl(),
      source: source,
      metadata: {
        name: order.name, phone: order.phone, email: order.email || '',
        package: order.packageId, package_label: order.packageLabelAr,
        city: order.city || '', district: order.district || '',
        // الموقع يسافر مع الدفعة ليعيد السيرفر حساب سعرها عند التحقّق
        lat: order.lat || '', lng: order.lng || '', map_url: order.mapUrl || '',
        note: order.note || '',
        order_no: order.orderNo,
        coupon: order.coupon || ''
      }
    };
    return fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (data) {
          if (!r.ok) return Promise.reject(data);
          return data;
        });
      });
  }
  function apiMessage(err) {
    if (!err) return t('خطأ في الاتصال. حاول مرة أخرى.', 'Connection error. Please try again.');
    var parts = [];
    if (err.message) parts.push(esc(err.message));
    if (err.errors) Object.keys(err.errors).forEach(function (k) { parts.push(esc([].concat(err.errors[k]).join(' '))); });
    if (err.source && err.source.message) parts.push(esc(err.source.message));
    return parts.length ? parts.join('<br>') : t('تعذّر إتمام الدفع. حاول مرة أخرى.', 'The payment could not be completed. Please try again.');
  }

  function goToPayment(payment) {
    try { sessionStorage.setItem('sm-payment-id', payment.id); localStorage.setItem('sm-payment-id', payment.id); } catch (e) {}
    if (payment.status === 'initiated' && payment.source && payment.source.transaction_url) {
      window.location.href = payment.source.transaction_url; // 3-D Secure page → back to order-received.html
    } else {
      window.location.href = receivedUrl('?id=' + encodeURIComponent(payment.id) + '&status=' + encodeURIComponent(payment.status || ''));
    }
  }

  /* STC Pay: Moyasar sends an OTP to the customer's phone; it is confirmed here. */
  function stcOtpStep(payment) {
    var box = document.querySelector('.payment_box.payment_method_moyasar_stc_pay');
    var old = document.getElementById('sm-stc-otp');
    if (old) old.parentNode.removeChild(old);
    var wrap = document.createElement('fieldset');
    wrap.id = 'sm-stc-otp';
    wrap.className = 'wc-payment-form';
    wrap.innerHTML =
      '<p>' + t('أدخل رمز التحقق المرسل إلى جوالك.', 'Enter the verification code sent to your phone.') + '</p>' +
      '<div class="form-row form-row-wide"><label for="sm_stc_otp">' + t('رمز التحقق', 'Verification code') + ' <span class="required">*</span></label>' +
      '<input id="sm_stc_otp" type="text" class="input-text" inputmode="numeric" autocomplete="one-time-code" dir="ltr" placeholder="••••••"></div>' +
      '<p class="form-row"><button type="button" class="button alt" id="sm_stc_confirm">' + t('تأكيد الدفع', 'Confirm payment') + '</button></p>' +
      '<div class="clear"></div>';
    box.appendChild(wrap);
    var input = document.getElementById('sm_stc_otp');
    var btn = document.getElementById('sm_stc_confirm');
    input.focus();
    function confirmOtp() {
      var otp = digits(input.value);
      if (!otp) { showNotices([t('فضلاً أدخل رمز التحقق.', 'Please enter the verification code.')]); return; }
      btn.disabled = true;
      block(true);
      fetch(payment.source.transaction_url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, body: JSON.stringify({ otp_value: otp }) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) return Promise.reject(d); return d; }); })
        .then(function (paid) {
          window.location.href = receivedUrl('?id=' + encodeURIComponent(paid.id || payment.id) + '&status=' + encodeURIComponent(paid.status || ''));
        })
        .catch(function (err) {
          block(false);
          btn.disabled = false;
          showNotices([apiMessage(err)]);
        });
    }
    btn.addEventListener('click', confirmOtp);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); confirmOtp(); } });
  }

  /* ---------------- 7. Apple Pay (same flow as the live Moyasar plugin) ----------------
     Choosing Apple Pay swaps "تأكيد الطلب" for Apple's button. Its click opens the Apple Pay sheet;
     Moyasar validates us as the merchant (its Apple certificate + our publishable key), and the
     authorized token becomes a normal Moyasar payment → order-received.html → server verification. */
  var APPLE = { // the live plugin's settings on sammaty.sa (moyasar_apple_params)
    networks: ['visa', 'masterCard', 'mada', 'amex', 'chinaUnionPay'],
    height: 44, radius: 5
  };
  var appleBox = document.getElementById('moyasar-apple-pay-button-container');

  function toggleApplePayButton() {
    if (!appleReady || !appleBox || !placeBtn) return;
    var on = selectedMethod() === 'moyasar_apple_pay';
    placeBtn.style.display = on ? 'none' : '';
    if (on) {
      if (appleBox.parentNode !== placeBtn.parentNode) placeBtn.parentNode.appendChild(appleBox);
      if (!appleBox.querySelector('apple-pay-button')) {
        var btn = document.createElement('apple-pay-button');
        btn.setAttribute('buttonstyle', 'black');
        btn.setAttribute('type', 'plain');
        btn.setAttribute('locale', en ? 'en-US' : 'ar-SA');
        btn.setAttribute('role', 'button');
        btn.setAttribute('tabindex', '0');
        btn.setAttribute('style', '--apple-pay-button-height: ' + APPLE.height + 'px; --apple-pay-button-width: 100%; ' +
          '--apple-pay-button-border-radius: ' + APPLE.radius + 'px; border-radius: ' + APPLE.radius + 'px; width: 100%; display: inline-block; cursor: pointer;');
        btn.addEventListener('click', startApplePay);
        btn.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') startApplePay(e); });
        appleBox.appendChild(btn);
      }
    }
    appleBox.style.display = on ? '' : 'none';
  }

  function startApplePay(e) {
    if (e) e.preventDefault();
    if (busy) return;
    clearNotices();
    var errors = validate();
    if (errors.length) { showNotices(errors); return; }

    var order = collectOrder('moyasar_apple_pay');
    var label = CFG.applePay.label || 'Sammaty Care';
    var session;
    try {
      // Must be created inside the click itself — Safari refuses a session started later.
      session = new window.ApplePaySession(6, {
        countryCode: CFG.applePay.country || 'SA',
        currencyCode: 'SAR',
        supportedNetworks: APPLE.networks,
        supportedCountries: ['SA'],
        merchantCapabilities: ['supports3DS', 'supportsDebit', 'supportsCredit'],
        total: { label: label, amount: order.amount.toFixed(2) }
      });
    } catch (err) {
      showNotices([t('تعذّر تشغيل أبل باي. اختر طريقة دفع أخرى.', 'Apple Pay could not start. Please choose another payment method.')]);
      return;
    }

    session.onvalidatemerchant = function (ev) {
      fetch(CFG.applePay.validationUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          validation_url: ev.validationURL,
          display_name: label,
          domain_name: window.location.hostname,
          publishable_api_key: (CFG.publishableKey || '').trim()
        })
      })
        .then(function (r) { if (!r.ok) throw new Error('validation ' + r.status); return r.json(); })
        .then(function (merchantSession) { session.completeMerchantValidation(merchantSession); })
        .catch(function () {
          try { session.abort(); } catch (x) {}
          showNotices([t('فشل التحقق من تاجر Apple Pay', 'Apple Pay merchant validation failed')]);
        });
    };

    session.onpaymentauthorized = function (ev) {
      block(true);
      saveOrder(order);
      moyasarPayment(order, { type: 'applepay', token: JSON.stringify(ev.payment.token) })
        .then(function (payment) {
          var ok = payment.status === 'paid' || payment.status === 'authorized' || payment.status === 'captured';
          session.completePayment(ok ? window.ApplePaySession.STATUS_SUCCESS : window.ApplePaySession.STATUS_FAILURE);
          if (ok) { goToPayment(payment); return; }
          block(false);
          showNotices([apiMessage(payment)]);
        })
        .catch(function (err) {
          session.completePayment(window.ApplePaySession.STATUS_FAILURE);
          block(false);
          showNotices([apiMessage(err)]);
        });
    };

    session.oncancel = function () { block(false); };
    session.begin();
  }
  toggleApplePayButton();

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (busy) return;
    clearNotices();
    var errors = validate();
    if (errors.length) { showNotices(errors); return; }

    var method = selectedMethod();
    if (method === 'moyasar_apple_pay') {
      // Enter pressed in a field: Apple Pay can only start from its own button.
      showNotices([t('اضغط زر Apple Pay لإتمام الدفع.', 'Press the Apple Pay button to complete the payment.')]);
      return;
    }
    var order = collectOrder(method);
    saveOrder(order);

    if (method === 'cod') {
      // No payment proves this order, so the team only hears of it from here: send it to the
      // admin dashboard first. Best effort — a slow or missing server never blocks the customer.
      block(true);
      sendCodOrder(order).then(function (res) {
        if (res.couponError) {
          // The code was switched off after it was applied: show the real price before confirming.
          block(false);
          couponRejected = order.coupon;
          setCoupon(null);
          couponSay(res.couponError, 'err');
          showNotices([esc(res.couponError) + t(' — رجع السعر بدون خصم. راجع الإجمالي ثم أكّد الطلب.', ' — the price is back to normal. Check the total, then confirm the order.')]);
          return;
        }
        order.leadSaved = res.saved;
        saveOrder(order);
        window.location.href = receivedUrl('?method=cod');
      });
      return;
    }

    block(true);
    var source = method === 'moyasar_stc_pay'
      ? { type: 'stcpay', mobile: normalizePhone(val('moyasar_stc_pay_mobile')) }
      : {
          type: 'creditcard',
          name: val('moyasar_cc_name'),
          number: digits(ccNumber.value),
          month: digits(ccExpiry.value).slice(0, 2),
          year: '20' + digits(ccExpiry.value).slice(2, 4),
          cvc: digits(ccCvc.value)
        };

    moyasarPayment(order, source)
      .then(function (payment) {
        if (method === 'moyasar_stc_pay' && payment.status === 'initiated' && payment.source && payment.source.transaction_url) {
          try { sessionStorage.setItem('sm-payment-id', payment.id); } catch (e2) {}
          block(false);
          stcOtpStep(payment);
          return;
        }
        if (payment.status === 'failed') {
          block(false);
          showNotices([apiMessage(payment)]);
          return;
        }
        goToPayment(payment);
      })
      .catch(function (err) {
        block(false);
        showNotices([apiMessage(err)]);
      });
  });

  // keep the WhatsApp number handy for the "order received" page
  window.SAMMATY_WA = WA_NUMBER;
})();
