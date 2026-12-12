import type { Flag, Scan } from "./mockData"

export type DirectoryEntry = {
  university: string
  location: string
  domains: string[]
  links: { label: string; url: string }[]
}

export type Workspace = {
  scans: Scan[]
  flags: Flag[]
  directory: DirectoryEntry[]
  persistent: boolean
  inspectionAvailable: boolean
  reviewer: boolean
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

export async function api<T>(action: string, body?: object, id?: string): Promise<T> {
  const path = new URL("/api/campus", window.location.origin)
  path.searchParams.set("action", action)
  if (id) path.searchParams.set("id", id)
  const response = await fetch(path, {
    method: body ? "POST" : "GET",
    credentials: "same-origin",
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(23_000),
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok || !payload) throw new ApiError(payload?.error || "CampusShield is temporarily unavailable.", response.status)
  return payload as T
}

export function stored<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback } catch { return fallback }
}

export function save<T>(key: string, value: T) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* Storage may be disabled. */ }
}

export function displayDate(date: string) {
  const time = new Date(date)
  return Number.isNaN(time.getTime()) ? date : new Intl.DateTimeFormat(undefined, {dateStyle:"medium",timeStyle:"short"}).format(time)
}

export function dayAge(scan: Scan) {
  const time = Date.parse(scan.checkedAt)
  return Number.isNaN(time) ? scan.dayOffset : Math.max(0, Math.floor((Date.now() - time)/86_400_000))
}

export async function decodeQr(file: Blob): Promise<string> {
  const [{default: decode}, bitmap] = await Promise.all([import("jsqr"), createImageBitmap(file)])
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext("2d", {willReadFrequently:true})
    if (!context) throw new Error("QR decoding is unavailable in this browser.")
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
    const qr = decode(pixels.data, pixels.width, pixels.height, {inversionAttempts:"attemptBoth"})
    if (!qr?.data) throw new Error("No readable QR code was found. Try a sharper image with a clear margin.")
    const decoded = qr.data.trim()
    let url
    try { url = new URL(decoded) } catch { throw new Error("This QR code does not contain a web address.") }
    if (!["http:","https:"].includes(url.protocol) || url.username || url.password) throw new Error("This QR code does not contain a supported web address.")
    return decoded
  } finally { bitmap.close() }
}
