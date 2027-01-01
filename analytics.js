/* Shared GA4 lead and contact tracking. Never send form field values to Analytics. */
(function () {
  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== 'function') {
    window.gtag = function () { window.dataLayer.push(arguments); };
  }

  var host = location.hostname;
  var query = new URLSearchParams(location.search);
  var internal = host !== 'trainingzoneutah.com' && host !== 'www.trainingzoneutah.com';

  try {
    var flag = query.get('tz_internal');
    if (flag === '1' || flag === '0') {
      var domain = (host === 'trainingzoneutah.com' || host === 'www.trainingzoneutah.com') ? '; Domain=trainingzoneutah.com; Secure' : '';
      document.cookie = 'tz_internal=' + (flag === '1' ? '1' : '') + '; Path=/; SameSite=Lax; Max-Age=' + (flag === '1' ? '31536000' : '0') + domain;
      if (flag === '1') internal = true;
    } else if (/(?:^|;\s*)tz_internal=1(?:;|$)/.test(document.cookie)) {
      internal = true;
    }
  } catch (e) {}

  var privateParams = /^(name|parent_name|contact_name|first_name|last_name|email|email_address|phone|phone_number|cell|message|body|athlete_age|best_times|token|access_token|refresh_token|password)$/i;
  function cleanUrl(value) {
    if (!value) return value;
    try {
      var url = new URL(value);
      var changed = false;
      Array.from(url.searchParams.keys()).forEach(function (key) {
        if (privateParams.test(key)) {
          url.searchParams.delete(key);
          changed = true;
        }
      });
      return changed ? url.toString() : value;
    } catch (e) {
      return value;
    }
  }

  var defaults = {};
  if (internal) defaults.traffic_type = 'internal';
  var current = location.href;
  var cleanCurrent = cleanUrl(current);
  var cleanReferrer = cleanUrl(document.referrer);
  if (cleanCurrent !== current) defaults.page_location = cleanCurrent;
  if (cleanReferrer !== document.referrer) defaults.page_referrer = cleanReferrer;
  if (Object.keys(defaults).length) window.gtag('set', defaults);

  function send(name, params) {
    try {
      if (typeof window.gtag !== 'function') return;
      params.page = location.pathname;
      params.transport_type = 'beacon';
      if (internal) params.traffic_type = 'internal';
      window.gtag('event', name, params);
    } catch (e) {}
  }

  var recorded = new WeakSet();
  function kitLead(form) {
    if (!form || !form.getAttribute) return;
    var action = form.getAttribute('action') || '';
    var match = action.match(/^https:\/\/(?:app\.kit\.com|app\.convertkit\.com|f\.convertkit\.com)\/forms\/([^/]+)\/subscriptions\/?$/);
    if (!match || recorded.has(form)) return;
    recorded.add(form);

    var kind = form.getAttribute('data-academy-form');
    var name = 'kit_form_' + match[1];
    if (kind === 'junior-interest') name = 'junior_academy_interest';
    else if (kind === 'application') name = 'academy_application';
    else if (match[1] === '9451557') name = 'academy_phone_call';
    else if (match[1] === '9866441') name = 'shot_camp';
    send('generate_lead', { form_name: name, lead_type: 'sales' });
  }

  // Kit emits this after a successful submission. Its details contain an email; never forward them.
  document.addEventListener('ckjs:submission:complete', function (e) {
    var target = e.target;
    var form = target && target.closest ? target.closest('form') : null;
    if (!form && e.detail && e.detail.uid) {
      var forms = document.querySelectorAll('form[data-uid]');
      for (var i = 0; i < forms.length; i++) {
        if (forms[i].getAttribute('data-uid') === e.detail.uid) { form = forms[i]; break; }
      }
    }
    kitLead(form);
  });

  window.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || !form.getAttribute) return;
    if (form.id === 'free-eval-form' || form.id === 'contact-text-form') {
      if (form.checkValidity && !form.checkValidity()) return;
      send('generate_lead', {
        form_name: form.id === 'free-eval-form' ? 'free_evaluation' : 'contact_text',
        lead_type: 'sms'
      });
      return;
    }
    // Native fallback if Kit's JavaScript is unavailable and did not intercept the submission.
    if (!e.defaultPrevented) kitLead(form);
  });

  document.addEventListener('click', function (e) {
    var target = e.target;
    if (target && target.nodeType !== 1) target = target.parentElement;
    var link = target && target.closest ? target.closest('a[href]') : null;
    if (!link) return;
    var href = (link.getAttribute('href') || '').trim();
    if (/^tel:/i.test(href)) send('phone_click', {});
    else if (/^sms:/i.test(href)) send('text_click', {});
  }, true);
})();
