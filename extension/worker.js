import {assess, DEFAULTS, demoInspection, ORIGINS, portalOrigin, SOURCES, VERDICTS, webAddress} from "./checks.js";

const menu = "campusshield-check";
const queues = new Map();
const stateKey = id => "tab:" + id;
const blank = () => ({current: null, selected: null, selectedTarget: null, mode: "current", state: "idle", revision: 0, navigation: 0});

function enqueue(id, run) {
  const previous = queues.get(id) || Promise.resolve();
  const next = previous.catch(() => {}).then(run);
  queues.set(id, next);
  const clear = () => { if (queues.get(id) === next) queues.delete(id); };
  next.then(clear, clear);
  return next;
}

async function tabState(id) {
  const key = stateKey(id);
  return (await chrome.storage.session.get(key))[key] || blank();
}

async function write(id, state) {
  state.revision++;
  await chrome.storage.session.set({[stateKey(id)]: state});
}

async function settings() {
  const prefs = (await chrome.storage.local.get("settings")).settings;
  return {...DEFAULTS, ...prefs};
}

async function accessGranted() {
  return chrome.permissions.contains({origins: ORIGINS});
}

async function badge(id, state) {
  const verdict = VERDICTS[state.current?.verdict];
  const txt = verdict?.badge || (state.state === "checking" ? "…" : "—");
  const title = verdict?.title || (state.state === "idle" ? "Ready to check" : state.state);
  await Promise.allSettled([
    chrome.action.setBadgeText({tabId: id, text: txt}),
    chrome.action.setBadgeBackgroundColor({tabId: id, color: verdict?.color || "#43536C"}),
    chrome.action.setBadgeTextColor({tabId: id, color: "#FFFFFF"}),
    chrome.action.setTitle({tabId: id, title: "CampusShield · " + title})
  ]);
}

async function updateChip(id, url, result, prefs) {
  if (!prefs.tag || !result || !url) {
    await chrome.tabs.sendMessage(id, {type: "campusshield:clear"}, {frameId: 0}).catch(() => {});
    return;
  }
  try {
    await chrome.scripting.executeScript({target: {tabId: id}, files: ["chip.js"]});
    await chrome.tabs.sendMessage(id, {
      type: "campusshield:show", expected: url,
      status: VERDICTS[result.verdict], theme: prefs.theme
    }, {frameId: 0});
  } catch {
    // Chrome restricts injections into browser-owned and other protected pages.
  }
}

function currentCheck(id, {manual = false, navigation = false, loading = false, preserveManual = false} = {}) {
  return enqueue(id, async () => {
    const tab = await chrome.tabs.get(id).catch(() => null);
    if (!tab) return;
    const prefs = await settings();
    const enabled = prefs.automatic && await accessGranted();
    const state = await tabState(id);
    if (navigation) {
      state.navigation = (state.navigation || 0) + 1
      state.selected = null;
      state.mode = "current";
    }
    if (loading && !tab.url) {
      state.current = null;
      state.state = enabled ? "checking" : "idle";
    } else if (enabled || manual) {
      state.current = assess(tab.url, SOURCES.current);
      state.state = state.current ? "ready" : "unavailable";
    } else if (!preserveManual) {
      state.current = null;
      state.state = "idle";
    }
    await write(id, state);
    await badge(id, state);
    await updateChip(id, tab.url, state.current, prefs);
  });
}

function selectedCheck(id, url, demo = false) {
  return enqueue(id, async () => {
    const state = await tabState(id);
    const selected = assess(url, SOURCES.selected, {demo});
    if (!selected) return {error: "Enter a valid HTTP or HTTPS link without login details."};
    state.selected = selected;
    state.mode = "selected";
    await write(id, state);
    return {ok: true};
  });
}

function refreshTabs(preserveManual = false) {
  return chrome.tabs.query({}).then(tabs => Promise.allSettled(
    tabs.filter(t => t.id != null).map(t => currentCheck(t.id, {preserveManual}))
  ));
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({id: menu, title: "Check with CampusShield", contexts: ["link"]},
    () => { void chrome.runtime.lastError; });
  chrome.action.setBadgeText({text: "—"}).catch(() => {});
});

chrome.runtime.onStartup.addListener(() => { void refreshTabs().catch(() => {}); });
chrome.permissions.onRemoved.addListener(() => { void refreshTabs().catch(() => {}); });
chrome.tabs.onRemoved.addListener(id => {
  void enqueue(id, () => chrome.storage.session.remove(stateKey(id))).catch(() => {});
});
chrome.tabs.onUpdated.addListener((id, change) => {
  if (change.url || change.status === "loading") {
    void currentCheck(id, {navigation: true, loading: change.status === "loading"}).catch(() => {});
  } else if (change.status === "complete") {
    void enqueue(id, async () => {
      const prefs = await settings();
      return prefs.automatic && await accessGranted();
    }).then(auto => { if (auto) return currentCheck(id); }).catch(() => {});
  }
});
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== menu || !tab?.id || !webAddress(info.linkUrl)) return;
  // Call open in the gesture callback before any storage operations.
  chrome.sidePanel.open({windowId: tab.windowId}).catch(() => {});
  void selectedCheck(tab.id, info.linkUrl).then(() => verifyIfEnabled(tab.id,"selected")).catch(() => {});
});

function adaptReport(scan, link) {
  const signals = {good:"informational",info:"informational",warn:"caution",bad:"warning"};
  return {
    scanId:scan.id, source:scan.source, checkLocation:"server",
    mode:scan.scanMode === "Destination inspection" ? "destination_inspection" : "quick_check",
    verdict:scan.verdict, destinationHidden:scan.destinationHidden,
    destinationHost:scan.destinationHost === "Destination unknown" ? null : scan.destinationHost,
    inputDisplayUrl:scan.inputUrl, checkedAt:scan.checkedAt,
    inspectionState:scan.inspectionMessage ? "inconclusive" : scan.scanMode === "Destination inspection" ? "completed" : "not_requested",
    inspectionMessage:scan.inspectionMessage || null,
    recommendedAction:scan.recommendedAction,
    evidence:scan.evidence.map((item,index) => ({id:String(index),title:item.title,detail:item.detail,signal:signals[item.tone]})),
    redirectChain:(scan.redirectChain || []).map((hop,index) => ({position:index+1,hostname:new URL(hop.url).hostname,displayUrl:hop.url,httpStatus:hop.status})),
    portalReportUrl:link
  };
}

async function activeTicket(portal) {
  const entry = (await chrome.storage.local.get("openaiTicket")).openaiTicket;
  return entry?.portal === portal ? entry.ticket : null;
}

async function openaiSettings(key, clear) {
  if (clear) {
    await chrome.storage.local.remove("openaiTicket");
    return {ok:true};
  }
  const {portal} = await settings();
  if (!portal) return {error:"Save the CampusShield portal address first."};
  try {
    const response = await fetch(new URL("/api/campus?action=openai-extension-key",portal),{
      method:"POST",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(10000),
      headers:{"Content-Type":"application/json"},body:JSON.stringify({key})
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || typeof data?.ticket !== "string") return {error:data?.error || "The portal could not save the key."};
    await chrome.storage.local.set({openaiTicket:{portal,ticket:data.ticket}});
    return {ok:true};
  } catch {return {error:"Could not reach the configured portal."};}
}

async function verifyIfEnabled(id, mode) {
  const {portal} = await settings();
  if (portal && await activeTicket(portal)) return syncReport(id,mode,false);
  return {ok:true};
}

async function syncReport(id, mode, inspect) {
  const prefs = await settings();
  if (!prefs.portal) return {error:"Save the CampusShield portal address in Settings."};
  const tab = await chrome.tabs.get(id).catch(() => null);
  const started = await tabState(id);
  const current = mode === "current";
  const url = current ? tab?.url : started.selectedTarget;
  if (!webAddress(url)) return {error:"Recheck the original link before opening a live report."};
  const endpoint = new URL("/api/campus?action=extension", prefs.portal);
  const aiTicket = await activeTicket(prefs.portal);
  let response;
  try {
    response = await fetch(endpoint, {
      method:"POST", credentials:"omit", redirect:"error", signal:AbortSignal.timeout(19000),
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({url,source:current ? SOURCES.current : SOURCES.selected,inspect,aiTicket})
    });
  } catch {
    return {error:"CampusShield could not reach the configured portal."};
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.scan || typeof payload.portalReportUrl !== "string") {
    return {error:payload?.error || "The portal did not return a report."};
  }
  const result = adaptReport(payload.scan,payload.portalReportUrl);
  return enqueue(id, async () => {
    const [state, latestTab, latestPrefs] = await Promise.all([
      tabState(id), chrome.tabs.get(id).catch(() => null), settings()
    ]);
    if (!latestTab || state.navigation !== started.navigation || latestPrefs.portal !== prefs.portal ||
        (current ? latestTab.url !== url : (state.selectedTarget !== url || state.selected?.checkedAt !== started.selected?.checkedAt))) {
      return {error:"The check target changed. Run the report again for the link you want to inspect."};
    }
    if (current) {
      state.current = result;
      await badge(id,state);
      await updateChip(id,url,result,latestPrefs);
    } else state.selected = result;
    await write(id,state);
    return {ok:true,portalReportUrl:result.portalReportUrl};
  });
}

async function handle(message) {
  if (message.type === "openai-settings") return openaiSettings(message.key,message.clear === true);
  if (message.type === "settings") {
    const next = {...await settings()};
    const input = message.patch || {};
    if (typeof input.automatic === "boolean") {
      next.automatic = input.automatic && await accessGranted();
    }
    if (typeof input.tag === "boolean") next.tag = input.tag;
    if (["dark", "light"].includes(input.theme)) next.theme = input.theme;
    if (typeof input.portal === "string") {
      const previous = next.portal;
      next.portal = portalOrigin(input.portal.trim());
      if (input.portal.trim() && !next.portal) return {error: "Use an HTTPS portal address or a local development address."};
      if (previous !== next.portal) await chrome.storage.local.remove("openaiTicket");
    }
    await chrome.storage.local.set({settings: next});
    if (["automatic", "tag", "theme"].some(key => key in input)) {
      void refreshTabs(!("automatic" in input)).catch(() => {});
    }
    return {ok: true};
  }

  const id = message.tabId;
  if (!Number.isInteger(id) || id < 0) return {error: "Open a web page and try again."};
  switch (message.type) {
    case "portal-report":
      return syncReport(id,message.mode,message.inspect === true);
    case "check-current":
      await currentCheck(id, {manual: true});
      return verifyIfEnabled(id,"current");
    case "check-selected": {
      const result = await selectedCheck(id,message.url);
      return result.ok ? verifyIfEnabled(id,"selected") : result;
    }
    case "load-demo":
      return selectedCheck(id, message.url, true);
    case "inspect-demo":
      return enqueue(id, async () => {
        const state = await tabState(id);
        if (!state.selected?.demo || !state.selected.destinationHidden) return {error: "Select the shortened-link example first."};
        state.selected = demoInspection();
        await write(id, state);
        return {ok: true};
      });
    case "flag-demo":
      return enqueue(id, async () => {
        const state = await tabState(id);
        const result = state.selected;
        if (!result?.demo) return {error: "The demo feedback form requires a demo scan."};
        result.demoFlag = {flagId: "demo-flag-01", status: "submitted"};
        await write(id, state);
        return {ok: true};
      });
    default:
      return {error: "Unknown request."};
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (!message || typeof message.type !== "string") return false;
  if (message.type === "open-from-chip" && sender.tab && sender.frameId === 0) {
    chrome.sidePanel.open({windowId: sender.tab.windowId}).then(() => reply({ok: true}),
      () => reply({error: "Open the CampusShield icon from the toolbar."}));
    return true;
  }
  if (!sender.url?.startsWith(chrome.runtime.getURL(""))) return false;
  handle(message).then(reply, () => reply({error: "CampusShield could not complete that action. Try again."}));
  return true;
});
