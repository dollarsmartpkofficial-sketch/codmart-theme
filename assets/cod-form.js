/* ==========================================================================
   COD quick order form

   Collects the shopper's details, then hands them to Shopify's checkout via
   a cart permalink with the address pre-filled. The order is created by
   Shopify itself — this file never touches an API or stores anything.
   ========================================================================== */
(function () {
  'use strict';

  var form = document.querySelector('[data-cod-form]');
  if (!form) return;

  /* Resolved per call, not once at load: section scripts and global.js are all
     deferred, so load order depends on where each <script> sits in the page. */
  function money(cents) {
    var fn = window.theme && window.theme.formatMoney;
    return fn ? fn(cents) : (cents / 100).toFixed(2);
  }

  function strings() {
    return (window.theme && window.theme.strings) || {};
  }

  var unitPrice = parseInt(form.dataset.variantPrice, 10) || 0;
  var variantId = form.dataset.variantId;
  var freeThreshold = parseInt(form.dataset.freeThreshold, 10) || 0;
  var shipRate = parseInt(form.dataset.shipRate, 10) || 0;

  var state = { qty: 1, discount: 0 };

  /* ---------- offers ---------- */
  var offers = Array.prototype.slice.call(form.querySelectorAll('[data-cod-offer]'));

  offers.forEach(function (btn) {
    if (btn.getAttribute('aria-checked') === 'true') {
      state.qty = parseInt(btn.dataset.qty, 10) || 1;
      state.discount = parseInt(btn.dataset.discount, 10) || 0;
    }
    btn.addEventListener('click', function () {
      offers.forEach(function (b) { b.setAttribute('aria-checked', 'false'); });
      btn.setAttribute('aria-checked', 'true');
      state.qty = parseInt(btn.dataset.qty, 10) || 1;
      state.discount = parseInt(btn.dataset.discount, 10) || 0;
      renderSummary();
    });
  });

  /* ---------- summary ---------- */
  var el = {
    line: form.querySelector('[data-summary-line]'),
    price: form.querySelector('[data-summary-price]'),
    discountRow: form.querySelector('[data-summary-discount]'),
    discountValue: form.querySelector('[data-summary-discount-value]'),
    shippingRow: form.querySelector('[data-summary-shipping]'),
    shippingValue: form.querySelector('[data-summary-shipping-value]'),
    total: form.querySelector('[data-summary-total]')
  };

  function totals() {
    var full = unitPrice * state.qty;
    var discount = Math.round((full * state.discount) / 100);
    var subtotal = full - discount;
    var shipping = freeThreshold > 0 && subtotal >= freeThreshold ? 0 : shipRate;
    return { full: full, discount: discount, subtotal: subtotal, shipping: shipping, total: subtotal + shipping };
  }

  function renderSummary() {
    var t = totals();

    if (el.line) el.line.textContent = el.line.textContent.replace(/^\d+\s*×/, state.qty + ' ×');
    if (el.price) el.price.textContent = money(t.full);

    if (el.discountRow) {
      el.discountRow.hidden = t.discount === 0;
      if (el.discountValue) el.discountValue.textContent = '− ' + money(t.discount);
    }

    if (el.shippingRow) {
      el.shippingRow.classList.toggle('order-summary__row--free', t.shipping === 0);
      if (el.shippingValue) {
        el.shippingValue.textContent = t.shipping === 0
          ? (strings().shippingFree || 'FREE')
          : money(t.shipping);
      }
    }

    if (el.total) el.total.textContent = money(t.total);
  }

  /* ---------- quantity stepper ----------
     Stands in for the offer tiers when those are switched off. It drives the
     same state.qty the tiers do, so the summary and the checkout link need to
     know nothing about which control the shopper was given. */
  var qtyInput = form.querySelector('[data-cod-qty-input]');

  if (qtyInput) {
    var readQty = function () {
      return Math.max(1, parseInt(qtyInput.value, 10) || 1);
    };

    var applyQty = function (next) {
      qtyInput.value = next;
      state.qty = next;
      state.discount = 0;
      renderSummary();
    };

    form.addEventListener('click', function (e) {
      if (e.target.closest('[data-cod-qty-minus]')) applyQty(Math.max(1, readQty() - 1));
      if (e.target.closest('[data-cod-qty-plus]')) applyQty(readQty() + 1);
    });

    qtyInput.addEventListener('input', function () { applyQty(readQty()); });

    /* Guard the blank field a shopper leaves behind while retyping. */
    qtyInput.addEventListener('blur', function () { applyQty(readQty()); });

    state.qty = readQty();
  }

  /* ---------- validation ---------- */
  function fieldOf(input) { return input.closest('.field'); }

  function setError(input, on) {
    var wrap = fieldOf(input);
    if (!wrap) return;
    wrap.classList.toggle('has-error', on);
    var msg = wrap.querySelector('.error');
    if (msg) msg.hidden = !on;
    input.setAttribute('aria-invalid', on ? 'true' : 'false');
  }

  function validate() {
    var ok = true;
    var firstBad = null;

    form.querySelectorAll('input[required], select[required], textarea[required]').forEach(function (input) {
      var value = input.value.trim();
      var bad = value === '';

      if (!bad && input.name === 'phone') {
        // Accept local (03001234567) and international (+92 300 1234567) forms.
        bad = !/^03\d{9}$/.test(value.replace(/\D/g, '').replace(/^92/, '0'));
      }

      setError(input, bad);
      if (bad) { ok = false; firstBad = firstBad || input; }
    });

    /* Stricter than the usual "something@something.something": a stray dot or
       a leading dash passes that and is then rejected further down the line,
       where the shopper has no way to fix it. */
    var email = form.querySelector('input[name="email"]');
    if (email && email.value.trim() !== '') {
      var value = email.value.trim().toLowerCase();
      var badEmail = !/^[a-z0-9._%+-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/.test(value)
        || value.indexOf('..') !== -1;
      setError(email, badEmail);
      if (badEmail) { ok = false; firstBad = firstBad || email; }
      if (!badEmail) email.value = value;
    }

    if (firstBad) firstBad.focus();
    return ok;
  }

  /* Clear the error as soon as the shopper starts fixing it. */
  form.addEventListener('input', function (e) {
    if (e.target.matches('input, select, textarea')) {
      var wrap = fieldOf(e.target);
      if (wrap && wrap.classList.contains('has-error')) setError(e.target, false);
    }
  });

  /* ---------- checkout ---------- */
  function value(name) {
    var input = form.querySelector('[name="' + name + '"]');
    return input ? input.value.trim() : '';
  }

  function buildCheckoutUrl() {
    var params = [];
    function add(key, val) {
      if (val) params.push(encodeURIComponent(key) + '=' + encodeURIComponent(val));
    }

    /* Checkout requires a last name and treats the first as optional, so the
       whole name goes in one field. Splitting on a space is wrong here: a
       shopper who enters "Ahmed" has nothing left for the second field, and
       repeating the first name prints "Ahmed Ahmed" on the shipping label. */
    add('checkout[shipping_address][last_name]', value('name'));
    add('checkout[shipping_address][address1]', value('address'));
    add('checkout[shipping_address][city]', value('city'));
    add('checkout[shipping_address][country]', form.dataset.country || '');

    /* The email is deliberately not sent. Shopify validates it more strictly
       than any client-side check can predict, and a value it dislikes fails
       the whole permalink with a "Cart Error: Email is invalid" page that has
       no way back to the shop. This path is the fallback for when placing the
       order outright fails; it has to survive anything the shopper typed.
       Leaving it out costs one field on checkout and cannot dead-end. */

    /* Shopify documents the address fields but not the phone. Send it under
       both spellings — whichever the checkout recognises wins, and the other
       is ignored. Without it the shopper retypes a number they just gave us,
       and the delivery method blocks until they do. */
    add('checkout[shipping_address][phone]', value('phone'));
    add('checkout[phone]', value('phone'));

    // Tags the order so the merchant can see it came from this form.
    add('attributes[Order Source]', 'COD Quick Form');
    add('attributes[Phone]', value('phone'));
    add('attributes[City]', value('city'));
    if (value('notes')) add('note', value('notes'));

    return '/cart/' + variantId + ':' + state.qty + '?' + params.join('&');
  }

  function goToCheckout() {
    try {
      window.location.href = buildCheckoutUrl();
    } catch (e) {
      submit.removeAttribute('aria-disabled');
      console.error('[cod-form]', e);
    }
  }

  /* Placing the order outright needs a service that holds an admin token, so
     it lives outside the theme; Shopify grants order creation to apps only.
     Whenever that service is absent, unreachable or unhappy, the shopper is
     handed to checkout exactly as before. A shopper who has typed their
     address must never be left holding nothing. */
  function placeOrder() {
    var endpoint = (form.dataset.orderEndpoint || '').trim();
    if (!endpoint) { goToCheckout(); return; }

    var payload = {
      name: value('name'),
      phone: value('phone'),
      address: value('address'),
      city: value('city'),
      email: value('email'),
      items: [{
        product_id: form.dataset.productId,
        variant_id: variantId,
        quantity: state.qty
      }]
    };

    /* Long enough for a cold serverless start, short enough that nobody is
       left staring at a spinner deciding the shop is broken. */
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = setTimeout(function () { if (controller) controller.abort(); }, 12000);

    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller ? controller.signal : undefined
    })
      .then(function (res) {
        return res.json().then(function (body) { return { ok: res.ok, status: res.status, body: body }; });
      })
      .then(function (r) {
        clearTimeout(timer);
        if (r.ok && r.body && r.body.order_number) { showDone(r.body); return; }
        if (r.status >= 400 && r.status < 500) {
          var note = form.querySelector('[data-cod-error]');
          if (note) { note.textContent = (r.body && r.body.error) || strings().codFailed || 'Please check your details.'; note.hidden = !note.textContent; }
          if (submit) submit.removeAttribute('aria-disabled');
          return;
        }
        throw new Error((r.body && r.body.error) || 'rejected');
      })
      .catch(function (err) {
        clearTimeout(timer);
        console.error('[cod-form] order service:', err && err.message);
        goToCheckout();
      });
  }

  function showDone(order) {
    var done = document.querySelector('[data-cod-done]');
    if (!done) { goToCheckout(); return; }

    var num = done.querySelector('[data-cod-done-number]');
    if (num) num.textContent = order.order_number;

    /* The panel is a child of the form, so hiding the form would hide the
       confirmation with it — the shopper would be left on the page they
       started from with no sign the order had gone through, and would
       reasonably send it again. Only the parts being replaced are hidden. */
    ['.cod-form__head', '.cod-form__body'].forEach(function (sel) {
      var part = form.querySelector(sel);
      if (part) part.hidden = true;
    });
    done.hidden = false;

    /* The ad platforms read this from the browser, and this shopper never
       reaches the checkout page that would normally report it. Without these
       the campaigns keep spending against conversions they cannot see. */
    var total = typeof order.total === 'number' ? order.total : 0;
    if (typeof window.fbq === 'function') {
      window.fbq('track', 'Purchase', { value: total, currency: 'PKR' });
    }
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'purchase', {
        transaction_id: order.order_number,
        value: total,
        currency: 'PKR'
      });
    }

    done.scrollIntoView({ block: 'nearest' });
  }

  var submit = form.querySelector('[data-cod-submit]');
  if (submit) {
    submit.addEventListener('click', function () {
      if (!validate()) return;
      submit.setAttribute('aria-disabled', 'true');
      placeOrder();
    });
  }

  /* Keep the form in sync when the shopper switches variant. */
  document.addEventListener('variant:changed', function (e) {
    if (!e.detail || !e.detail.variant) return;
    var variant = e.detail.variant;
    variantId = variant.id;
    unitPrice = variant.price;
    form.dataset.variantId = variantId;

    /* The thumbnail row names a variant and a price; leaving those on the
       previous selection would have the shopper confirming an order for
       something other than what the summary below is charging them for. */
    var itemPrice = form.querySelector('[data-cod-item-price]');
    if (itemPrice) itemPrice.textContent = money(unitPrice);

    var itemVariant = form.querySelector('[data-cod-item-variant]');
    if (itemVariant && variant.title) itemVariant.textContent = variant.title;

    var itemImage = form.querySelector('.cod-item__img');
    if (itemImage && variant.featured_image && variant.featured_image.src) {
      itemImage.removeAttribute('srcset');
      itemImage.src = variant.featured_image.src;
    }

    renderSummary();
  });

  renderSummary();
})();
