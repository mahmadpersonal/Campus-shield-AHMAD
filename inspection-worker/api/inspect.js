import { timingSafeEqual } from "node:crypto"
import { inspect } from "../inspect.js"

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store")
  if (req.method !== "POST") return res.status(405).json({error:"Method not allowed."})
  const secret = process.env.CAMPUSSHIELD_WORKER_TOKEN
  const value = req.headers.authorization
  const expected = secret && "Bearer " + secret
  if (!secret || secret.length < 32 || typeof value !== "string" || Buffer.byteLength(value) !== Buffer.byteLength(expected) ||
      !timingSafeEqual(Buffer.from(value), Buffer.from(expected))) return res.status(401).json({error:"Unauthorized."})
  let body = req.body
  try { if (typeof body === "string") body = JSON.parse(body) } catch { return res.status(400).json({error:"Invalid request."}) }
  if (typeof body?.url !== "string" || body.url.length > 4096) return res.status(400).json({error:"Invalid URL."})
  return res.status(200).json(await inspect(body.url))
}
