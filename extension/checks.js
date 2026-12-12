export const SOURCES = {current: "current_page", selected: "selected_link"};
export const ORIGINS = ["http://*/*", "https://*/*"];
export const DEFAULTS = {automatic: false, tag: true, theme: "dark", portal: ""};
export const VERDICTS = {
  lower_observed_risk: {title: "Lower observed risk", badge: "LOW", tone: "low", color: "#166650"},
  needs_review: {title: "Needs review", badge: "CHK", tone: "review", color: "#8B5815"},
  higher_risk: {title: "Higher risk", badge: "RISK", tone: "high", color: "#A4364D"}
};

const shortHosts = new Set(["bit.ly", "tinyurl.com", "t.co", "ow.ly", "cutt.ly", "is.gd", "rebrand.ly", "rb.gy", "lnkd.in", "shorturl.at"]);
const demoHosts = new Set(["portal.northbridge.example", "campus-short.example", "verify-registration.example"]);

export function webAddress(input) {
  if (typeof input !== "string" || input.length > 8192) return null;
  try {
    const url = new URL(input.trim());
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password && url.hostname ? url : null;
  } catch {
    return null;
  }
}

export function portalOrigin(input) {
  const url = webAddress(input);
  if (!url) return "";
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  return url.protocol === "https:" || local ? url.origin : "";
}

export function reportLink(portal, reportUrl) {
  const origin = portalOrigin(portal);
  if (!origin || !reportUrl) return "";
  try {
    const target = new URL(reportUrl, origin);
    return target.origin === origin && target.pathname.startsWith("/scans/")
      && !target.username && !target.password ? target.href : "";
  } catch {
    return "";
  }
}

function signal(id, title, detail, level) {
  return {id, title, detail, signal: level};
}

export function assess(input, source = SOURCES.selected, {demo = false} = {}) {
  const url = webAddress(input);
  if (!url) return null;
  const hostname = url.hostname.replace(/\.$/, "");
  const evidence = [];
  const hidden = shortHosts.has(hostname) || (demo && hostname === "campus-short.example");
  const rawAddress = hostname.startsWith("[") || /^(?:\d{1,3}\.){3}\d{1,3}$/.test(hostname);
  const encodedName = hostname.split(".").some(label => label.startsWith("xn--"));
  const insecure = url.protocol === "http:";
  const accountLanguage = /(?:login|sign[ -]?in|verify|payment|credential|password|fee)/i.test(hostname + url.pathname);
  if (hidden) evidence.push(signal("shortened", "Destination is hidden", "This short link can redirect to a different website.", "caution"));
  if (encodedName) evidence.push(signal("encoded", "Encoded domain name", "Read the hostname carefully and compare it with a known university address.", "caution"));
  if (rawAddress) evidence.push(signal("numeric", "Numeric host", "The URL uses an IP address in place of a recognizable domain.", "caution"));
  if (insecure) evidence.push(signal("http", "Unencrypted HTTP link", "Avoid submitting passwords or payment details over HTTP.", "caution"));
  if (accountLanguage && (rawAddress || encodedName || insecure)) {
    evidence.push(signal("account", "Account or payment wording", "Verify requests for account details or payments through a known university portal.", "caution"));
  }

  let verdict = hidden || encodedName || rawAddress || insecure ? "needs_review" : "lower_observed_risk";
  if (rawAddress && insecure && accountLanguage) {
    verdict = "higher_risk";
    evidence.unshift(signal("unverified-account", "Unencrypted account or payment link", "The address combines account or payment wording with HTTP and a numeric host.", "warning"));
  }
  let officialDomainMatch = null;
  if (demo && hostname === "verify-registration.example") {
    verdict = "higher_risk";
    evidence.unshift(signal("demo-impersonation", "Simulated university impersonation", "This training example represents a fee request hosted outside the sample university’s verified directory.", "warning"));
  }
  if (demo && hostname === "portal.northbridge.example") {
    officialDomainMatch = {universityName: "Northbridge University (demo)", hostname, verificationDate: null};
    evidence.unshift(signal("demo-match", "Sample university domain matched", "The domain matches the fictional directory entry in this demo.", "informational"));
  }
  if (!evidence.length) {
    evidence.push(signal("basic", "No common URL warning signs", "This check looked at the address. The site’s content and reputation have not been verified.", "informational"));
  }
  const recommendedAction = verdict === "higher_risk"
    ? "Avoid entering credentials or payment details. Go through your university’s official portal."
    : verdict === "needs_review"
      ? "Confirm the destination through a known university channel before continuing."
      : "Use a known university address before entering credentials or making a payment.";

  return {
    scanId: null, source, mode: "quick_check", checkLocation: "on_device", verdict,
    destinationHidden: hidden, inspectionState: "not_requested", inspectionMessage: null,
    inputDisplayUrl: url.origin + "/", destinationHost: hidden ? null : hostname,
    redirectChain: [], evidence, officialDomainMatch, recommendedAction, checkedAt: new Date().toISOString(),
    portalReportUrl: null, demo: demo && demoHosts.has(hostname)
  };
}

export function demoInspection() {
  return {
    ...assess("https://verify-registration.example/fees", SOURCES.selected, {demo: true}),
    scanId: "demo-short-fee-01", mode: "destination_inspection", checkLocation: "server",
    inspectionState: "completed", inputDisplayUrl: "https://campus-short.example/fees",
    redirectChain: [
      {position: 1, hostname: "campus-short.example", displayUrl: "https://campus-short.example/fees", httpStatus: 302},
      {position: 2, hostname: "verify-registration.example", displayUrl: "https://verify-registration.example/fees", httpStatus: 200}
    ],
    portalReportUrl: "/scans/demo-short-fee-01"
  };
}
