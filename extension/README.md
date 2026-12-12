# CampusShield Chrome extension

CampusShield is a standalone Manifest V3 extension for Chrome 116 or later. The package uses bundled HTML, CSS, JavaScript, and icons. Start with **Manual** mode or opt in to automatic page checks.

## Install on your computer

1. Extract the ZIP.
2. Open `chrome://extensions` in Chrome and turn on **Developer mode**.
3. Select **Load unpacked** and choose the extracted `CampusShield_extension` folder that contains `manifest.json`. Pin the extension from Chrome’s Extensions menu if desired.

## Use it

- On an ordinary web page, open the CampusShield toolbar icon and choose **Check this page**. Use **Open side panel** for the full evidence and actions.
- Right-click a link and select **Check with CampusShield**. The extension evaluates the link address without following it. In the side panel, **Selected link** also accepts pasted URLs.
- Select **Manual** in the header or use **Settings** to enable automatic page checks. Chrome requests site access. **On-page tag** controls the dismissible label. The toolbar badge reflects the current page only.
- In the side panel, open **Try a demo link**, choose **Short fee link**, then choose **Inspect demo destination**. The extension shows a simulated redirect chain and a Higher risk result. **Flag this link** creates a local demo receipt.
- Save your deployed Vercel origin in **Settings → CampusShield portal address**. **Open portal** opens that origin. **View full report** opens the authorized report URL when present. The shared demo route is `/scans/demo-short-fee-01`.

## Current detection and integration

The local analyzer checks URL properties including known shortener domains, encoded domains, numeric hosts, and unencrypted HTTP. Green indicates fewer observed URL warning signs. Scan state is retained per tab for the browser session. Local display records omit URL paths, queries and fragments. Ordinary checks run on-device. Credentials and QR images stay outside this extension’s workflow.

After saving the deployed portal address, live **View full report** and **Flag this link** connect to the portal API. Chrome asks for access to that configured origin. The live flag form opens within the exact authorized portal report. **Inspect destination** requires the portal's isolated worker and database. The built-in demos remain available without those services. Normal URL checks stay on-device. A selected address is held only in this browser session so it can be supplied for an explicitly requested portal check.

The portal authorizes report handoffs independently of the extension. The configured portal origin is used only for CampusShield API requests and report navigation. The browser extension rejects report links that do not match that origin.

## Files

- `manifest.json` declares Chrome capabilities and entry points.
- `worker.js` manages per-tab state, the context menu, badges, settings and optional tag injection.
- `checks.js` contains local URL checks, fictional examples and portal link validation.
- `panel.html` and `popup.html` are separate Chrome entry points sharing `ui.js` and `ui.css`.
- `chip.js` displays the on-page tag in an isolated shadow root.

In **Settings**, save the deployed portal URL and add an **OpenAI API key** to send manual checks to the configured backend. Automatic page checks stay on-device. Use **Remove key** to disable the integration on this installation.
