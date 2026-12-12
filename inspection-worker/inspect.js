import { lookup } from "node:dns/promises"
import { request } from "node:https"
import { BlockList, isIP } from "node:net"

const blocked = new BlockList()
for (const [address, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4]
]) blocked.addSubnet(address, bits, "ipv4")
const redirects = new Set([301, 302, 303, 307, 308])
const maxHops = 5
const maxTime = 9000

function safeAddress(address) {
  return isIP(address) === 4 && !blocked.check(address, "ipv4")
}

function target(input) {
  const url = new URL(input)
  const host = url.hostname.toLowerCase().replace(/\.$/, "")
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*$/.test(host) ||
      /\.(?:localhost|local|internal|invalid|test|example|onion)$/.test(host) ||
      /\.(?:example\.com|example\.org|example\.net)$/.test(host)) {
    throw new Error("Inspection is limited to public HTTPS domains.")
  }
  url.hash = ""
  return url
}

function deadline(promise, ms) {
  let timer
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("The destination took too long to respond.")), Math.max(ms, 1)) })
  ]).finally(() => clearTimeout(timer))
}

async function resolvePublic(host, ms) {
  const addresses = await deadline(lookup(host, { family: 4, all: true }), ms)
  if (!addresses.length || addresses.some(({address}) => !safeAddress(address))) {
    throw new Error("The destination did not resolve to a permitted public network.")
  }
  return addresses[0].address
}

function fetchHeaders(url, address, ms) {
  return new Promise((resolve, reject) => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), Math.max(ms, 1))
    const req = request(url, {
      method: "HEAD", agent: false, autoSelectFamily: false, family: 4,
      maxHeaderSize: 8192, signal: controller.signal,
      lookup: (hostname, options, cb) => {
        if (hostname.toLowerCase() !== url.hostname.toLowerCase()) {
          cb(new Error("Unexpected connection destination"))
        } else if (options.all) {
          cb(null, [{address, family: 4}])
        } else {
          cb(null, address, 4)
        }
      },
      headers: {"User-Agent": "CampusShield-Link-Inspector/1.0", "Accept": "*/*"}
    }, res => {
      resolve({status: res.statusCode, location: res.headers.location})
      res.destroy()
    })
    req.once("error", reject)
    req.once("close", () => clearTimeout(timer))
    req.end()
  })
}

export async function inspect(input, {resolveHost = resolvePublic, readHeaders = fetchHeaders} = {}) {
  const stop = Date.now() + maxTime
  const observed = []
  const seen = new Set()
  let next = input
  try {
    for (let step = 0; step < maxHops; step++) {
      if (Date.now() >= stop) throw new Error("The destination took too long to respond.")
      const url = target(next)
      if (seen.has(url.href)) throw new Error("A redirect loop kept the final destination hidden.")
      seen.add(url.href)
      const address = await resolveHost(url.hostname, stop - Date.now())
      if (!safeAddress(address)) throw new Error("The destination did not resolve to a permitted public network.")
      if (Date.now() >= stop) throw new Error("The destination took too long to respond.")
      const {status, location} = await readHeaders(url, address, stop - Date.now())
      observed.push({url: url.origin, status})
      if (redirects.has(status)) {
        if (typeof location !== "string" || !location) throw new Error("A redirect response had no destination.")
        next = new URL(location, url).href
      } else if (status >= 200 && status < 300) {
        return {state:"completed", hops: observed, finalUrl: url.origin}
      } else {
        throw new Error("The destination did not return a successful HEAD response.")
      }
    }
    throw new Error("The redirect chain reached the inspection limit.")
  } catch (error) {
    const allowed = /^(?:Inspection is limited|The destination |A redirect |The redirect chain)/
    return {state:"inconclusive", hops:observed, message:allowed.test(error.message) ? error.message : "The destination could not be reached or verified."}
  }
}
