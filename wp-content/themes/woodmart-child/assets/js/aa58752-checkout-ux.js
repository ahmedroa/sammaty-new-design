(function ($) {
  'use strict';
  if (typeof aa58752CheckoutUX === 'undefined') return;
  var map = aa58752CheckoutUX.errorMap || {};
  var i18n = aa58752CheckoutUX.i18n || {};

  function friendly(msg) {
    if (!msg) return msg;
    var raw = String(msg).replace(/<[^>]+>/g, '').trim();
    var upper = raw.toUpperCase();
    for (var code in map) {
      if (!Object.prototype.hasOwnProperty.call(map, code)) continue;
      if (upper === String(code).toUpperCase() || upper.indexOf(String(code).toUpperCase()) !== -1) {
        return map[code];
      }
    }
    if (/^[A-Z0-9 _:\-]{3,40}$/.test(raw)) {
      return i18n.payment || raw;
    }
    return raw;
  }

  function clearFieldErrors($form) {
    $form.find('.aa58752-field-error').remove();
    $form.find('.aa58752-invalid').removeClass('aa58752-invalid');
    $form.find('.aa58752-field').removeClass('woocommerce-invalid');
  }

  function placeFieldError($fieldWrap, message) {
    if (!$fieldWrap.length) return false;
    $fieldWrap.addClass('woocommerce-invalid');
    $fieldWrap.find('input,select,textarea').addClass('aa58752-invalid');
    $fieldWrap.find('.aa58752-field-error').remove();
    $('<div class="aa58752-field-error" role="alert"/>').text(message).appendTo($fieldWrap);
    return true;
  }

  function fieldWrapForKey(key) {
    var $byId = $('#' + key + '_field');
    if ($byId.length) return $byId;
    var $byName = $('[name="' + key + '"]').closest('.form-row, .aa58752-field, p');
    return $byName;
  }

  function relocateNotices($form) {
    var $group = $('.woocommerce-NoticeGroup-checkout, .woocommerce-Notices-Wrapper').first();
    if (!$group.length) return;

    var $errors = $group.find('.woocommerce-error li, .woocommerce-error').first().is('ul')
      ? $group.find('.woocommerce-error li')
      : $group.find('.woocommerce-error');

    if (!$errors.length) {
      // sometimes the ul itself is the error list
      $errors = $group.find('ul.woocommerce-error > li');
    }
    if (!$errors.length) return;

    clearFieldErrors($form);
    var paymentMsgs = [];
    var anyField = false;

    $errors.each(function () {
      var $li = $(this);
      var text = friendly($li.text());
      var key = null;

      // Woo often sets data-id="billing_email" on li
      key = $li.attr('data-id') || $li.data('id') || null;
      if (!key) {
        var m = String($li.html() || '').match(/name="([^"]+)"/);
        if (m) key = m[1];
      }
      // Parse common "Billing First name is a required field." patterns → billing_first_name
      if (!key) {
        var t = $li.text();
        var mapKeys = {
          'first name': 'billing_first_name',
          'last name': 'billing_last_name',
          'email': 'billing_email',
          'phone': 'billing_phone',
          'الاسم الأول': 'billing_first_name',
          'الاسم الأخير': 'billing_last_name',
          'البريد': 'billing_email',
          'الهاتف': 'billing_phone',
          'الجوال': 'billing_phone',
          'العنوان': 'billing_address_1',
          'المدينة': 'billing_city',
        };
        for (var label in mapKeys) {
          if (t.toLowerCase().indexOf(label) !== -1 || t.indexOf(label) !== -1) {
            key = mapKeys[label];
            break;
          }
        }
      }

      if (key) {
        var $wrap = fieldWrapForKey(key);
        if (placeFieldError($wrap, text || i18n.required)) {
          anyField = true;
          return;
        }
      }

      // Payment / gateway errors → under payment section
      paymentMsgs.push(text);
    });

    var $payBox = $('#payment, .woocommerce-checkout-payment, #order_review').first();
    $payBox.find('.aa58752-payment-errors').remove();
    if (paymentMsgs.length) {
      var $box = $('<div class="aa58752-payment-errors" role="alert"><ul></ul></div>');
      paymentMsgs.forEach(function (m) {
        $box.find('ul').append($('<li/>').text(m));
      });
      if ($payBox.length) {
        $payBox.prepend($box);
      } else {
        $form.prepend($box);
      }
    }

    if (anyField || paymentMsgs.length) {
      $group.addClass('aa58752-relocated-away');
      $('body').addClass('aa58752-ux-active');
    }
  }

  function onCheckoutError() {
    var $form = $('form.checkout');
    setTimeout(function () {
      relocateNotices($form);
    }, 30);
  }

  $(document.body).on('checkout_error', onCheckoutError);
  $(document.body).on('updated_checkout', function () {
    // re-bind after fragments
  });

  // Also catch native HTML5 / empty required blur
  $(document).on('blur', 'form.checkout .aa58752-input, form.checkout input, form.checkout select, form.checkout textarea', function () {
    var $el = $(this);
    if (!$el.prop('required') && !$el.closest('.validate-required').length) return;
    var $wrap = $el.closest('.form-row, .aa58752-field, p');
    if (!$el.val()) {
      placeFieldError($wrap, i18n.required || 'Required');
    } else {
      $wrap.find('.aa58752-field-error').remove();
      $el.removeClass('aa58752-invalid');
      $wrap.removeClass('woocommerce-invalid');
    }
  });

  // Translate any leftover payment error text nodes after AJAX
  $(document).ajaxComplete(function (_e, _xhr, settings) {
    if (!settings || !settings.url) return;
    if (String(settings.url).indexOf('wc-ajax=checkout') === -1 && String(settings.url).indexOf('checkout') === -1) return;
    setTimeout(function () {
      relocateNotices($('form.checkout'));
      $('.aa58752-payment-errors li, .woocommerce-error li').each(function () {
        var $t = $(this);
        var f = friendly($t.text());
        if (f && f !== $t.text()) $t.text(f);
      });
    }, 50);
  });
})(jQuery);
