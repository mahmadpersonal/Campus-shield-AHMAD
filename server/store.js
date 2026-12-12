export class Problem extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export function storageReady() {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY && process.env.CAMPUSSHIELD_SECRET?.length >= 32)
}

async function db(route, {method = "GET", body, params, prefer} = {}) {
  if (!storageReady()) throw new Problem(503, "Shared storage is unavailable on this deployment.")
  const link = new URL("/rest/v1/" + route, process.env.SUPABASE_URL)
  for (const [key, value] of Object.entries(params || {})) link.searchParams.set(key, value)
  const key = process.env.SUPABASE_SECRET_KEY
  let response
  try {
    response = await fetch(link, {
      method, redirect: "error",
      headers: {
        apikey:key,
        ...(key.startsWith("sb_secret_") ? {} : {Authorization:"Bearer " + key}),
        ...(body === undefined ? {} : {"Content-Type":"application/json"}),
        ...(prefer ? {Prefer:prefer} : {})
      },
      body:body === undefined ? undefined : JSON.stringify(body), signal:AbortSignal.timeout(6000)
    })
  } catch {
    throw new Problem(503, "Shared storage could not be reached.")
  }
  if (response.status === 409) throw new Problem(409, "This scan already has a submitted flag.")
  if (!response.ok) throw new Problem(503, "Shared storage could not complete the operation. Check the database setup.")
  const payload = await response.text()
  return payload ? JSON.parse(payload) : null
}

export const recentScans = async owner => (await db("cs_scans", {params:{
  owner_id:"eq." + owner, select:"data", order:"created_at.desc", limit:"200"
}})).map(row => row.data)

export async function getScan(id, owner) {
  const rows = await db("cs_scans", {params:{id:"eq." + id, owner_id:"eq." + owner, select:"data", limit:"1"}})
  return rows[0]?.data || null
}

export async function putScan(scan, owner) {
  const row = {id:scan.id, owner_id:owner, data:scan}
  await db("cs_scans", {method:"POST", body:row, prefer:"resolution=ignore-duplicates,return=minimal"})
  const result = await getScan(scan.id, owner)
  if (!result) throw new Problem(404, "This report is unavailable to this session.")
  return result
}

export async function updateScan(scan, owner) {
  const result = await db("cs_scans", {method:"PATCH", params:{id:"eq." + scan.id,owner_id:"eq." + owner},
    body:{data:scan}, prefer:"return=representation"})
  if (!result.length) throw new Problem(404, "This report is unavailable to this session.")
  return result[0].data
}

export const getFlags = async owner => (await db("cs_flags", {params:{
  ...(owner ? {owner_id:"eq." + owner} : {}), select:"data", order:"created_at.desc", limit:"200"
}})).map(row => row.data)

export async function createFlag(flag, scan, owner) {
  await db("cs_flags", {method:"POST", prefer:"return=minimal", body:{
    id:flag.id, owner_id:owner, scan_id:scan.id, data:flag, snapshot:scan
  }})
  return flag
}

export async function reviewFlags() {
  const rows = await db("cs_flags", {params:{select:"data,snapshot",order:"created_at.desc",limit:"200"}})
  return {flags:rows.map(row => row.data), scans:rows.map(row => row.snapshot)}
}

export async function updateFlag(id, status, resolution) {
  const rows = await db("cs_flags", {params:{id:"eq." + id,select:"data",limit:"1"}})
  if (!rows.length) throw new Problem(404, "Review case not found.")
  const data = {...rows[0].data, status, resolution}
  await db("cs_flags", {method:"PATCH", params:{id:"eq." + id}, body:{data}, prefer:"return=minimal"})
  return data
}

export async function throttle(bucket, maximum, windowSeconds) {
  const allowed = await db("rpc/cs_allow_request", {method:"POST", body:{p_bucket:bucket,p_max:maximum,p_seconds:windowSeconds}})
  if (!allowed) throw new Problem(429, "Too many requests. Try again shortly.")
}
