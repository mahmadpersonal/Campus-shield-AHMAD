import { createServer } from "node:http"
import campus from "../api/campus.js"

const server = createServer((req,res) => {
  res.status = code => {res.statusCode = code; return res}
  res.json = data => {res.setHeader("Content-Type","application/json; charset=utf-8"); return res.end(JSON.stringify(data))}
  if (!req.url.startsWith("/api/campus")) return res.status(404).json({error:"Endpoint not found."})
  const host = req.headers["x-forwarded-host"]
  if (host) req.headers.host = host.split(",")[0].trim()
  void campus(req,res)
})
server.listen(4301,"127.0.0.1",() => console.log("CampusShield API listening on 4301"))
