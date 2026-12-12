import { randomUUID } from "node:crypto"
import { assess, webAddress } from "../extension/checks.js"
import { assessWithOpenAI } from "./openai.js"
import { directory } from "./directory.js"
import { Problem } from "./store.js"

export const extensionSources = new Set(["current_page", "selected_link"])
export const workerReady = () => Boolean(process.env.CAMPUSSHIELD_WORKER_URL && process.env.CAMPUSSHIELD_WORKER_TOKEN?.length >= 32)

export function validUrl(input) {
  const url = typeof input === "string" && input.length <= 4096 ? webAddress(input) : null
  if (!url) throw new Problem(400,"Enter a complete HTTP or HTTPS link without credentials.")
  url.hash = ""
  return url
}

async function modelEvidence(url) {
  if (!process.env.CAMPUSSHIELD_MODEL_URL || !process.env.CAMPUSSHIELD_MODEL_TOKEN) return null
  try {
    const endpoint = new URL(process.env.CAMPUSSHIELD_MODEL_URL)
    if (endpoint.protocol !== "https:") return null
    const response = await fetch(endpoint, {
      method:"POST", redirect:"error", signal:AbortSignal.timeout(2500),
      headers:{"Content-Type":"application/json",Authorization:"Bearer " + process.env.CAMPUSSHIELD_MODEL_TOKEN},
      body:JSON.stringify({url:url.origin + "/"})
    })
    if (!response.ok) return null
    const {phishingProbability} = await response.json()
    return typeof phishingProbability === "number" && phishingProbability >= 0 && phishingProbability <= 1
      ? phishingProbability : null
  } catch { return null }
}

export async function quick(url, source, id = "cs-" + randomUUID(), options = {}) {
  const check = assess(url.href, source)
  const match = directory.find(entry => entry.domains.includes(url.hostname.toLowerCase().replace(/\.$/, "")))
  const evidence = check.evidence.map(e => ({
    title:e.title, detail:e.detail, tone:({informational:"info",caution:"warn",warning:"bad"})[e.signal]
  }))
  let verdict = check.verdict
  const score = options.useModel ? await modelEvidence(url) : null
  if (score != null && score >= .9) {
    evidence.unshift({title:"Model flagged this hostname",detail:"An additional model check found a pattern associated with suspicious URLs. Confirm it through a trusted source.",tone:"warn"})
    if (verdict === "lower_observed_risk") verdict = "needs_review"
  }
  if (match) evidence.unshift({title:"Official directory match",detail:`This hostname is listed for ${match.university}.`,tone:"good"})
  const ai = await assessWithOpenAI(options.openaiKey,url,evidence,{inspect:options.inspect})
  if (ai?.unavailable) {
    evidence.unshift({title:"OpenAI assessment unavailable",detail:"CampusShield used its local rules. Check your OpenAI key, billing, or try again.",tone:"info"})
  } else if (ai) {
    evidence.unshift({title:"OpenAI assessment",detail:ai.reason,tone:ai.review ? "warn" : "info"})
    if (ai.review && verdict === "lower_observed_risk") verdict = "needs_review"
  }
  if (source === "portal_qr") evidence.push({title:"QR destination decoded",detail:"The address was extracted from the QR image in your browser.",tone:"info"})
  return {
    id, inputUrl:check.inputDisplayUrl, destinationHost:check.destinationHost || "Destination unknown", verdict,
    scanMode:"Quick check", source, checkedAt:new Date().toISOString(), dayOffset:0,
    checkLocation:extensionSources.has(source) ? "Browser extension · URL rules" : "CampusShield · URL analysis",
    evidence, officialMatch:match?.university,
    recommendedAction:verdict === "higher_risk" ? "Avoid entering credentials or payment details. Use your university’s official portal."
      : verdict === "needs_review" ? "Confirm the destination through a known university channel."
      : "Few URL warning signs were observed. Verify requests for payment or personal information through your university.",
    reportUrl:"/scans/" + id, destinationHidden:check.destinationHidden
  }
}

export async function inspectScan(scan, url, openaiKey) {
  if (!workerReady()) throw new Problem(503,"Live destination inspection has not been configured.")
  const endpoint = new URL(process.env.CAMPUSSHIELD_WORKER_URL)
  const dev = !process.env.VERCEL && process.env.NODE_ENV !== "production" && endpoint.hostname === "127.0.0.1"
  if (endpoint.protocol !== "https:" && !dev) throw new Problem(503,"The inspection worker needs an HTTPS endpoint.")
  const fallback = {state:"inconclusive", hops:[], message:"The inspection service did not return a result."}
  let observed
  try {
    const response = await fetch(endpoint, {
      method:"POST", redirect:"error", signal:AbortSignal.timeout(12500),
      headers:{"Content-Type":"application/json",Authorization:"Bearer " + process.env.CAMPUSSHIELD_WORKER_TOKEN},
      body:JSON.stringify({url:url.href})
    })
    observed = response.ok ? await response.json() : fallback
  } catch { observed = fallback }
  const hops = (Array.isArray(observed.hops) ? observed.hops.slice(0,5) : []).flatMap(hop => {
    const target = webAddress(hop?.url)
    return target ? [{url:target.origin, status:Number.isInteger(hop.status) ? hop.status : undefined}] : []
  })
  const target = observed.state === "completed" ? webAddress(observed.finalUrl) : null
  const updated = {
    ...scan, checkedAt:new Date().toISOString(), scanMode:"Destination inspection",
    checkLocation:"Isolated destination worker", redirectChain:hops, destinationHidden:!target, inspectionMessage:undefined
  }
  if (!target) return {
    ...updated, verdict:scan.verdict === "higher_risk" ? "higher_risk" : "needs_review",
    inspectionMessage:typeof observed.message === "string" ? observed.message.slice(0,180) : fallback.message
  }
  const final = await quick(target, scan.source, scan.id, {useModel:true,openaiKey,inspect:true})
  const different = url.hostname !== target.hostname
  const evidence = [...final.evidence]
  if (different) evidence.unshift({title:"Redirect changes the destination",detail:`The observed final hostname was ${target.hostname}.`,tone:"info"})
  const verdict = scan.verdict === "higher_risk" || final.verdict === "higher_risk" ? "higher_risk" : final.verdict
  return {...updated,destinationHost:target.hostname,officialMatch:final.officialMatch,verdict,
    evidence:scan.verdict === "higher_risk" ? [...scan.evidence,...evidence] : evidence,
    recommendedAction:verdict === "higher_risk" ? "Avoid entering credentials or payment details. Use the official portal." : final.recommendedAction
  }
}
