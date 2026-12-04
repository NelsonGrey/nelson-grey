#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const source = fs.readFileSync(path.join(__dirname, "..", "consent.js"), "utf8");
const failures = [];

function assert(condition, message) {
  if (!condition) failures.push(message);
}

function commands(dataLayer) {
  return dataLayer.filter((entry) => entry && typeof entry.length === "number" && typeof entry[0] === "string");
}

function boot(options) {
  const storage = Object.assign({}, (options && options.storage) || {});
  const scripts = [];
  const docListeners = {};
  const elements = {};
  let reloaded = false;

  function makeElement(id) {
    const handlers = {};
    const element = {
      id,
      hidden: true,
      addEventListener(type, fn) {
        (handlers[type] || (handlers[type] = [])).push(fn);
      },
      click() {
        (handlers.click || []).forEach((fn) => fn({ target: element }));
      }
    };
    elements[id] = element;
    return element;
  }

  if (!options || options.banner !== false) {
    ["cookie-consent", "cookie-accept", "cookie-decline", "cookie-manage"].forEach(makeElement);
  }

  const location = Object.assign(
    {
      href: "https://nelsongrey.com/games/modulo-squares",
      pathname: "/games/modulo-squares",
      reload() {
        reloaded = true;
      }
    },
    (options && options.location) || {}
  );

  const body = {
    firstChild: null,
    inserted: [],
    insertBefore(node) {
      this.inserted.push(node);
    }
  };

  const document = {
    body,
    head: { appendChild() {} },
    documentElement: { appendChild() {} },
    readyState: "loading",
    getElementById(id) {
      return elements[id] || null;
    },
    getElementsByTagName() {
      return [
        {
          parentNode: {
            insertBefore(node) {
              scripts.push(node.src);
            }
          }
        }
      ];
    },
    createElement() {
      return { style: {} };
    },
    addEventListener(type, fn) {
      (docListeners[type] || (docListeners[type] = [])).push(fn);
    }
  };

  const sandboxWindow = {
    dataLayer: [],
    localStorage: {
      getItem(key) {
        return Object.prototype.hasOwnProperty.call(storage, key) ? storage[key] : null;
      },
      setItem(key, value) {
        storage[key] = String(value);
      },
      removeItem(key) {
        delete storage[key];
      }
    },
    location,
    document
  };
  sandboxWindow.window = sandboxWindow;

  const context = vm.createContext({
    window: sandboxWindow,
    document,
    URL,
    console
  });
  vm.runInContext(source, context, { filename: "consent.js" });

  return {
    window: sandboxWindow,
    dataLayer: sandboxWindow.dataLayer,
    scripts,
    elements,
    docListeners,
    storage,
    context,
    body,
    get reloaded() {
      return reloaded;
    },
    ready() {
      (docListeners.DOMContentLoaded || []).forEach((fn) => fn());
    }
  };
}

function clickLink(page, href) {
  const link = {
    href,
    closest(selector) {
      return selector === "a[href]" ? link : null;
    }
  };
  const target = {
    nodeType: 1,
    closest() {
      return link;
    }
  };
  (page.docListeners.click || []).forEach((fn) => fn({ target }));
  return link;
}

function indexOfCommand(cmds, name, arg) {
  return cmds.findIndex((entry) => entry[0] === name && (arg === undefined || entry[1] === arg));
}

const fresh = boot();
const freshCmds = commands(fresh.dataLayer);
assert(freshCmds[0] && freshCmds[0][0] === "consent" && freshCmds[0][1] === "default", "default consent is first");
const defaults = freshCmds[0][2] || {};
assert(defaults.analytics_storage === "denied", "analytics storage defaults to denied");
assert(defaults.ad_storage === "denied", "ad storage defaults to denied");
assert(defaults.ad_user_data === "denied", "ad user data defaults to denied");
assert(defaults.ad_personalization === "denied", "ad personalization defaults to denied");
assert(defaults.wait_for_update === 500, "consent waits briefly so a stored choice can apply");
assert(indexOfCommand(freshCmds, "consent", "update") === -1, "undecided visitors do not get a consent update yet");
assert(indexOfCommand(freshCmds, "config", "G-1EY4G3KS4F") > 0, "GA4 config is queued");
assert(freshCmds.filter((entry) => entry[0] === "config").length === 1, "config is queued once");
assert(fresh.scripts.some((src) => src === "https://www.googletagmanager.com/gtag/js?id=G-1EY4G3KS4F"), "gtag.js is loaded");
assert(!fresh.scripts.some((src) => src.includes("gtm.js")), "GTM stays unloaded before a choice");
fresh.ready();
assert(fresh.elements["cookie-consent"].hidden === false, "banner shows when no choice is stored");

fresh.elements["cookie-accept"].click();
assert(fresh.storage["ng-consent"] === "granted", "Accept stores granted");
assert(fresh.elements["cookie-consent"].hidden === true, "Accept hides the banner");
const accepted = commands(fresh.dataLayer);
const granted = accepted.filter((entry) => entry[0] === "consent" && entry[1] === "update");
assert(granted.length === 1 && granted[0][2].analytics_storage === "granted", "Accept grants analytics storage");
assert(!granted[0][2].ad_storage, "Accept does not grant ad storage");
assert(accepted.filter((entry) => entry[0] === "config").length === 1, "Accept does not configure GA4 again");
assert(fresh.scripts.filter((src) => src.includes("gtm.js?id=GTM-N7NQ6PMN")).length === 1, "Accept loads GTM once");
fresh.elements["cookie-accept"].click();
assert(fresh.scripts.filter((src) => src.includes("gtm.js")).length === 1, "a second Accept does not load GTM again");

const declined = boot();
declined.ready();
declined.elements["cookie-decline"].click();
assert(declined.storage["ng-consent"] === "denied", "Decline stores denied");
assert(!declined.scripts.some((src) => src.includes("gtm.js")), "Decline does not load GTM");
const denyUpdate = commands(declined.dataLayer).filter((entry) => entry[0] === "consent" && entry[1] === "update");
assert(denyUpdate.length === 1 && denyUpdate[0][2].analytics_storage === "denied", "Decline keeps analytics storage denied");

const returning = boot({ storage: { "ng-consent": "granted" } });
const returningCmds = commands(returning.dataLayer);
const updateAt = indexOfCommand(returningCmds, "consent", "update");
const configAt = indexOfCommand(returningCmds, "config", "G-1EY4G3KS4F");
assert(updateAt !== -1 && updateAt < configAt, "stored grant is applied before GA4 config");
assert(returningCmds[updateAt][2].analytics_storage === "granted", "stored grant enables analytics storage");
assert(returningCmds[0][2].wait_for_update === 500, "stored choices still pass through the consent wait");
assert(returning.scripts.filter((src) => src.includes("/gtag/js")).length === 1, "returning visitors load gtag.js once");
assert(returning.scripts.filter((src) => src.includes("gtm.js?id=GTM-N7NQ6PMN&l=gtmDataLayer")).length === 1, "GTM uses its own data layer");
assert(returning.window.gtmDataLayer.some((entry) => entry && entry.event === "gtm.js"), "GTM startup stays on gtmDataLayer");
assert(!returning.dataLayer.some((entry) => entry && entry.event === "gtm.js"), "GA4 dataLayer does not receive the GTM startup event");
const gtmConsent = commands(returning.window.gtmDataLayer);
assert(gtmConsent[0] && gtmConsent[0][1] === "default" && gtmConsent[0][2].analytics_storage === "denied", "GTM gets the denied consent default");
assert(gtmConsent.some((entry) => entry[1] === "update" && entry[2].analytics_storage === "granted"), "GTM gets the stored analytics grant");
returning.ready();
assert(returning.elements["cookie-consent"].hidden === true, "banner stays hidden after a stored grant");

const optedOut = boot({ storage: { "ng-consent": "denied" } });
const optedCmds = commands(optedOut.dataLayer);
const deniedAt = indexOfCommand(optedCmds, "consent", "update");
assert(deniedAt !== -1 && deniedAt < indexOfCommand(optedCmds, "config", "G-1EY4G3KS4F"), "stored denial is applied before config");
assert(optedCmds[deniedAt][2].analytics_storage === "denied", "stored denial stays denied");
assert(!optedOut.scripts.some((src) => src.includes("gtm.js")), "stored denial does not load GTM");
optedOut.ready();
assert(optedOut.elements["cookie-consent"].hidden === true, "banner stays hidden after a stored denial");

const page = boot();
clickLink(page, "https://apps.apple.com/us/app/modulo-squares/id6783995654");
clickLink(page, "https://apps.apple.com/app/id6816505842");
clickLink(page, "https://apps.apple.com/us/app/memory-survival/id0000000000");
clickLink(page, "https://nelsongrey.com/games");
clickLink(page, "https://www.apple.com/legal/privacy/");
const events = commands(page.dataLayer).filter((entry) => entry[0] === "event" && entry[1] === "app_store_click");
assert(events.length === 3, "only App Store links emit app_store_click, got " + events.length);
assert(!commands(page.dataLayer).some((entry) => entry[1] === "page_view"), "page views come from the GA4 config, not a second event");
events.forEach((entry) => {
  assert(entry[1] === "app_store_click", "event name is app_store_click");
  assert(entry[2].send_to === "G-1EY4G3KS4F", "event is sent only to the new property");
  assert(entry[2].transport_type === "beacon", "event uses beacon transport");
  assert(entry[2].page_location === "https://nelsongrey.com/games/modulo-squares", "event records page_location");
  assert(typeof entry[2].link_url === "string" && entry[2].link_url.indexOf("apple.com") !== -1, "event records link_url");
});
assert(events[0][2].game === "Modulo Squares", "Modulo Squares id maps to the game name");
assert(events[0][2].link_url === "https://apps.apple.com/us/app/modulo-squares/id6783995654", "Modulo Squares link is preserved");
assert(events[1][2].game === "Intercept Echo", "id-only Intercept Echo link maps to the game name");
assert(events[2][2].game === "Memory Survival", "an App Store slug maps to Memory Survival");

const echoPage = boot({
  location: {
    href: "https://nelsongrey.com/games/intercept-echo",
    pathname: "/games/intercept-echo"
  }
});
clickLink(echoPage, "https://geo.itunes.apple.com/app/id6816505842");
const echoEvent = commands(echoPage.dataLayer).filter((entry) => entry[1] === "app_store_click")[0];
assert(echoEvent && echoEvent[2].game === "Intercept Echo", "geo.itunes.apple.com links count as App Store clicks");

const textClick = boot();
const anchor = {
  href: "https://itunes.apple.com/us/app/modulo-squares/id6783995654",
  closest(selector) {
    return selector === "a[href]" ? anchor : null;
  }
};
(textClick.docListeners.click || []).forEach((fn) => fn({ target: { nodeType: 3, parentNode: anchor } }));
const textEvent = commands(textClick.dataLayer).filter((entry) => entry[1] === "app_store_click")[0];
assert(textEvent && textEvent[2].game === "Modulo Squares", "a click on the link text still counts");

vm.runInContext(source, fresh.context, { filename: "consent.js" });
assert(commands(fresh.dataLayer).filter((entry) => entry[0] === "config").length === 1, "loading consent.js twice does not configure GA4 twice");

const bare = boot({ banner: false, location: { href: "https://nelsongrey.com/missing", pathname: "/missing" } });
assert(commands(bare.dataLayer).some((entry) => entry[0] === "config" && entry[1] === "G-1EY4G3KS4F"), "pages without a banner still configure GA4");
bare.ready();

const managed = boot({ storage: { "ng-consent": "granted" } });
managed.ready();
managed.elements["cookie-manage"].click();
assert(!Object.prototype.hasOwnProperty.call(managed.storage, "ng-consent"), "Manage cookie preferences clears the stored choice");
assert(managed.reloaded === true, "Manage cookie preferences reloads the page");

if (failures.length) {
  failures.forEach((message) => console.error("ERROR " + message));
  console.error(failures.length + " consent check(s) failed");
  process.exit(1);
}

console.log("consent checks passed");
