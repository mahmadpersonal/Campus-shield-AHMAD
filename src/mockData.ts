export type Verdict = "lower_observed_risk" | "needs_review" | "higher_risk"
export type Source = "portal_url" | "portal_qr" | "current_page" | "selected_link"
export type ReviewStatus = "Submitted" | "In review" | "Resolved"

export type Evidence = { title: string; detail: string; tone: "good" | "warn" | "bad" | "info" }
export type RedirectHop = { url: string; status?: number }

export type Scan = {
  id: string
  inputUrl: string
  destinationHost: string
  verdict: Verdict
  scanMode: "Quick check" | "Destination inspection"
  source: Source
  checkedAt: string
  dayOffset: number
  checkLocation: string
  redirectChain?: RedirectHop[]
  evidence: Evidence[]
  officialMatch?: string
  recommendedAction: string
  destinationHidden?: boolean
  inspectionMessage?: string
  demo?: boolean
  reportUrl: string
}

export type Flag = {
  id: string
  scanId: string
  domain: string
  reason: string
  note: string
  status: ReviewStatus
  submittedAt: string
  originalVerdict: Verdict
  resolution?: string
}

export const verdictLabel: Record<Verdict, string> = {
  lower_observed_risk: "Lower observed risk",
  needs_review: "Needs review",
  higher_risk: "Higher risk",
}

export const sourceLabel: Record<Source, string> = {
  portal_url: "Pasted link",
  portal_qr: "QR image",
  current_page: "Current page",
  selected_link: "Selected link",
}

export const scans: Scan[] = [
  {
    id: "demo-short-fee-01",
    inputUrl: "https://campus-short.example/fees",
    destinationHost: "verify-registration.example",
    verdict: "higher_risk",
    scanMode: "Destination inspection",
    source: "selected_link",
    checkedAt: "Today, 10:42 AM",
    dayOffset: 0,
    checkLocation: "Isolated CampusShield service",
    redirectChain: [
      { url: "https://campus-short.example/fees", status: 302 },
      { url: "https://verify-registration.example/fees", status: 200 },
    ],
    evidence: [
      { title: "Destination differs from link", detail: "The short link opened a different, unrelated domain.", tone: "bad" },
      { title: "University name used on external host", detail: "The page uses campus language but is not in the official directory.", tone: "warn" },
      { title: "Newly observed destination", detail: "This destination has limited history in the demo service.", tone: "info" },
    ],
    recommendedAction: "Do not enter payment or sign-in details. Use the Official Portals directory instead.",
    reportUrl: "/scans/demo-short-fee-01",
  },
  {
    id: "scan-8K2P1",
    inputUrl: "https://student.northbridge.example/login",
    destinationHost: "student.northbridge.example",
    verdict: "lower_observed_risk",
    scanMode: "Quick check",
    source: "portal_url",
    checkedAt: "Today, 9:16 AM",
    dayOffset: 0,
    checkLocation: "CampusShield portal",
    officialMatch: "Northbridge University — Student login",
    evidence: [
      { title: "Official domain match", detail: "This exact host is listed by Northbridge University.", tone: "good" },
      { title: "Secure connection", detail: "The destination uses a valid encrypted connection.", tone: "good" },
    ],
    recommendedAction: "This destination matches the official directory. You can continue with normal care.",
    reportUrl: "/scans/scan-8K2P1",
  },
  {
    id: "scan-7Q4M9",
    inputUrl: "https://scholarship-update.example/apply",
    destinationHost: "scholarship-update.example",
    verdict: "needs_review",
    scanMode: "Quick check",
    source: "portal_qr",
    checkedAt: "Yesterday, 4:08 PM",
    dayOffset: 1,
    checkLocation: "CampusShield portal",
    evidence: [
      { title: "No official match", detail: "The domain is not listed for any demo university.", tone: "warn" },
      { title: "QR destination decoded", detail: "The QR image points directly to this address.", tone: "info" },
    ],
    recommendedAction: "Confirm the scholarship from your university website before continuing.",
    reportUrl: "/scans/scan-7Q4M9",
  },
  {
    id: "scan-6R1B3",
    inputUrl: "https://library.westford.example",
    destinationHost: "library.westford.example",
    verdict: "lower_observed_risk",
    scanMode: "Quick check",
    source: "current_page",
    checkedAt: "3 days ago",
    dayOffset: 3,
    checkLocation: "Chrome extension",
    officialMatch: "Westford College — Library",
    evidence: [{ title: "Official domain match", detail: "Listed as Westford College's library portal.", tone: "good" }],
    recommendedAction: "The page matches the verified university record.",
    reportUrl: "/scans/scan-6R1B3",
  },
  {
    id: "scan-5T9N2",
    inputUrl: "http://fees-notice.example/urgent",
    destinationHost: "fees-notice.example",
    verdict: "higher_risk",
    scanMode: "Quick check",
    source: "selected_link",
    checkedAt: "6 days ago",
    dayOffset: 6,
    checkLocation: "Chrome extension",
    evidence: [
      { title: "Unencrypted destination", detail: "The link does not use an encrypted connection.", tone: "bad" },
      { title: "Urgency pattern", detail: "The address and page language use payment urgency.", tone: "warn" },
    ],
    recommendedAction: "Close the page and locate your fee portal in the Official Portals directory.",
    reportUrl: "/scans/scan-5T9N2",
  },
  {
    id: "scan-4D8X7",
    inputUrl: "https://events.northbridge.example/welcome",
    destinationHost: "events.northbridge.example",
    verdict: "lower_observed_risk",
    scanMode: "Quick check",
    source: "portal_url",
    checkedAt: "12 days ago",
    dayOffset: 12,
    checkLocation: "CampusShield portal",
    officialMatch: "Northbridge University — Events",
    evidence: [{ title: "Official domain match", detail: "The events host is verified in the directory.", tone: "good" }],
    recommendedAction: "The destination is verified. Continue with normal care.",
    reportUrl: "/scans/scan-4D8X7",
  },
  {
    id: "scan-3A2J6",
    inputUrl: "https://tiny-campus.example/a2f",
    destinationHost: "tiny-campus.example",
    verdict: "needs_review",
    scanMode: "Quick check",
    source: "portal_url",
    checkedAt: "21 days ago",
    dayOffset: 21,
    checkLocation: "CampusShield portal",
    evidence: [{ title: "Destination hidden", detail: "This shortened address needs destination inspection.", tone: "warn" }],
    recommendedAction: "Inspect the destination before opening this link.",
    reportUrl: "/scans/scan-3A2J6",
  },
  {
    id: "scan-2F7L4",
    inputUrl: "https://admissions.eastlake.example/status",
    destinationHost: "admissions.eastlake.example",
    verdict: "lower_observed_risk",
    scanMode: "Quick check",
    source: "portal_qr",
    checkedAt: "48 days ago",
    dayOffset: 48,
    checkLocation: "CampusShield portal",
    officialMatch: "Eastlake Institute — Admissions",
    evidence: [{ title: "Official domain match", detail: "The admissions host is verified.", tone: "good" }],
    recommendedAction: "This matches the verified admissions portal.",
    reportUrl: "/scans/scan-2F7L4",
  },
]

export const initialFlags: Flag[] = [
  {
    id: "CS-24018",
    scanId: "scan-5T9N2",
    domain: "fees-notice.example",
    reason: "Suspected university impersonation",
    note: "This arrived in a class group and asks for payment today.",
    status: "In review",
    submittedAt: "6 days ago",
    originalVerdict: "higher_risk",
  },
  {
    id: "CS-23971",
    scanId: "scan-7Q4M9",
    domain: "scholarship-update.example",
    reason: "Unexpected destination",
    note: "The QR was on a poster outside the student center.",
    status: "Submitted",
    submittedAt: "Yesterday",
    originalVerdict: "needs_review",
  },
]

export const portals = [
  { university: "Northbridge University", location: "Northbridge", domains: ["northbridge.example"], links: ["Main website", "Student login", "Fee portal", "Events"] },
  { university: "Westford College", location: "Westford", domains: ["westford.example"], links: ["Main website", "Library", "Student services"] },
  { university: "Eastlake Institute", location: "Eastlake", domains: ["eastlake.example"], links: ["Main website", "Admissions", "Applicant status"] },
]

export const config = {
  extensionInstallUrl: "/CampusShield_Chrome_Extension.zip",
}

export function createScan(url: string, source: Source): Scan {
  const host = (() => { try { return new URL(url).hostname } catch { return "unavailable" } })()
  const short = host.includes("short") || host.includes("tiny")
  const risky = host.includes("verify") || host.includes("fee") || host.includes("urgent")
  const official = host.endsWith(".northbridge.example") || host.endsWith(".westford.example") || host.endsWith(".eastlake.example")
  const verdict: Verdict = risky ? "higher_risk" : short ? "needs_review" : official ? "lower_observed_risk" : "needs_review"
  const id = `scan-${Math.random().toString(36).slice(2, 7).toUpperCase()}`
  return {
    id,
    inputUrl: url,
    destinationHost: host,
    verdict,
    scanMode: "Quick check",
    source,
    checkedAt: "Just now",
    dayOffset: 0,
    checkLocation: "CampusShield portal",
    officialMatch: official ? "Verified demo university domain" : undefined,
    evidence: official
      ? [{ title: "Official domain match", detail: "This host matches a verified university record.", tone: "good" }]
      : [{ title: short ? "Destination hidden" : "No official match", detail: short ? "Inspect this shortened address before opening it." : "This domain is not in the official directory.", tone: "warn" }],
    recommendedAction: official ? "The domain is verified. Continue with normal care." : short ? "Inspect the destination before opening this link." : "Confirm the destination with your university before continuing.",
    destinationHidden: short,
    demo: true,
    reportUrl: `/scans/${id}`,
  }
}
