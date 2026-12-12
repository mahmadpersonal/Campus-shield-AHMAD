import { randomBytes, scryptSync } from "node:crypto"
import { readFileSync } from "node:fs"
const password = readFileSync(0, "utf8").replace(/\r?\n$/, "")
if (password.length < 16 || password.length > 200) {
  process.stderr.write("Use a generated reviewer password between 16 and 200 characters.\n")
  process.exitCode = 1
} else {
  const salt = randomBytes(16).toString("hex")
  console.log(salt + ":" + scryptSync(password, salt, 64).toString("hex"))
}
