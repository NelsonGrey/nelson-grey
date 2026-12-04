(function () {
  // One GA4 tag for every page that loads this file. Consent Mode defaults are
  // queued before gtag.js so storage stays denied until Accept. GTM keeps its
  // own data layer: the container already has a different GA4 property, and a
  // shared dataLayer lets that container swallow this property's page view.
  var GA_ID = "G-1EY4G3KS4F";
  var GTM_ID = "GTM-N7NQ6PMN";
  var STORAGE_KEY = "ng-consent";
  var GAME_IDS = {
    "6783995654": "Modulo Squares",
    "6816505842": "Intercept Echo"
  };
  var GAME_SLUGS = {
    "modulo-squares": "Modulo Squares",
    "intercept-echo": "Intercept Echo",
    "memory-survival": "Memory Survival"
  };

  if (window.__ngConsentLoaded) return;
  window.__ngConsentLoaded = true;

  window.dataLayer = window.dataLayer || [];
  window.gtmDataLayer = window.gtmDataLayer || [];
  function gtag() {
    window.dataLayer.push(arguments);
  }
  function gtmLayer() {
    window.gtmDataLayer.push(arguments);
  }
  if (!window.gtag) window.gtag = gtag;

  function getConsent() {
    try {
      return window.localStorage.getItem(STORAGE_KEY);
    } catch (e) {
      return null;
    }
  }

  function setConsent(value) {
    try {
      window.localStorage.setItem(STORAGE_KEY, value);
    } catch (e) {}
  }

  var consent = getConsent();
  var consentDefaults = {
    analytics_storage: "denied",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
    wait_for_update: 500
  };

  function consentCommand(action, payload) {
    gtag("consent", action, payload);
    gtmLayer("consent", action, payload);
  }

  consentCommand("default", consentDefaults);

  function applyStoredConsent(value) {
    if (value === "granted") {
      consentCommand("update", { analytics_storage: "granted" });
      return;
    }
    if (value === "denied") {
      consentCommand("update", { analytics_storage: "denied" });
    }
  }

  applyStoredConsent(consent);

  gtag("js", new Date());
  gtag("config", GA_ID);

  function insertScript(src) {
    var script = document.createElement("script");
    script.async = true;
    script.src = src;
    var firstScript = document.getElementsByTagName("script")[0];
    if (firstScript && firstScript.parentNode) {
      firstScript.parentNode.insertBefore(script, firstScript);
      return;
    }
    (document.head || document.documentElement).appendChild(script);
  }

  function loadGtag() {
    if (window.__ngGtagLoaded) return;
    window.__ngGtagLoaded = true;
    insertScript("https://www.googletagmanager.com/gtag/js?id=" + GA_ID);
  }

  function loadGTM() {
    if (window.__gtmLoaded) return;
    window.__gtmLoaded = true;

    window.gtmDataLayer.push({ "gtm.start": new Date().getTime(), event: "gtm.js" });
    insertScript("https://www.googletagmanager.com/gtm.js?id=" + GTM_ID + "&l=gtmDataLayer");

    function insertGTMFrame() {
      if (!document.body || document.getElementById("gtm-consent-frame")) return;
      var iframe = document.createElement("iframe");
      iframe.id = "gtm-consent-frame";
      iframe.src = "https://www.googletagmanager.com/ns.html?id=" + GTM_ID;
      iframe.height = 0;
      iframe.width = 0;
      iframe.style.display = "none";
      iframe.style.visibility = "hidden";
      document.body.insertBefore(iframe, document.body.firstChild);
    }

    if (document.body) {
      insertGTMFrame();
    } else {
      document.addEventListener("DOMContentLoaded", insertGTMFrame, { once: true });
    }
  }

  loadGtag();
  if (consent === "granted") loadGTM();

  function labelFromSlug(slug) {
    var key = String(slug || "").toLowerCase();
    if (!key) return "";
    if (GAME_SLUGS[key]) return GAME_SLUGS[key];
    return key.replace(/[-_]+/g, " ").replace(/\b[a-z]/g, function (letter) {
      return letter.toUpperCase();
    });
  }

  function gameName(href) {
    var url;
    try {
      url = new URL(href, window.location.href);
    } catch (e) {
      return "App Store";
    }
    var idMatch = url.pathname.match(/\/id(\d+)\b/);
    if (idMatch && GAME_IDS[idMatch[1]]) return GAME_IDS[idMatch[1]];
    var parts = url.pathname.split("/");
    for (var i = 0; i < parts.length; i++) {
      if (parts[i].toLowerCase() === "app" && parts[i + 1] && !/^id\d+$/i.test(parts[i + 1])) {
        return labelFromSlug(parts[i + 1]);
      }
    }
    var page = String(window.location.pathname || "").match(/\/games\/([^/]+)/);
    if (page) return labelFromSlug(page[1]);
    return "App Store";
  }

  function isAppStoreHost(hostname) {
    var host = String(hostname || "").toLowerCase();
    return host === "apps.apple.com" || host === "itunes.apple.com" || host === "geo.itunes.apple.com";
  }

  document.addEventListener("click", function (event) {
    var node = event.target;
    if (node && node.nodeType === 3) node = node.parentElement || node.parentNode;
    var link = node && node.closest ? node.closest("a[href]") : null;
    if (!link) return;
    var href = link.href || "";
    var host = "";
    try {
      host = new URL(href, window.location.href).hostname;
    } catch (e) {
      return;
    }
    if (!isAppStoreHost(host)) return;
    // send_to limits the hit to this property. Other Google tags on the page,
    // including the GTM container, do not receive app_store_click.
    gtag("event", "app_store_click", {
      send_to: GA_ID,
      game: gameName(href),
      link_url: href,
      page_location: window.location.href,
      transport_type: "beacon"
    });
  });

  document.addEventListener("DOMContentLoaded", function () {
    var banner = document.getElementById("cookie-consent");
    var acceptBtn = document.getElementById("cookie-accept");
    var declineBtn = document.getElementById("cookie-decline");
    var stored = getConsent();

    if (banner && stored !== "granted" && stored !== "denied") {
      banner.hidden = false;
    }

    if (acceptBtn) {
      acceptBtn.addEventListener("click", function () {
        setConsent("granted");
        consentCommand("update", { analytics_storage: "granted" });
        if (banner) banner.hidden = true;
        loadGTM();
      });
    }

    if (declineBtn) {
      declineBtn.addEventListener("click", function () {
        setConsent("denied");
        consentCommand("update", { analytics_storage: "denied" });
        if (banner) banner.hidden = true;
      });
    }

    var resetBtn = document.getElementById("cookie-manage");
    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        try {
          window.localStorage.removeItem(STORAGE_KEY);
        } catch (e) {}
        window.location.reload();
      });
    }
  });
})();
