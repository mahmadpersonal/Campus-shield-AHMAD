import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto"
import { Problem } from "./store.js"

export const hasSecret = () => Boolean(process.env.CAMPUSSHIELD_SECRET?.length >= 32)
const secret = () => process.env.CAMPUSSHIELD_SECRET

export function equal(left, right) {
  if (typeof left !== "string" || typeof right !== "string") return false
  const a = Buffer.from(left), b = Buffer.from(right)
  return a.length === b.length && timingSafeEqual(a, b)
}

export function bucket(req, action) {
  const address = (process.env.VERCEL && req.headers["x-vercel-forwarded-for"]?.split(",")[0]?.trim())
    || req.socket?.remoteAddress || "unknown"
  return action + ":" + createHmac("sha256", secret()).update(address).digest("hex")
}

function sign(value) {
  return createHmac("sha256", secret()).update(value).digest("base64url")
}

function issued(kind, id, seconds) {
  const value = [kind,id,Math.floor(Date.now()/1000)+seconds].join(".")
  return value + "." + sign(value)
}

function read(req, cookie, purpose) {
  if (!hasSecret()) return null
  const value = req.headers.cookie?.split(";").map(s => s.trim()).find(s => s.startsWith(cookie + "="))?.slice(cookie.length + 1)
  const parts = value?.split(".")
  if (!parts || parts.length !== 4) return null
  const [type,id,time,mac] = parts
  if (type !== purpose || !/^\d{10}$/.test(time) || Number(time) < Date.now()/1000 || !equal(mac,sign(parts.slice(0,3).join(".")))) return null
  return id
}

function write(res, name, value, seconds) {
  const secure = process.env.VERCEL || process.env.NODE_ENV === "production" ? "; Secure" : ""
  const existing = res.getHeader("Set-Cookie") || []
  res.setHeader("Set-Cookie", [...(Array.isArray(existing) ? existing : [existing]),
    `${name}=${value}; Max-Age=${seconds}; Path=/; HttpOnly; SameSite=Lax${secure}`])
}

export function guest(req, res) {
  if (!hasSecret()) return null
  const known = read(req, "cs_guest", "guest")
  if (known) return known
  const id = randomUUID()
  const seconds = 90 * 86400
  write(res, "cs_guest", issued("guest", id, seconds), seconds)
  return id
}

export const reviewer = req => read(req, "cs_review", "review") === "workspace"

export function login(req, res, password) {
  const [salt, hash] = (process.env.CAMPUSSHIELD_REVIEWER_HASH || "").split(":")
  if (!/^[0-9a-f]{32}$/.test(salt || "") || !/^[0-9a-f]{128}$/.test(hash || "")) {
    throw new Problem(503, "Reviewer access has not been configured.")
  }
  if (typeof password !== "string" || password.length > 200 ||
      !equal(scryptSync(password,salt,64).toString("hex"), hash)) {
    throw new Problem(401, "Reviewer password is incorrect.")
  }
  write(res, "cs_review", issued("review","workspace",8*3600), 8*3600)
}

export const logout = res => write(res, "cs_review", "", 0)

function handoffKey() {
  if (!hasSecret()) throw new Problem(503, "Portal handoff is not configured on this deployment.")
  return createHash("sha256").update("CampusShield handoff v1:").update(secret()).digest()
}

export function seal(scan, seconds = 15*60) {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", handoffKey(), iv)
  const data = Buffer.concat([cipher.update(JSON.stringify({scan, expires: Date.now() + seconds*1000})), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url")
}

export function unseal(token, id) {
  const key = handoffKey()
  try {
    if (typeof token !== "string" || !/^[A-Za-z0-9_-]{40,18000}$/.test(token)) throw new Error()
    const bytes = Buffer.from(token,"base64url")
    const decipher = createDecipheriv("aes-256-gcm",key,bytes.subarray(0,12))
    decipher.setAuthTag(bytes.subarray(12,28))
    const {scan,expires} = JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString())
    if (Date.now() >= expires || scan?.id !== id) throw new Error()
    return scan
  } catch {
    throw new Problem(404, "The report link is invalid or has expired. Open it again from CampusShield.")
  }
}
