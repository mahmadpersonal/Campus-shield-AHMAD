import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

const apiProxy = { target: "http://127.0.0.1:4301", changeOrigin: false, xfwd: true }

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy: { "/api": apiProxy } },
  preview: { proxy: { "/api": apiProxy } }
})
