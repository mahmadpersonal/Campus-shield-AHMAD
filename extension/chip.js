(() => {
  if (globalThis.campusShieldChipLoaded) return;
  globalThis.campusShieldChipLoaded = true;
  let host;
  let current = "";
  let dismissed = "";

  function remove() {
    host?.remove();
    host = null;
  }

  chrome.runtime.onMessage.addListener(message => {
    if (message.type === "campusshield:clear") {
      remove();
      return;
    }
    if (message.type !== "campusshield:show" || message.expected !== location.href) return;
    if (current !== location.href) {
      dismissed = "";
      current = location.href;
    }
    if (dismissed === current) return;
    remove();
    host = document.createElement("div");
    host.style.cssText = "all:initial !important;position:fixed !important;top:14px !important;right:14px !important;z-index:2147483646 !important;";
    const root = host.attachShadow({mode: "closed"});
    const style = document.createElement("style");
    style.textContent = `
      :host{color-scheme:light dark}
      .tag{display:flex;align-items:center;border:1px solid var(--edge);border-radius:10px;padding:3px;background:var(--bg);
        color:var(--ink);font:600 12px/1.25 system-ui,sans-serif;box-shadow:0 4px 20px #071b2b35}
      button{font:inherit;cursor:pointer;border:0;background:transparent;color:inherit;padding:7px;border-radius:6px}
      button:hover{background:var(--edge)} button:focus-visible{outline:2px solid #578aff}
      .signal{width:7px;height:7px;background:var(--signal);border-radius:50%;display:inline-block;margin-right:6px}
      .name{margin-right:6px}
      @media(max-width:420px){.name{display:none}}
    `;
    const tag = document.createElement("div");
    tag.className = "tag";
    const light = message.theme === "light";
    const tones = {high: "#e65a75", review: "#eac16d", low: "#42cda6"};
    tag.style.setProperty("--bg", light ? "#fff" : "#172137");
    tag.style.setProperty("--ink", light ? "#182742" : "#edf3fc");
    tag.style.setProperty("--edge", light ? "#cbd7e8" : "#34425e");
    tag.style.setProperty("--signal", tones[message.status.tone]);
    const open = document.createElement("button");
    open.type = "button";
    const dot = document.createElement("span");
    dot.className = "signal";
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = "CampusShield";
    open.append(dot, name, document.createTextNode(message.status.title));
    open.addEventListener("click", () => {
      chrome.runtime.sendMessage({type:"open-from-chip"}).then(r => {
        if (r?.error) open.textContent = r.error;
      }).catch(() => { open.textContent = "Open CampusShield from the toolbar"; });
    });
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "×";
    close.setAttribute("aria-label", "Dismiss CampusShield tag");
    close.onclick = () => { dismissed = current; remove(); };
    tag.append(open, close);
    root.append(style, tag);
    document.documentElement.append(host);
  });
})();
