/**
 * Academy sales-page A/B test helper.
 *
 * Flag: academy-sales-page-test
 *   control    -> original /academy/ page (Variant A)
 *   variant-b  -> redesigned sales page (Variant B)
 *
 * Query overrides: ?variant=a  or  ?variant=b
 * Preview path:    /academy/variant-b/  (noindex helper)
 *
 * Paste the PostHog project key into POSTHOG_KEY. An empty or placeholder
 * key is ignored so the page never throws when PostHog is not configured.
 */
(function () {
  "use strict";

  var POSTHOG_KEY = "phc_w45yKU5rbde8jBYEEWEVSGPVE7FvDPGHprpaikmesaAr"; // e.g. "phc_xxxxxxxx"
  var POSTHOG_HOST = "https://us.i.posthog.com";
  var FLAG_KEY = "academy-sales-page-test";
  var COOKIE = "tz_academy_variant";
  var CONTROL = "control";
  var VARIANT_B = "variant-b";

  function configuredKey() {
    var key = String(POSTHOG_KEY || "").trim();
    if (!key) return "";
    if (/placeholder|your[_-]?project|phc_xxx/i.test(key)) return "";
    return key;
  }

  function parseVariant(value) {
    if (!value) return null;
    var v = String(value).trim().toLowerCase();
    if (v === "a" || v === "control" || v === "variant-a") return CONTROL;
    if (v === "b" || v === "variant-b" || v === "variant_b") return VARIANT_B;
    return null;
  }

  function queryVariant() {
    try {
      return parseVariant(new URLSearchParams(window.location.search).get("variant"));
    } catch (err) {
      return null;
    }
  }

  function readCookie() {
    var match = document.cookie.match(/(?:^|; )tz_academy_variant=([^;]*)/);
    return match ? parseVariant(decodeURIComponent(match[1])) : null;
  }

  function writeCookie(variant) {
    document.cookie =
      COOKIE +
      "=" +
      encodeURIComponent(variant) +
      "; Path=/academy; SameSite=Lax; Max-Age=2592000";
  }

  function pageVariant() {
    return parseVariant(window.TZ_ACADEMY_PAGE_VARIANT) || CONTROL;
  }

  function eventVariant(variant) {
    return variant === VARIANT_B ? "variant_b" : "control";
  }

  function onAcademyRoot() {
    var path = window.location.pathname;
    return path === "/academy" || path === "/academy/";
  }

  function onPreviewPath() {
    return window.location.pathname.indexOf("/academy/variant-b") === 0;
  }

  function loadPostHog(key, done) {
    if (window.posthog && window.posthog.__loaded) {
      done();
      return;
    }
    !(function (t, e) {
      var o, n, p, r;
      e.__SV ||
        ((window.posthog = e),
        (e._i = []),
        (e.init = function (i, s, a) {
          function g(t, e) {
            var o = e.split(".");
            2 == o.length && ((t = t[o[0]]), (e = o[1])),
              (t[e] = function () {
                t.push([e].concat(Array.prototype.slice.call(arguments, 0)));
              });
          }
          ((p = t.createElement("script")).type = "text/javascript"),
            (p.crossOrigin = "anonymous"),
            (p.async = !0),
            (p.src = s.api_host + "/static/array.js"),
            (r = t.getElementsByTagName("script")[0]).parentNode.insertBefore(p, r);
          var u = e;
          for (
            void 0 !== a ? (u = e[a] = []) : (a = "posthog"),
              u.people = u.people || [],
              u.toString = function (t) {
                var e = "posthog";
                return "posthog" !== a && (e += "." + a), t || (e += " (stub)"), e;
              },
              u.people.toString = function () {
                return u.toString(1) + ".people (stub)";
              },
              o =
                "capture identify alias people.set people.set_once set_config register register_once unregister opt_out_capturing has_opted_out_capturing opt_in_capturing reset isFeatureEnabled onFeatureFlags getFeatureFlag getFeatureFlagPayload reloadFeatureFlags group updateEarlyAccessFeatureEnrollment getEarlyAccessFeatures getActiveMatchingSurveys getSurveys getNextSurveyStep onSessionId".split(
                  " "
                ),
              n = 0;
            n < o.length;
            n++
          )
            g(u, o[n]);
          e._i.push([i, s, a]);
        }),
        (e.__SV = 1));
    })(document, window.posthog || []);

    try {
      window.posthog.init(key, {
        api_host: POSTHOG_HOST,
        person_profiles: "identified_only",
        capture_pageview: false,
        loaded: function () {
          done();
        },
      });
    } catch (err) {
      done();
    }
  }

  function capture(eventName, variant, extra) {
    if (!window.posthog || typeof window.posthog.capture !== "function") return;
    var props = { variant: eventVariant(variant) };
    if (extra) {
      Object.keys(extra).forEach(function (key) {
        props[key] = extra[key];
      });
    }
    try {
      window.posthog.capture(eventName, props);
    } catch (err) {
      /* never block the page on analytics */
    }
  }

  function swapInVariantB() {
    var previewUrl = new URL("/academy/variant-b/", window.location.origin);
    var current = new URL(window.location.href);
    current.searchParams.forEach(function (value, key) {
      previewUrl.searchParams.set(key, value);
    });
    if (!previewUrl.searchParams.get("variant")) {
      previewUrl.searchParams.set("variant", "b");
    }

    fetch("/academy/variant-b/", { credentials: "same-origin" })
      .then(function (response) {
        if (!response.ok) throw new Error("variant-b missing");
        return response.text();
      })
      .then(function (html) {
        document.open();
        document.write(html);
        document.close();
        try {
          history.replaceState({}, "", "/academy/" + previewUrl.search);
        } catch (err) {
          /* keep going even if history is unavailable */
        }
      })
      .catch(function () {
        window.location.replace(previewUrl.toString());
      });
  }

  function applyVariant(target) {
    var current = pageVariant();
    writeCookie(target);

    if (onPreviewPath()) {
      if (target === CONTROL) {
        window.location.replace("/academy/?variant=a");
      }
      return;
    }

    if (!onAcademyRoot()) return;
    if (target === current) return;

    if (target === VARIANT_B) {
      swapInVariantB();
      return;
    }

    window.location.replace("/academy/?variant=a");
  }

  function resolveWithoutPostHog() {
    var override = queryVariant();
    if (override) {
      applyVariant(override);
      return override;
    }
    return pageVariant();
  }

  function trackPage(variant) {
    capture("academy_variant_viewed", variant, {
      page: onPreviewPath() ? "preview" : "academy",
    });
  }

  function wireTracking(variant) {
    document.addEventListener("click", function (event) {
      var link = event.target.closest("[data-academy-cta='apply']");
      if (!link) return;
      capture("academy_apply_cta_clicked", variant, {
        cta: (link.textContent || "").trim(),
      });
    });

    document.addEventListener(
      "submit",
      function (event) {
        var form = event.target;
        if (!form || !form.getAttribute) return;
        var kind = form.getAttribute("data-academy-form");
        if (kind === "application") {
          capture("academy_application_submitted", variant, {
            form: "academy_application",
          });
        } else if (kind === "junior-interest") {
          capture("academy_application_submitted", variant, {
            form: "junior_academy_interest",
          });
        }
      },
      true
    );
  }

  function boot() {
    var current = pageVariant();
    var override = queryVariant();
    var key = configuredKey();

    wireTracking(override || current);

    if (override) {
      writeCookie(override);
      if (override !== current && (onAcademyRoot() || onPreviewPath())) {
        applyVariant(override);
        return;
      }
      trackPage(override);
      return;
    }

    if (!key) {
      resolveWithoutPostHog();
      trackPage(current);
      return;
    }

    loadPostHog(key, function () {
      var assigned = current;
      try {
        var flag = window.posthog.getFeatureFlag(FLAG_KEY);
        var parsed = parseVariant(flag);
        if (parsed) assigned = parsed;
      } catch (err) {
        assigned = current;
      }

      if (onAcademyRoot() && assigned !== current) {
        applyVariant(assigned);
        return;
      }

      writeCookie(assigned);
      trackPage(assigned);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
