import {assess, DEFAULTS, demoInspection, ORIGINS, portalOrigin, reportLink, SOURCES, VERDICTS} from "./checks.js";

const live = Boolean(globalThis.chrome?.runtime?.id);
const popup = document.body.dataset.surface === "popup";
const node = id => document.getElementById(id);
const app = node("app");
app.innerHTML = `
  <header class="header">
    <img class="brand-icon" src="icons/48.png" alt="">
    <span class="brand">CampusShield</span>
    <button class="mode" id="auto" type="button" aria-pressed="false">Manual</button>
    <button class="icon" id="show-settings" type="button" aria-label="Settings" title="Settings">⚙</button>
  </header>
  <section class="body" id="scan">
    <nav class="segment" id="segments" aria-label="Check target">
      <button id="current-tab" type="button" aria-pressed="true">Current page</button>
      <button id="selected-tab" type="button" aria-pressed="false">Selected link</button>
    </nav>
    <form id="link-form" class="section" hidden>
      <label for="address">Link to check</label>
      <input id="address" type="url" required placeholder="https://…" autocomplete="off" spellcheck="false">
      <button class="secondary" type="submit">Check link</button>
    </form>
    <div class="identity">
      <span class="eyebrow" id="scope">Current page</span>
      <h1 class="hostname" id="hostname">Ready to check</h1>
    </div>
    <div class="card verdict" id="verdict" role="status">
      <div class="signal-icon" id="signal" aria-hidden="true">○</div>
      <div><h2 id="verdict-title">Ready to check</h2><p id="advice"></p></div>
    </div>
    <section class="section" id="evidence-section" hidden>
      <div class="section-head"><h2>What we found</h2><span id="check-type"></span></div>
      <ul class="list" id="evidence"></ul>
    </section>
    <section class="section" id="redirect-section" hidden>
      <div class="section-head"><h2>Redirect chain</h2><span id="hop-count"></span></div>
      <ol class="list" id="redirects"></ol>
    </section>
    <div class="row wrap section" id="scan-actions">
      <button class="primary" id="check-page" type="button">Check this page</button>
      <button class="primary" id="inspect" type="button" hidden>Inspect destination</button>
      <button class="secondary" id="flag" type="button" hidden>Flag this link</button>
    </div>
    <p class="notice" id="scan-notice" role="status" hidden></p>
    <details class="demo section" id="demo">
      <summary>Try a demo link</summary>
      <div class="row wrap">
        <button class="link" type="button" data-example="https://portal.northbridge.example/">University portal</button>
        <button class="link" type="button" data-example="https://campus-short.example/fees">Short fee link</button>
        <button class="link" type="button" data-example="https://verify-registration.example/fees">Impersonation</button>
      </div>
    </details>
  </section>
  <section class="body settings" id="settings" hidden>
    <div class="identity"><h1>Settings</h1></div>
    <div class="card settings">
      <div class="setting"><div><label for="automatic">Automatic page checks</label><p class="muted">Assess addresses on-device as pages change. Requires Chrome site access.</p></div><input type="checkbox" id="automatic"></div>
      <div class="setting"><div><label for="show-tag">On-page tag</label><p class="muted">Show the verdict near the top of supported pages after a check.</p></div><input type="checkbox" id="show-tag"></div>
      <div class="setting"><label for="theme">Appearance</label><select id="theme"><option value="dark">Dark</option><option value="light">Light</option></select></div>
      <button class="secondary" type="button" id="revoke">Remove automatic site access</button>
    </div>
    <form class="card" id="portal-form">
      <label for="portal">CampusShield portal address</label>
      <input id="portal" type="url" placeholder="https://your-portal.vercel.app" autocomplete="off" spellcheck="false">
      <p class="muted">Open portal uses this address. A full report opens only when its report link is available.</p>
      <button class="primary" type="submit">Save portal address</button>
    </form>
    <form class="card" id="ai-form">
      <label for="ai-key">OpenAI API key</label>
      <input id="ai-key" type="password" autocomplete="off" placeholder="sk-…" maxlength="233">
      <p class="muted" id="ai-status">Your portal uses the key for checks you start. Automatic page checks stay local.</p>
      <button class="primary" type="submit">Save OpenAI key</button>
      <button class="secondary" id="ai-remove" type="button" hidden>Remove key</button>
    </form>
    <p class="notice" id="settings-notice" role="status" hidden></p>
    <button class="secondary" id="back" type="button">Back to check</button>
  </section>
  <footer class="footer" id="footer">
    <div class="row">
      <button class="secondary" id="home" type="button">Open portal</button>
      <button class="secondary" id="full" type="button">View full report</button>
      <button class="primary" id="open-panel" type="button">Open side panel</button>
    </div>
    <p class="metadata" id="footer-note"></p>
  </footer>
  <dialog id="share-dialog" aria-labelledby="share-heading">
    <h2 id="share-heading"></h2>
    <p class="muted" id="share-copy"></p>
    <div class="row wrap"><button class="secondary" type="button" id="cancel-share">Cancel</button><button class="primary" type="button" id="confirm-share">Continue</button></div>
  </dialog>
  <dialog id="flag-dialog" aria-labelledby="flag-heading">
    <h2 id="flag-heading">Flag this link</h2>
    <p class="muted">Demo submission. The example creates a sample receipt.</p>
    <form id="flag-form">
      <label for="reason">Reason</label>
      <select id="reason" required>
        <option value="">Choose a reason</option>
        <option value="suspected_impersonation">Suspected university impersonation</option>
        <option value="unexpected_destination">Unexpected destination</option>
        <option value="incorrect_verdict">Incorrect verdict</option>
        <option value="other">Other</option>
      </select>
      <label for="note">Optional note</label>
      <textarea id="note" maxlength="280" rows="3" placeholder="Keep private information out of the note"></textarea>
      <div class="row" id="flag-actions"><button class="secondary" type="button" id="cancel-flag">Cancel</button><button class="primary" type="submit">Submit flag</button></div>
    </form>
  </dialog>`;

let prefs = {...DEFAULTS};
let active = null;
let current = null;
let selected = null;
let mode = "current";
let status = "idle";
let hasAccess = false;
let aiConfigured = false;
let storedTab = null;
let revision = -1;
let request = 0;

function notice(id, message = "") {
  const item = node(id);
  item.textContent = message;
  item.hidden = !message;
}

function switchMode(next) {
  mode = next;
  notice("scan-notice");
  render();
}

function openSettings() {
  node("scan").hidden = true;
  node("settings").hidden = false;
  node("footer").hidden = true;
  node("portal").value = prefs.portal;
  node("automatic").focus();
}

function closeSettings() {
  node("settings").hidden = true;
  node("scan").hidden = false;
  node("footer").hidden = false;
  node("show-settings").focus();
}

function row(title, body, tone) {
  const row = document.createElement("li");
  const marker = document.createElement("i");
  marker.className = "marker";
  marker.dataset.level = tone || "informational";
  marker.setAttribute("aria-hidden", "true");
  const content = document.createElement("div");
  const label = document.createElement("strong");
  label.textContent = title;
  const detail = document.createElement("span");
  detail.textContent = body;
  content.append(label, detail);
  row.append(marker, content);
  return row;
}

function getResult() {
  return mode === "selected" && !popup ? selected : current;
}

function render() {
  const result = getResult();
  const isSelected = mode === "selected" && !popup;
  const verdict = VERDICTS[result?.verdict];
  const title = verdict?.title || (isSelected ? "Ready to check a link" : status === "unavailable" ? "Page unavailable" : status === "checking" ? "Checking…" : "Ready to check");
  const host = result?.destinationHost || (result?.destinationHidden ? "Destination unknown" : "");
  document.documentElement.dataset.theme = prefs.theme;
  node("auto").textContent = prefs.automatic && hasAccess ? "Auto on" : "Manual";
  node("auto").dataset.active = String(prefs.automatic && hasAccess);
  node("auto").setAttribute("aria-pressed", String(prefs.automatic && hasAccess));
  node("automatic").checked = prefs.automatic && hasAccess;
  node("show-tag").checked = prefs.tag;
  node("theme").value = prefs.theme;
  node("revoke").hidden = !hasAccess;
  node("ai-remove").hidden = !aiConfigured;
  node("ai-status").textContent = aiConfigured ? "Configured for this portal. Automatic page checks stay local." : "Your portal uses the key for checks you start. Automatic page checks stay local.";
  node("segments").hidden = popup;
  node("demo").hidden = popup;
  node("link-form").hidden = !isSelected;
  node("current-tab").setAttribute("aria-pressed", String(!isSelected));
  node("selected-tab").setAttribute("aria-pressed", String(isSelected));
  node("scope").textContent = (isSelected ? "Selected link" : "Current page") + (result?.demo ? " · Demo" : "");
  node("hostname").textContent = host || (isSelected ? "Link check" : "Page check");
  node("verdict").dataset.tone = verdict?.tone || "neutral";
  node("verdict-title").textContent = title;
  node("signal").textContent = {low:"✓", review:"!", high:"!", neutral:"○"}[verdict?.tone || "neutral"];
  node("advice").textContent = result?.recommendedAction || (isSelected
    ? "Paste a URL or right-click a link and choose Check with CampusShield."
    : status === "unavailable" ? "Switch to a regular web page and open CampusShield from the toolbar to check it."
      : "Check the address of the page in this tab.");
  node("evidence-section").hidden = !result;
  node("check-type").textContent = result?.demo && result.mode === "destination_inspection" ? "Demo inspection" : "On-device";
  node("evidence").replaceChildren(...(result?.evidence || []).slice(0, popup ? 1 : 4).map(e => row(e.title, e.detail, e.signal)));
  node("redirect-section").hidden = popup || !result?.redirectChain?.length;
  node("hop-count").textContent = result?.redirectChain?.length ? result.redirectChain.length + " observations" : "";
  node("redirects").replaceChildren(...(result?.redirectChain || []).map(hop => row(
    hop.hostname, hop.httpStatus == null ? "Observed destination" : "HTTP " + hop.httpStatus
  )));
  node("check-page").hidden = isSelected;
  node("check-page").textContent = current ? "Recheck page" : "Check this page";
  node("inspect").hidden = popup || !result?.destinationHidden;
  node("inspect").textContent = result?.demo ? "Inspect demo destination" : "Inspect destination";
  node("flag").hidden = popup || !result;
  node("flag").textContent = result?.demoFlag ? "Flag submitted" : "Flag this link";
  node("flag").disabled = Boolean(result?.demoFlag);
  node("open-panel").hidden = !popup || !live;
  node("full").hidden = popup;
  node("footer-note").textContent = result?.inspectionMessage || (result?.demoFlag
    ? "Demo receipt: " + result.demoFlag.flagId + " · Submitted"
    : result?.demo ? "Demo example"
      : result ? "URL check · " + new Date(result.checkedAt).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})
        : "Checks run on this device");
}

async function read() {
  if (!live) { render(); return; }
  const token = ++request;
  const [tabs, values, permitted] = await Promise.all([
    chrome.tabs.query({active:true, currentWindow:true}),
    chrome.storage.local.get(["settings","openaiTicket"]),
    chrome.permissions.contains({origins: ORIGINS})
  ]);
  const tab = tabs[0];
  const id = tab?.id;
  const key = "tab:" + id;
  const session = id != null ? (await chrome.storage.session.get(key))[key] : null;
  if (token !== request) return;
  prefs = {...DEFAULTS, ...values.settings};
  aiConfigured = Boolean(values.openaiTicket?.portal === prefs.portal && values.openaiTicket?.ticket);
  hasAccess = permitted;
  active = tab || null;
  if (storedTab !== id || revision !== (session?.revision || 0)) {
    const nextSelected = session?.selected || null;
    const modeChange = storedTab !== id || nextSelected?.checkedAt !== selected?.checkedAt
      || (Boolean(nextSelected) !== Boolean(selected));
    if (modeChange) mode = session?.mode || "current";
    storedTab = id;
    revision = session?.revision || 0;
    current = session?.current || null;
    selected = nextSelected;
    status = session?.state || "idle";
  }
  render();
}

async function send(type, args = {}) {
  if (live) {
    const response = await chrome.runtime.sendMessage({type, tabId: active?.id, ...args});
    if (response?.error) throw new Error(response.error);
    await read();
    return response;
  }
  if (type === "check-current") current = assess("https://example.com", SOURCES.current);
  if (type === "check-selected" || type === "load-demo") {
    selected = assess(args.url, SOURCES.selected, {demo:type === "load-demo"});
    if (!selected) throw new Error("Enter a valid HTTP or HTTPS address.");
  }
  if (type === "inspect-demo") selected = demoInspection();
  if (type === "flag-demo") selected.demoFlag = {flagId:"demo-flag-01"};
  if (type === "settings") prefs = {...prefs, ...args.patch};
  render();
}

function action(run, noticeId = "scan-notice") {
  return function (event) {
    event?.preventDefault();
    Promise.resolve().then(run).catch(error => notice(noticeId, error.message || "Try again."));
  };
}

function toggleAutomatic() {
  const enable = !(prefs.automatic && hasAccess);
  if (!live) {
    hasAccess = enable;
    void send("settings", {patch:{automatic:enable}});
    return;
  }
  // The permission request must be the first async call in the click handler.
  const grant = enable ? chrome.permissions.request({origins:ORIGINS}) : Promise.resolve(false);
  grant.then(async permitted => {
    await send("settings", {patch:{automatic:enable && permitted}});
    if (enable && !permitted) notice(node("settings").hidden ? "scan-notice" : "settings-notice", "Chrome site access was not granted. Manual checks are still available.");
  }).catch(error => notice(node("settings").hidden ? "scan-notice" : "settings-notice", error.message));
}

function openAddress(url) {
  if (live) return chrome.tabs.create({url});
  window.open(url, "_blank", "noopener");
}

node("auto").onclick = toggleAutomatic;
node("automatic").onchange = toggleAutomatic;
node("show-settings").onclick = openSettings;
node("back").onclick = closeSettings;
node("current-tab").onclick = () => switchMode("current");
node("selected-tab").onclick = () => switchMode("selected");
node("check-page").onclick = action(async () => {
  notice("scan-notice");
  await send("check-current");
  switchMode("current");
});
node("link-form").onsubmit = action(async () => {
  await send("check-selected", {url:node("address").value});
  node("address").value = "";
  switchMode("selected");
});
node("demo").querySelectorAll("[data-example]").forEach(button => {
  button.onclick = action(async () => {
    await send("load-demo", {url:button.dataset.example});
    switchMode("selected");
    node("demo").open = false;
  });
});
function openPortalReport({flag = false, inspect = false} = {}) {
  const result = getResult();
  if (!result) { notice("scan-notice","Check a page or link to create a report."); return; }
  if (!prefs.portal) { openSettings(); notice("settings-notice","Enter your deployed CampusShield portal address."); return; }
  const direct = reportLink(prefs.portal,result.portalReportUrl);
  const follow = url => {
    const target = new URL(url);
    if (flag) target.searchParams.set("flag","1");
    return openAddress(target.href);
  };
  if (direct && !inspect) {
    void Promise.resolve(follow(direct)).catch(error => notice("scan-notice",error.message));
    return;
  }
  if (!live || result.demo) { notice("scan-notice","Choose a live URL or run the shortened-link demo."); return; }
  const configured = new URL(prefs.portal);
  const requestedMode = mode;
  const requestedTab = active?.id;
  const control = node(inspect ? "inspect" : flag ? "flag" : "full");
  const dialog = node("share-dialog");
  node("share-heading").textContent = inspect ? "Inspect destination" : "Create portal report";
  node("share-copy").textContent = inspect
    ? "This shares the address with your portal. The isolated worker will contact the destination. Use Quick check for private or one-time links."
    : "This sends the checked address to your CampusShield portal to create the report.";
  node("confirm-share").onclick = () => {
    dialog.close();
    if (requestedTab !== active?.id || requestedMode !== mode || result !== getResult()) {
      notice("scan-notice","The check target changed. Try again with the link you want to use.");
      return;
    }
    const permission = chrome.permissions.request({origins:[configured.protocol + "//" + configured.hostname + "/*"]});
    control.disabled = true;
    notice("scan-notice",inspect ? "Inspecting the destination…" : "Preparing the portal report…");
    permission.then(async granted => {
      if (!granted) throw new Error("Chrome did not grant access to the configured portal.");
      if (requestedTab !== active?.id || requestedMode !== mode || result !== getResult()) {
        throw new Error("The check target changed. Try again with the link you want to use.");
      }
      const response = await send("portal-report",{mode:requestedMode,inspect});
      const link = reportLink(prefs.portal,response?.portalReportUrl);
      if (!link) throw new Error("The portal report URL could not be verified.");
      if (!inspect) await follow(link);
      notice("scan-notice");
    }).catch(error => notice("scan-notice",error.message)).finally(() => {control.disabled = false;});
  };
  dialog.showModal();
}
node("inspect").onclick = event => {
  if (!getResult()?.demo) { openPortalReport({inspect:true}); return; }
  void action(async () => {
    await send("inspect-demo");
    notice("scan-notice","Demo complete. The redirect chain below is simulated.");
  })(event);
};
node("flag").onclick = () => {
  if (!getResult()?.demo) { openPortalReport({flag:true}); return; }
  node("flag-dialog").showModal();
};
node("cancel-share").onclick = () => node("share-dialog").close();
node("cancel-flag").onclick = () => node("flag-dialog").close();
node("flag-form").onsubmit = action(async () => {
  await send("flag-demo");
  node("flag-dialog").close();
  node("flag-form").reset();
  notice("scan-notice", "Demo flag submitted · demo-flag-01");
});
node("ai-form").onsubmit = event => {
  event.preventDefault();
  const key = node("ai-key").value.trim();
  if (!live || !prefs.portal || !key) {
    notice("settings-notice","Save the portal address, then enter your OpenAI API key.");
    return;
  }
  const host = new URL(prefs.portal);
  chrome.permissions.request({origins:[host.protocol + "//" + host.hostname + "/*"]}).then(async allowed => {
    if (!allowed) throw new Error("Chrome did not grant access to the portal.");
    await send("openai-settings",{key});
    node("ai-key").value = "";
    notice("settings-notice","OpenAI key saved.");
  }).catch(error => notice("settings-notice",error.message));
};
node("ai-remove").onclick = action(async () => {
  await send("openai-settings",{clear:true});
  notice("settings-notice","OpenAI key removed.");
},"settings-notice");
node("portal-form").onsubmit = action(async () => {
  const raw = node("portal").value.trim();
  if (raw && !portalOrigin(raw)) throw new Error("Use an HTTPS portal address or a local development address.");
  await send("settings", {patch:{portal:portalOrigin(raw)}});
  node("portal").value = prefs.portal;
  notice("settings-notice", prefs.portal ? "Portal address saved." : "Portal address cleared.");
}, "settings-notice");
node("show-tag").onchange = action(() => send("settings", {patch:{tag:node("show-tag").checked}}), "settings-notice");
node("theme").onchange = action(() => send("settings", {patch:{theme:node("theme").value}}), "settings-notice");
node("revoke").onclick = action(async () => {
  if (live) await chrome.permissions.remove({origins:ORIGINS});
  hasAccess = false;
  await send("settings", {patch:{automatic:false}});
  notice("settings-notice", "Automatic site access removed.");
}, "settings-notice");
node("home").onclick = action(() => {
  if (!prefs.portal) { openSettings(); notice("settings-notice", "Enter your deployed CampusShield portal address."); return; }
  return openAddress(prefs.portal);
});
node("full").onclick = () => openPortalReport();
node("open-panel").onclick = () => {
  if (live && active?.windowId != null) {
    chrome.sidePanel.open({windowId:active.windowId}).then(() => window.close(),
      () => notice("scan-notice", "Open CampusShield from the Chrome side panel menu."));
  }
};
if (live) {
  const refresh = () => { void read().catch(() => notice("scan-notice", "Could not read the current tab.")); };
  chrome.storage.onChanged.addListener(refresh);
  chrome.tabs.onActivated.addListener(refresh);
  chrome.tabs.onUpdated.addListener((id, change) => {
    if (id === active?.id && (change.url || change.status === "complete")) refresh();
  });
  refresh();
} else {
  node("open-panel").hidden = true;
  render();
}
