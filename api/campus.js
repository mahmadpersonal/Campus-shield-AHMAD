import { createHmac, randomUUID } from "node:crypto"
import { credential, portalCredential, setPortalCredential, unsealKey } from "../server/openai.js"
import { directory } from "../server/directory.js"
import { extensionSources, inspectScan, quick, validUrl, workerReady } from "../server/scan.js"
import { bucket, equal, guest, hasSecret, login, logout, reviewer, seal, unseal } from "../server/security.js"
import {
  createFlag, getFlags, getScan, Problem, putScan, recentScans, reviewFlags, storageReady, throttle, updateFlag, updateScan
} from "../server/store.js"

const extensionActions = new Set(["extension","openai-extension-key"])
const postActions = new Set(["scan","inspect","extension","claim","flag","review-login","review-logout","review-update","openai-key","openai-extension-key"])
const flagReasons = new Set(["Suspected university impersonation","Unexpected destination","Incorrect verdict","Other"])
const reviewStates = new Set(["Submitted","In review","Resolved"])
const validId = value => typeof value === "string" && /^cs-[0-9a-f-]{36}$/.test(value)
const sourceLabel = value => value === "portal_qr" ? "portal_qr" : "portal_url"
const targetHash = url => createHmac("sha256",process.env.CAMPUSSHIELD_SECRET).update(url.href).digest("base64url")
const inspectEnabled = () => storageReady() && workerReady()
const safeScan = ({targetHash: _internal, ...scan}) => scan

function authorizeOrigin(req, extension) {
  const origin = req.headers.origin
  if (extension && (!origin || /^chrome-extension:\/\/[a-p]{32}$/.test(origin))) return
  if (!origin && req.headers["sec-fetch-site"] !== "cross-site") return
  try {
    if (origin && new URL(origin).host === req.headers.host) return
  } catch {}
  throw new Problem(403, "The request origin is not permitted.")
}

async function readBody(req) {
  if (!String(req.headers["content-type"] || "").startsWith("application/json")) {
    throw new Problem(415,"Send JSON to this endpoint.")
  }
  if (Number(req.headers["content-length"]) > 24_000) throw new Problem(413,"The request is too large.")
  let body = req.body
  if (body === undefined) {
    const parts = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > 24_000) throw new Problem(413,"The request is too large.")
      parts.push(chunk)
    }
    body = Buffer.concat(parts).toString()
  }
  try {
    if (Buffer.isBuffer(body)) body = body.toString()
    if (typeof body === "string") body = JSON.parse(body)
    if (!body || typeof body !== "object" || Array.isArray(body) || JSON.stringify(body).length > 24_000) throw new Error()
    return body
  } catch { throw new Problem(400,"Invalid request body.") }
}

function requireReview(req) {
  if (!reviewer(req)) throw new Problem(401, "Sign in to the reviewer workspace.")
}

function scanId(value) {
  if (!validId(value)) throw new Problem(404, "Report not found.")
  return value
}

async function limitInspection(req, owner) {
  if (!inspectEnabled()) throw new Problem(503, "Live redirect inspection requires the database and isolated worker.")
  await throttle(bucket(req,"inspection"),15,3600)
  if (owner) await throttle("inspection-owner:" + owner,10,3600)
}

export default async function campus(req, res) {
  res.setHeader("Cache-Control","no-store")
  res.setHeader("X-Content-Type-Options", "nosniff")
  try {
    const parsed = new URL(req.url || "/api/campus", "http://localhost")
    const action = parsed.searchParams.get("action") || "bootstrap"
    const id = parsed.searchParams.get("id")
    const extension = extensionActions.has(action)
    const expectedMethod = postActions.has(action) ? "POST" : "GET"

    if (extension && /^chrome-extension:\/\/[a-p]{32}$/.test(req.headers.origin || "")) {
      res.setHeader("Access-Control-Allow-Origin",req.headers.origin)
      res.setHeader("Access-Control-Allow-Methods","POST, OPTIONS")
      res.setHeader("Access-Control-Allow-Headers","Content-Type")
      res.setHeader("Vary","Origin")
      if (req.method === "OPTIONS") { res.status(204).end(); return }
    }
    if (req.method !== expectedMethod) throw new Problem(405,"Method not allowed.")
    authorizeOrigin(req, extension)
    const body = expectedMethod === "POST" ? await readBody(req) : null
    const owner = extension ? null : guest(req,res)
    const persistent = storageReady()
    const openaiKey = extension ? unsealKey(body?.aiTicket,"extension") : unsealKey(portalCredential(req),"portal")

    switch (action) {
      case "bootstrap": {
        const [scans,flags] = persistent ? await Promise.all([recentScans(owner),getFlags(owner)]) : [[],[]]
        return res.json({scans:scans.map(safeScan),flags,directory,persistent,inspectionAvailable:inspectEnabled(),reviewer:reviewer(req)})
      }
      case "openai-status":
        return res.json({configured:Boolean(openaiKey),available:hasSecret()})
      case "openai-key": {
        if (!hasSecret()) throw new Problem(503,"Set CAMPUSSHIELD_SECRET on the portal deployment first.")
        if (body.clear !== true && persistent) await throttle(bucket(req,"ai-settings"),10,900)
        setPortalCredential(res,body.clear === true ? null : credential(body.key,"portal"))
        return res.json({configured:body.clear !== true})
      }
      case "openai-extension-key": {
        if (!hasSecret()) throw new Problem(503,"Set CAMPUSSHIELD_SECRET on the portal deployment first.")
        if (persistent) await throttle(bucket(req,"ai-extension-settings"),10,900)
        return res.json({ticket:credential(body.key,"extension")})
      }
      case "scan": {
        if (persistent) await throttle(bucket(req,"quick"),120,3600)
        const url = validUrl(body.url)
        const report = await quick(url,sourceLabel(body.source),undefined,{useModel:persistent&&!openaiKey,openaiKey})
        if (persistent) {
          const stored = await putScan({...report,targetHash:targetHash(url)},owner)
          const {targetHash: _private, ...safe} = stored
          return res.json({scan:safe})
        }
        return res.json({scan:report})
      }
      case "report": {
        if (!persistent) throw new Problem(404,"This report is unavailable to your session.")
        const stored = await getScan(scanId(id),owner)
        if (!stored) throw new Problem(404,"This report is unavailable to your session.")
        const {targetHash: _private, ...scan} = stored
        return res.json({scan})
      }
      case "inspect": {
        await limitInspection(req,owner)
        const stored = await getScan(scanId(body.id),owner)
        if (!stored) throw new Problem(404,"This report is unavailable to your session.")
        const url = validUrl(body.url)
        if (!equal(stored.targetHash,targetHash(url))) throw new Problem(400,"Enter the same URL used in the quick check.")
        const updated = await updateScan(await inspectScan(stored,url,openaiKey),owner)
        const {targetHash: _private, ...scan} = updated
        return res.json({scan})
      }
      case "extension": {
        if (!hasSecret()) throw new Problem(503,"The portal needs a server secret for extension handoff.")
        if (!extensionSources.has(body.source)) throw new Problem(400,"Invalid scan source.")
        const url = validUrl(body.url)
        if (body.inspect === true) await limitInspection(req,null)
        else if (persistent) await throttle(bucket(req,"extension-quick"),90,3600)
        const quickScan = await quick(url,body.source,undefined,{openaiKey:body.inspect === true ? null : openaiKey})
        const scan = body.inspect === true ? await inspectScan(quickScan,url,openaiKey) : quickScan
        const token = seal({...scan,targetHash:targetHash(url)})
        return res.json({scan,portalReportUrl:scan.reportUrl + "#report=" + token})
      }
      case "claim": {
        const scan = unseal(body.token,scanId(body.id))
        const result = persistent ? await putScan(scan,owner) : scan
        return res.json({scan:safeScan(result)})
      }
      case "flag": {
        if (!persistent) throw new Problem(503,"The review inbox needs shared storage before accepting flags.")
        await throttle(bucket(req,"flag"),25,3600)
        const scan = await getScan(scanId(body.scanId),owner)
        if (!scan) throw new Problem(404,"This report is unavailable to your session.")
        if (!flagReasons.has(body.reason)) throw new Problem(400,"Choose a reason.")
        const note = typeof body.note === "string" ? body.note.trim() : ""
        if (note.length > 500) throw new Problem(400,"The note is limited to 500 characters.")
        const flag = {id:"cs-"+randomUUID(),scanId:scan.id,domain:scan.destinationHost,
          reason:body.reason,note,status:"Submitted",submittedAt:new Date().toISOString(),originalVerdict:scan.verdict}
        const {targetHash: _private, ...snapshot} = scan
        return res.json({flag:await createFlag(flag,snapshot,owner)})
      }
      case "review-login":
        if (!persistent) throw new Problem(503,"The reviewer workspace needs shared storage.")
        await throttle(bucket(req,"review-login"),6,900)
        login(req,res,body.password)
        return res.json({ok:true})
      case "review-logout":
        logout(res)
        return res.json({ok:true})
      case "review-cases":
        requireReview(req)
        return res.json(await reviewFlags())
      case "review-update": {
        requireReview(req)
        const resolution = typeof body.resolution === "string" ? body.resolution.trim() : ""
        if (!validId(body.id) || !reviewStates.has(body.status) || resolution.length > 1500 || (body.status === "Resolved" && !resolution)) {
          throw new Problem(400,"Select a valid status and add a resolution note when resolving.")
        }
        return res.json({flag:await updateFlag(body.id,body.status,resolution)})
      }
      default: throw new Problem(404,"Endpoint not found.")
    }
  } catch (error) {
    const problem = error instanceof Problem ? error : new Problem(500,"CampusShield could not complete the request.")
    return res.status(problem.status).json({error:problem.message})
  }
}
