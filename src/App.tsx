import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from "react"
import { config, createScan, initialFlags, scans as fixtureScans, sourceLabel, verdictLabel, type Flag, type Scan, type Source, type Verdict } from "./mockData"
import { api, dayAge, decodeQr, displayDate, save, stored, type DirectoryEntry, type Workspace } from "./client"

type Route = { page: string; id?: string }

function parseRoute(): Route {
  const path = window.location.pathname.replace(/\/$/, "") || "/"
  const match = path.match(/^\/scans\/([^/]+)$/)
  if (match) return { page: "report", id: match[1] }
  const map: Record<string, string> = {
    "/": "dashboard", "/scan": "scan", "/history": "history", "/reports": "reports",
    "/settings": "settings", "/portals": "portals", "/extension": "extension", "/help": "help", "/review": "review", "/review/sign-in": "review", "/review/flags": "review",
  }
  return { page: map[path] || "dashboard" }
}

const iconPaths: Record<string, ReactNode> = {
  overview: <><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></>,
  scan: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M11 8v6M8 11h6"/></>,
  history: <><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/></>,
  flag: <><path d="M5 21V4m0 1h11l-2 4 2 4H5"/></>,
  building: <><path d="M3 21h18M5 21V9l7-5 7 5v12M9 13h2m2 0h2m-6 4h2m2 0h2"/></>,
  puzzle: <><path d="M8 3h4a2 2 0 1 1 4 0h3v5a2 2 0 1 0 0 4v7h-7a2 2 0 1 1-4 0H3v-7a2 2 0 1 0 0-4V3h5Z"/></>,
  help: <><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.7 2.7 0 1 1 4.4 2.1c-1.2.8-1.9 1.2-1.9 2.9M12 18h.01"/></>,
  shield: <><path d="M12 3 20 6v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3Z"/><path d="m8.5 12 2.2 2.2L16 9"/></>,
  chevron: <path d="m9 18 6-6-6-6"/>,
  upload: <><path d="M12 16V4m0 0L7 9m5-5 5 5"/><path d="M5 14v6h14v-6"/></>,
  search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
  menu: <><path d="M4 7h16M4 12h16M4 17h16"/></>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  external: <><path d="M14 4h6v6M20 4l-9 9"/><path d="M18 13v6H5V6h6"/></>,
  lock: <><rect x="4" y="10" width="16" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>,
}

function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{iconPaths[name]}</svg>
}

function navigate(path: string) {
  window.history.pushState({}, "", path)
  window.dispatchEvent(new PopStateEvent("popstate"))
  window.scrollTo({ top: 0 })
}

const nav = [
  ["dashboard", "Overview", "overview", "/"],
  ["scan", "Scan Center", "scan", "/scan"],
  ["history", "Scan History", "history", "/history"],
  ["reports", "My reports", "flag", "/reports"],
  ["portals", "Official Portals", "building", "/portals"],
  ["extension", "Chrome extension", "puzzle", "/extension"],
  ["help", "Help & guidance", "help", "/help"],
  ["settings", "Settings", "lock", "/settings"],
]

function Button({ children, onClick, kind = "primary", type = "button", disabled = false }: { children: ReactNode; onClick?: () => void; kind?: "primary" | "secondary" | "ghost" | "danger"; type?: "button" | "submit"; disabled?: boolean }) {
  return <button type={type} disabled={disabled} onClick={onClick} className={`btn btn-${kind}`}>{children}</button>
}

function Badge({ verdict }: { verdict: Verdict }) {
  return <span className={`badge verdict-${verdict}`}><span className="status-dot"/>{verdictLabel[verdict]}</span>
}

function Shell({ route, children, demo, toggleDemo, flagCount }: { route: Route; children: ReactNode; demo: boolean; toggleDemo: () => void; flagCount: number }) {
  const [open, setOpen] = useState(false)
  return <div className="app-shell">
    <aside className={`sidebar ${open ? "open" : ""}`}>
      <div className="brand" onClick={() => navigate("/")} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") {e.preventDefault(); navigate("/")} }} role="button" tabIndex={0}>
        <span className="brand-mark"><Icon name="shield" size={21}/></span>
        <span>Campus<span>Shield</span></span>
      </div>
      <div className="workspace-pill"><span className="pulse"/>Student workspace <span>{demo ? "Demo" : "Live"}</span></div>
      <nav>
        <p>SECURITY</p>
        {nav.slice(0, 4).map(([key, label, icon, path]) => <button key={key} className={route.page === key ? "active" : ""} onClick={() => { navigate(path); setOpen(false) }}><Icon name={icon}/><span>{label}</span>{key === "reports" && flagCount > 0 && <i>{flagCount}</i>}</button>)}
        <p>RESOURCES</p>
        {nav.slice(4).map(([key, label, icon, path]) => <button key={key} className={route.page === key ? "active" : ""} onClick={() => { navigate(path); setOpen(false) }}><Icon name={icon}/><span>{label}</span></button>)}
      </nav>
      <div className="side-bottom">
        <button className={route.page === "review" ? "active" : ""} onClick={() => { navigate("/review"); setOpen(false) }}><Icon name="lock"/><span>Reviewer workspace</span></button>
        <div className="profile"><span>CS</span><div><strong>CampusShield</strong><small>{demo ? "Sample workspace" : "Guest workspace"}</small></div></div>
      </div>
    </aside>
    {open && <button className="scrim" aria-label="Close menu" onClick={() => setOpen(false)}/>}
    <div className="main-wrap">
      <header className="topbar">
        <button className="mobile-menu" onClick={() => setOpen(true)} aria-label="Open menu"><Icon name="menu"/></button>
        <button className="demo-chip workspace-toggle" type="button" onClick={toggleDemo}><span/> {demo ? "EXIT DEMO" : "EXPLORE DEMO"}</button>
        <div className="top-actions"><button className="icon-button" aria-label="Help" onClick={() => navigate("/help")}><Icon name="help"/></button><Button onClick={() => navigate("/scan")}>New scan <span>＋</span></Button></div>
      </header>
      <main>{children}</main>
    </div>
  </div>
}

function PageHead({ eyebrow, title, copy, actions }: { eyebrow?: string; title: string; copy: string; actions?: ReactNode }) {
  return <div className="page-head"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1><p>{copy}</p></div>{actions && <div className="head-actions">{actions}</div>}</div>
}

function Dashboard({ scans, flags, demo }: { scans: Scan[]; flags: Flag[]; demo: boolean }) {
  const [period, setPeriod] = useState(30)
  const filtered = scans.filter((s) => dayAge(s) < period)
  const counts = (v: Verdict) => filtered.filter((s) => s.verdict === v).length
  const sourceCounts = (Object.keys(sourceLabel) as Source[]).map((s) => ({ label: sourceLabel[s], value: filtered.filter((x) => x.source === s).length }))
  const groupCount = period === 7 ? 7 : 10
  const bars = Array.from({length: groupCount}, () => 0)
  for (const scan of filtered) bars[groupCount - 1 - Math.floor(dayAge(scan) * groupCount / period)]++
  const peak = Math.max(1, ...bars)
  const flagCount = flags.filter(flag => {
    const age = Math.floor((Date.now() - Date.parse(flag.submittedAt)) / 86400000)
    return Number.isNaN(age) ? period >= 7 : age < period
  }).length
  return <>
    <PageHead eyebrow="Student workspace" title="Security overview" copy="Here’s what CampusShield has checked for you." actions={<>{demo && <span className="sample-label">Sample activity · Demo data</span>}<select value={period} onChange={(e) => setPeriod(Number(e.target.value))}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select></>}/>
    <section className="scan-hero">
      <div className="scan-hero-copy"><div className="shield-orbit"><span><Icon name="shield" size={30}/></span></div><div><span className="eyebrow">QUICK CHECK</span><h2>Check before you click.</h2><p>Paste a link or upload a QR code. We’ll show where it leads and what to do next.</p></div></div>
      <Button onClick={() => navigate("/scan")}>Start a scan <Icon name="chevron" size={16}/></Button>
    </section>
    <section className="metric-grid">
      <Metric label="Total checks" value={filtered.length} icon="scan" note={`${period}-day activity`} />
      <Metric label="Higher risk results" value={counts("higher_risk")} tone="bad" icon="flag" note="Warning results" onClick={() => navigate("/history?risk=higher_risk")} />
      <Metric label="Needs review results" value={counts("needs_review")} tone="warn" icon="help" note="Worth a closer look" onClick={() => navigate("/history?risk=needs_review")} />
      <Metric label="Submitted flags" value={flagCount} tone="purple" icon="flag" note="Requests for review" onClick={() => navigate("/reports")} />
    </section>
    <section className="chart-grid">
      <article className="card trend-card"><CardTitle title="Checks over time" copy={`Your activity for the last ${period} days`} /><div className="bars">{bars.map((h, i) => <div key={i} className="bar-wrap"><div style={{ height: `${h ? 12 + (h / peak) * 85 : 0}%`, minHeight: h ? undefined : 0 }} title={h + " checks"} className={i === bars.length - 1 ? "bar hot" : "bar"}/></div>)}</div><div className="chart-axis"><span>{period + " days ago"}</span><span>Today</span></div></article>
      <article className="card risk-card"><CardTitle title="Results by risk" copy={`${filtered.length} checks`} /><div className="donut-wrap"><div className="donut" style={{ background: !filtered.length ? "var(--surface2)" : `conic-gradient(#e2536c 0 ${(counts("higher_risk")/Math.max(filtered.length,1))*100}%, #f0b661 0 ${((counts("higher_risk")+counts("needs_review"))/Math.max(filtered.length,1))*100}%, #68d6ad 0)` }}><div><strong>{filtered.length}</strong><span>checks</span></div></div><div className="legend">{(["lower_observed_risk","needs_review","higher_risk"] as Verdict[]).map(v => <div key={v}><span className={`legend-dot ${v}`}/><span>{verdictLabel[v]}</span><strong>{counts(v)}</strong></div>)}</div></div></article>
      <article className="card source-card"><CardTitle title="Where checks started" copy="Portal and Chrome sources" /><div className="source-list">{sourceCounts.map((s, i) => <div key={s.label}><span>{s.label}</span><strong>{s.value}</strong><div><i style={{ width: `${s.value / Math.max(filtered.length, 1) * 100}%` }} className={`source-${i}`}/></div></div>)}</div></article>
    </section>
    <section className="card recent-card"><div className="section-row"><CardTitle title="Recent scans" copy="Your latest checks across CampusShield" /><button className="link-button" onClick={() => navigate("/history")}>View all history <Icon name="chevron" size={15}/></button></div><ScanTable scans={filtered.slice(0, 5)}/></section>
  </>
}

function Metric({ label, value, note, icon, tone = "", onClick }: { label: string; value: number; note: string; icon: string; tone?: string; onClick?: () => void }) {
  return <button className={`metric card ${tone}`} onClick={onClick}><div className="metric-top"><span>{label}</span><i><Icon name={icon}/></i></div><strong>{value.toString().padStart(2, "0")}</strong><small>{note}</small></button>
}

function CardTitle({ title, copy }: { title: string; copy?: string }) {
  return <div className="card-title"><h3>{title}</h3>{copy && <p>{copy}</p>}</div>
}

function ScanTable({ scans }: { scans: Scan[] }) {
  if (!scans.length) return <Empty title="No matching scans" copy="Try resetting your filters or start a new check." action="Start a scan" onClick={() => navigate("/scan")}/>
  return <div className="table-scroll"><table><thead><tr><th>Source</th><th>Destination</th><th>Checked</th><th>Verdict</th><th/></tr></thead><tbody>{scans.map((s) => <tr key={s.id} onClick={() => navigate(s.reportUrl)}><td><span className="source-icon"><Icon name={s.source === "portal_qr" ? "scan" : s.source.includes("page") || s.source.includes("link") ? "puzzle" : "external"} size={15}/></span>{sourceLabel[s.source]}</td><td><strong>{s.destinationHost}</strong><small>{s.id}</small></td><td>{displayDate(s.checkedAt)}</td><td><Badge verdict={s.verdict}/></td><td><button aria-label={`Open ${s.id}`} onClick={e => {e.stopPropagation(); navigate(s.reportUrl)}}><Icon name="chevron" size={16}/></button></td></tr>)}</tbody></table></div>
}

type StartScan = (url: string, source: Source, sample: boolean) => Promise<Scan>

function ScanCenter({ onScan }: { onScan: StartScan }) {
  const [tab, setTab] = useState<"url" | "qr">("url")
  const [url, setUrl] = useState("")
  const [sample, setSample] = useState(false)
  const [error, setError] = useState("")
  const [checking, setChecking] = useState(false)
  const [file, setFile] = useState<{ name: string; url: string; data?: File } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => () => { if (file?.data) URL.revokeObjectURL(file.url) }, [file])
  async function run(source: Source) {
    if (checking) return
    setError("")
    setChecking(true)
    try {
      const input = source === "portal_qr"
        ? await decodeQr(file?.data || await fetch("/demo-qr.png").then(r => r.blob()))
        : url.trim()
      const check = new URL(input)
      if (!["http:", "https:"].includes(check.protocol) || check.username || check.password) throw new Error("Enter a valid HTTP or HTTPS link without credentials.")
      const scan = await onScan(input, source, source === "portal_qr" ? !file?.data : sample)
      navigate(scan.reportUrl)
    } catch (error) {
      setError(error instanceof TypeError && source === "portal_url" ? "Enter a complete web address beginning with https:// or http://." : error instanceof Error ? error.message : "The check could not finish.")
    } finally { setChecking(false) }
  }
  function pick(files: FileList | null) {
    const chosen = files?.[0]
    if (!chosen || checking) return
    if (!["image/png","image/jpeg","image/webp"].includes(chosen.type)) { setError("Choose a PNG, JPG, or WEBP image containing a QR code."); return }
    if (chosen.size > 8_000_000) { setError("That image is larger than 8 MB. Choose a smaller file."); return }
    setError("")
    setFile({name:chosen.name, url:URL.createObjectURL(chosen), data:chosen})
  }
  function fill(value: string) { setUrl(value); setSample(true); setError("") }
  return <>
    <PageHead eyebrow="Scan center" title="Check a destination" copy="Check a URL or decode a QR code before opening it." actions={<span className="privacy-note"><Icon name="shield" size={16}/> QR images stay in your browser</span>}/>
    <div className="scan-layout">
      <section className="card scan-panel">
        <div className="tab-switch"><button disabled={checking} aria-pressed={tab === "url"} className={tab === "url" ? "active" : ""} onClick={() => { setTab("url"); setError("") }}><Icon name="external"/> Paste a link</button><button disabled={checking} aria-pressed={tab === "qr"} className={tab === "qr" ? "active" : ""} onClick={() => { setTab("qr"); setError("") }}><Icon name="scan"/> Upload QR image</button></div>
        {tab === "url" ? <form className="scan-form" onSubmit={e => {e.preventDefault(); void run("portal_url")}}>
          <label htmlFor="scan-url">Web address</label><div className={`url-field ${error ? "error" : ""}`}><Icon name="external"/><input id="scan-url" required value={url} onChange={e => {setUrl(e.target.value);setSample(false)}} placeholder="https://example.edu/page"/><Button type="submit" disabled={checking}>{checking ? "Checking…" : "Quick check"}</Button></div>
          <div className="samples"><span>Try a demo</span><button type="button" disabled={checking} onClick={() => fill("https://student.northbridge.example/login")}>Student login</button><button type="button" disabled={checking} onClick={() => fill("https://campus-short.example/fees")}>Short fee link</button></div>
        </form> : <div className="scan-form">
          <label htmlFor="qr-file">QR-code image</label>
          <input ref={inputRef} id="qr-file" type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e => {pick(e.target.files);e.target.value = ""}}/>
          {file ? <div className="file-preview"><img src={file.url} alt="Selected QR image"/><div><strong>{file.name}</strong><span>{file.data ? "Ready to decode" : "Demo image"}</span></div><button disabled={checking} onClick={() => setFile(null)}>Remove</button><Button disabled={checking} onClick={() => void run("portal_qr")}>{checking ? "Decoding…" : "Decode & check"}</Button></div>
          : <div className="drop-zone" onDragOver={e => e.preventDefault()} onDrop={(e: DragEvent) => {e.preventDefault();pick(e.dataTransfer.files)}}><span><Icon name="upload" size={26}/></span><strong>Drop a QR image here</strong><p>PNG, JPG or WEBP up to 8 MB</p><Button kind="secondary" onClick={() => inputRef.current?.click()}>Choose image</Button></div>}
          <button className="demo-qr" disabled={checking} onClick={() => {setError("");setFile({name:"demo-fee-qr.png",url:"/demo-qr.png"})}}>Use demo QR image</button>
        </div>}
        {error && <p className="field-error" role="alert">{error}</p>}
        <div className="isolation-note"><Icon name="lock"/><div><strong>Destination inspection</strong><p>Quick checks analyze the URL. When you request live destination inspection, the separate worker contacts the destination without opening it in your browser.</p></div></div>
      </section>
      <aside className="card safety-aside"><span className="eyebrow">WHAT YOU’LL SEE</span><h3>Understand the result</h3>{[["01","Destination","The visible hostname or the final hostname after inspection."],["02","Risk label","Lower observed risk, Needs review, or Higher risk."],["03","Next action","Practical guidance based on the observed evidence."]].map(([n,t,c]) => <div className="feature-step" key={n}><span>{n}</span><div><strong>{t}</strong><p>{c}</p></div></div>)}</aside>
    </div>
  </>
}

function History({ scans }: { scans: Scan[] }) {
  const params = new URLSearchParams(window.location.search)
  const [query, setQuery] = useState("")
  const [risk, setRisk] = useState(params.get("risk") || "all")
  const [source, setSource] = useState("all")
  const [period, setPeriod] = useState("90")
  const filtered = scans.filter(s => dayAge(s) < Number(period) && (risk === "all" || s.verdict === risk) && (source === "all" || s.source === source) && (!query || `${s.destinationHost} ${s.id}`.toLowerCase().includes(query.toLowerCase())))
  const active = [risk !== "all" && verdictLabel[risk as Verdict], source !== "all" && sourceLabel[source as Source], period !== "90" && `Last ${period} days`].filter(Boolean)
  return <>
    <PageHead eyebrow="Activity" title="Scan history" copy="Search and review every destination checked from the portal or Chrome." actions={<Button onClick={() => navigate("/scan")}>New scan</Button>}/>
    <section className="card filter-card"><div className="search-field"><Icon name="search"/><input placeholder="Search hostname or report ID" value={query} onChange={e => setQuery(e.target.value)}/></div><select value={period} onChange={e => setPeriod(e.target.value)}><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select><select value={risk} onChange={e => setRisk(e.target.value)}><option value="all">All risk labels</option><option value="lower_observed_risk">Lower observed risk</option><option value="needs_review">Needs review</option><option value="higher_risk">Higher risk</option></select><select value={source} onChange={e => setSource(e.target.value)}><option value="all">All sources</option>{(Object.keys(sourceLabel) as Source[]).map(s => <option value={s} key={s}>{sourceLabel[s]}</option>)}</select></section>
    {active.length > 0 && <div className="active-filters"><span>Current filters</span>{active.map(String).map(x => <i key={x}>{x}</i>)}<button onClick={() => { setRisk("all"); setSource("all"); setPeriod("90"); setQuery("") }}>Reset all</button></div>}
    <section className="card history-card"><div className="section-row"><CardTitle title="Your checks" copy={`${filtered.length} of ${scans.length} records`} /><span className="sample-label">Authorized student records only</span></div><ScanTable scans={filtered}/></section>
  </>
}

function Report({ scan, onFlag, onInspect, ready, needsInput, loading, issue }: { scan?: Scan; onFlag: (scan: Scan) => void; onInspect: (scan: Scan, original?: string) => Promise<void>; ready: boolean; needsInput: boolean; loading: boolean; issue: string }) {
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [original, setOriginal] = useState("")
  const [error, setError] = useState("")
  if (!scan) return <StatePage icon="search" title={loading ? "Loading report…" : "Report unavailable"} copy={loading ? "CampusShield is retrieving the scan." : issue || "This report may be missing, expired, or unavailable to this session."} action="Back to history" onClick={() => navigate("/history")}/>
  const inspect = async (target: Scan) => {
    setBusy(true)
    setError("")
    setConfirming(false)
    try { await onInspect(target,original) } catch (error) { setError(error instanceof Error ? error.message : "Inspection could not complete.") } finally { setBusy(false) }
  }
  return <>
    <div className="report-top"><button className="back-link" onClick={() => navigate("/history")}>← Scan history</button><span>{scan.demo ? "Demo report" : "Report"} · {scan.id}</span></div>
    <section className={`report-hero report-${scan.verdict}`}>
      <div><span className="eyebrow">{scan.scanMode.toUpperCase()}</span><Badge verdict={scan.verdict}/><h1>{scan.verdict === "higher_risk" ? "This destination shows warning signs." : scan.verdict === "needs_review" ? "Take a closer look before continuing." : "No significant warning signs observed."}</h1><p>{scan.recommendedAction}</p><div className="report-actions">{(scan.destinationHidden || scan.inspectionMessage) && <Button disabled={busy || (!scan.demo && !ready)} onClick={() => scan.demo ? void inspect(scan) : setConfirming(true)}>{busy ? "Inspecting destination…" : "Inspect destination"}</Button>}<Button kind={scan.verdict === "higher_risk" ? "primary" : "secondary"} onClick={() => navigate("/portals")}>Find official portal</Button><Button kind="ghost" onClick={() => onFlag(scan)}>Flag this link</Button></div></div>
      <div className="risk-visual"><div><Icon name="shield" size={40}/></div><span>{scan.destinationHost}</span></div>
    </section>
    {confirming && <div className="alert-banner"><strong>Inspect the destination?</strong><span>The isolated worker will send HTTPS requests to follow the link. Use Quick check for private or one-time links.</span>{needsInput && <input type="url" aria-label="Original URL" placeholder="Enter the original URL again" value={original} onChange={e => setOriginal(e.target.value)}/>}<Button disabled={needsInput && !original.trim()} onClick={() => void inspect(scan)}>Inspect now</Button><Button kind="secondary" onClick={() => setConfirming(false)}>Cancel</Button></div>}
    {error && <p className="field-error" role="alert">{error}</p>}
    {scan.inspectionMessage && <div className="alert-banner"><strong>Inspection inconclusive</strong><span>{scan.inspectionMessage}</span></div>}
    {scan.destinationHidden && !scan.demo && !ready && <div className="alert-banner"><strong>Live inspection unavailable</strong><span>This deployment needs shared storage and the inspection worker to follow redirects.</span></div>}
    <div className="report-layout">
      <div>
        <section className="card details-card"><CardTitle title="Destination details"/><dl><div><dt>Submitted address</dt><dd>{scan.inputUrl}</dd></div><div><dt>Observed destination</dt><dd>{scan.destinationHost}</dd></div><div><dt>Source</dt><dd>{sourceLabel[scan.source]}</dd></div><div><dt>Checked</dt><dd>{displayDate(scan.checkedAt)}</dd></div><div><dt>Check location</dt><dd>{scan.checkLocation}</dd></div><div><dt>Scan mode</dt><dd>{scan.scanMode}</dd></div></dl></section>
        {Boolean(scan.redirectChain?.length) && <section className="card redirect-card"><CardTitle title="Redirect chain" copy="Observed during isolated destination inspection"/><div className="redirect-chain">{scan.redirectChain?.map((hop, i) => <div key={hop.url + i}><span>{i + 1}</span><div><small>{i === 0 ? "Submitted link" : i === scan.redirectChain!.length - 1 && !scan.inspectionMessage ? "Final destination" : "Observed hop"}</small><strong>{hop.url}</strong></div>{hop.status && <i>HTTP {hop.status}</i>}{i < scan.redirectChain!.length - 1 && <b>↓</b>}</div>)}</div></section>}
      </div>
      <aside>
        <section className="card evidence-card"><CardTitle title="What we found" copy={`${scan.evidence.length} observations`}/>{scan.evidence.map(e => <div className={`evidence ${e.tone}`} key={e.title}><span>{e.tone === "good" ? "✓" : e.tone === "bad" ? "!" : "i"}</span><div><strong>{e.title}</strong><p>{e.detail}</p></div></div>)}{scan.officialMatch && <div className="official-match"><Icon name="shield"/><div><small>OFFICIAL DIRECTORY MATCH</small><strong>{scan.officialMatch}</strong></div></div>}</section>
        <section className="card next-card"><span className="eyebrow">RECOMMENDED NEXT STEP</span><p>{scan.recommendedAction}</p><Button onClick={() => navigate("/scan")}>New scan</Button></section>
      </aside>
    </div>
  </>
}

function FlagModal({ scan, onClose, onSubmit }: { scan: Scan; onClose: () => void; onSubmit: (scan: Scan, reason: string, note: string) => Promise<void> }) {
  const [reason, setReason] = useState("")
  const [note, setNote] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!reason) { setError("Choose a reason for the review request."); return }
    setBusy(true); setError("")
    try { await onSubmit(scan,reason,note) } catch (error) {setError(error instanceof Error ? error.message : "The flag could not be submitted.")} finally {setBusy(false)}
  }
  return <div className="modal-backdrop" onMouseDown={onClose}><form className="modal" role="dialog" aria-modal="true" aria-label="Flag this link for review" onSubmit={submit} onMouseDown={e => e.stopPropagation()}><button className="modal-close" aria-label="Close flag form" onClick={onClose} type="button"><Icon name="close"/></button><span className="modal-icon"><Icon name="flag"/></span><h2>Flag this link for review</h2><p>Send the CampusShield team context about why this result looks suspicious.</p><label>Checked domain</label><input value={scan.destinationHost} disabled/><label>Reason</label><select value={reason} onChange={e => setReason(e.target.value)} className={error ? "input-error" : ""}><option value="">Select a reason</option><option>Suspected university impersonation</option><option>Unexpected destination</option><option>Incorrect verdict</option><option>Other</option></select>{error && <span className="field-error">{error}</span>}<label>Note <small>Optional</small></label><textarea maxLength={500} value={note} onChange={e => setNote(e.target.value)} placeholder="What did you notice? Do not include passwords or private information." rows={4}/><div className="modal-actions"><Button kind="secondary" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? "Submitting…" : "Submit flag"}</Button></div></form></div>
}

function Reports({ flags }: { flags: Flag[] }) {
  return <><PageHead eyebrow="Requests for review" title="My reports" copy="Track suspicious links you’ve submitted to the CampusShield review team."/><div className="receipt-banner"><Icon name="shield"/><div><strong>Your reports are separate from scan verdicts</strong><p>A review status can change as the team investigates. The original scan verdict always stays with the report.</p></div></div>{!flags.length && <Empty title="No flags submitted" copy="You can flag a link from its scan report." action="Start a scan" onClick={() => navigate("/scan")}/>}<section className="reports-grid">{flags.map(f => { return <article className="card report-card" key={f.id}><div className="report-card-top"><span className={`review-status ${f.status.toLowerCase().replace(" ","-")}`}>{f.status}</span><small>{f.id}</small></div><h3>{f.domain}</h3><p>{f.reason}</p><div className="report-meta"><span>Original verdict</span><Badge verdict={f.originalVerdict}/></div><div className="report-meta"><span>Submitted</span><strong>{displayDate(f.submittedAt)}</strong></div>{f.resolution && <div className="resolution"><strong>Resolution note</strong><p>{f.resolution}</p></div>}<Button kind="secondary" onClick={() => navigate(`/scans/${f.scanId}`)}>Open original scan</Button></article> })}</section></>
}

function ReviewWorkspace({ demo, demoFlags, demoScans, onDemoChange }: {
  demo: boolean; demoFlags: Flag[]; demoScans: Scan[]; onDemoChange: (flag: Flag) => void
}) {
  const [session, setSession] = useState(false)
  const [demoAccess, setDemoAccess] = useState(false)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [password, setPassword] = useState("")
  const [cases, setCases] = useState<{flags: Flag[]; scans: Scan[]}>({flags:[],scans:[]})
  const [selected, setSelected] = useState("")
  const [query, setQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState("All statuses")
  const [resolution, setResolution] = useState("")
  const [nextStatus, setNextStatus] = useState<Flag["status"]>("Submitted")
  const flags = demo ? demoFlags : cases.flags
  const scans = demo ? demoScans : cases.scans
  const flag = flags.find(f => f.id === selected)
  const entered = demo ? demoAccess : session
  useEffect(() => {
    if (demo) return
    let alive = true
    api<typeof cases>("review-cases").then(data => {
      if (!alive) return
      setCases(data); setSession(true)
    }).catch(() => {})
    return () => {alive = false}
  }, [demo])
  useEffect(() => {
    if (entered && !selected && flags[0]) setSelected(flags[0].id)
  }, [entered, selected, flags])
  useEffect(() => {setNextStatus(flag?.status || "Submitted");setResolution(flag?.resolution || "")}, [flag])
  async function signIn(event: FormEvent) {
    event.preventDefault()
    setBusy(true);setError("")
    try {
      await api("review-login",{password})
      setCases(await api<typeof cases>("review-cases"))
      setPassword("");setSession(true)
    } catch (error) {setError(error instanceof Error ? error.message : "Sign-in failed.")} finally {setBusy(false)}
  }
  async function signOut() {
    setError("")
    try {
      if (demo) setDemoAccess(false)
      else {await api("review-logout",{});setSession(false);setCases({flags:[],scans:[]})}
      setSelected("")
    } catch (error) {setError(error instanceof Error ? error.message : "Sign-out failed.")}
  }
  async function update(current: Flag) {
    if (nextStatus === "Resolved" && !resolution.trim()) {setError("Add a resolution note.");return}
    setBusy(true);setError("")
    try {
      if (demo) onDemoChange({...current,status:nextStatus,resolution:resolution.trim()})
      else {
        const {flag:updated} = await api<{flag:Flag}>("review-update",{id:current.id,status:nextStatus,resolution})
        setCases(data => ({...data,flags:data.flags.map(f => f.id === updated.id ? updated : f)}))
      }
    } catch (error) {setError(error instanceof Error ? error.message : "The case could not be saved.")} finally {setBusy(false)}
  }
  if (!entered) return <div className="sign-in-wrap"><form className="card sign-in" onSubmit={signIn}><span className="brand-mark"><Icon name="shield" size={26}/></span><span className="eyebrow">RESTRICTED WORKSPACE</span><h1>Reviewer sign in</h1><p>Review student-submitted links and document resolutions.</p>{demo ? <Button onClick={() => setDemoAccess(true)}>Continue with demo access</Button> : <><label htmlFor="review-password">Reviewer password</label><input id="review-password" type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)}/><Button type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button></>}{error && <p className="field-error" role="alert">{error}</p>}</form></div>
  const filtered = flags.filter(f => (statusFilter === "All statuses" || f.status === statusFilter) && (f.id + " " + f.domain).toLowerCase().includes(query.trim().toLowerCase()))
  return <>
    <PageHead eyebrow="Reviewer workspace" title="Review inbox" copy={demo ? "Sample cases for a walkthrough." : "Triage student-submitted flags."} actions={<Button kind="secondary" onClick={() => void signOut()}>Sign out</Button>}/>
    {error && <p className="field-error" role="alert">{error}</p>}
    <div className="review-layout">
      <section className="card inbox"><div className="search-field"><Icon name="search"/><input aria-label="Search case or domain" placeholder="Search case or domain" value={query} onChange={e => setQuery(e.target.value)}/></div><select aria-label="Filter flags by status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>{["All statuses","Submitted","In review","Resolved"].map(x => <option key={x}>{x}</option>)}</select>{!filtered.length && <p className="inbox-empty">No matching cases.</p>}{filtered.map(f => <button key={f.id} className={selected === f.id ? "active" : ""} onClick={() => setSelected(f.id)}><div><strong>{f.domain}</strong><span>{f.id} · {f.reason}</span></div><span className="review-status">{f.status}</span></button>)}</section>
      {flag && <section className="card case-detail"><div className="case-heading"><div><span className="eyebrow">{flag.id}</span><h2>{flag.domain}</h2><p>{flag.reason}</p></div><Badge verdict={flag.originalVerdict}/></div><div className="submitter-note"><small>STUDENT NOTE</small><p>{flag.note || "No additional note."}</p></div><CardTitle title="Scan evidence"/>{scans.find(s => s.id === flag.scanId)?.evidence.map(e => <div className={"evidence "+e.tone} key={e.title}><span>i</span><div><strong>{e.title}</strong><p>{e.detail}</p></div></div>)}<label htmlFor="review-status">Review status</label><select id="review-status" value={nextStatus} onChange={e => setNextStatus(e.target.value as Flag["status"])}><option>Submitted</option><option>In review</option><option>Resolved</option></select><label htmlFor="resolution">Resolution note</label><textarea id="resolution" rows={4} maxLength={1500} value={resolution} onChange={e => setResolution(e.target.value)}/><div className="case-actions">{demo && <Button kind="secondary" onClick={() => navigate("/scans/"+flag.scanId)}>Open sample scan</Button>}<Button disabled={busy} onClick={() => void update(flag)}>{busy ? "Saving…" : "Save review"}</Button></div></section>}
    </div>
  </>
}

function Portals({ directory }: { directory: DirectoryEntry[] }) {
  const [query, setQuery] = useState("")
  const filtered = directory.filter(p => (p.university + " " + p.location + " " + p.domains.join(" ")).toLowerCase().includes(query.trim().toLowerCase()))
  return <><PageHead eyebrow="Verified directory" title="Official Portals" copy="Find university websites and admissions pages."/><section className="directory-hero"><div><Icon name="building" size={30}/><h2>Find your university</h2><p>Use an official address before signing in or making a payment.</p></div><div className="search-field"><Icon name="search"/><input aria-label="Search university or city" placeholder="Search university or city" value={query} onChange={e => setQuery(e.target.value)}/></div></section><section className="portal-grid">{filtered.map(p => <article className="card portal-card" key={p.university}><div className="uni-mark">{p.university.split(" ").map(x => x[0]).slice(0,2).join("")}</div><div><h3>{p.university}</h3><p>{p.location}</p></div><div className="domain-row"><Icon name="shield" size={16}/><strong>{p.domains[0]}</strong><span>Directory match</span></div><div className="portal-links">{p.links.map(link => <a key={link.url} href={link.url} target="_blank" rel="noreferrer">{link.label}<Icon name="external" size={14}/></a>)}</div></article>)}</section>{!filtered.length && <Empty title="No matching directory records" copy="Search by name, city or domain." action="Clear search" onClick={() => setQuery("")}/>}</>
}

function ExtensionPage() {
  return <><PageHead eyebrow="Browser protection" title="CampusShield for Chrome" copy="Check the page you’re viewing or a link before you open it." actions={<a className="btn btn-primary" href={config.extensionInstallUrl} download>Download Chrome extension</a>}/><section className="extension-hero"><div><span className="eyebrow">CHECK WITHOUT LEAVING THE PAGE</span><h2>A second look, right when you need it.</h2><p>The extension uses the same CampusShield service and opens full reports here in the portal.</p>{[["01","Extract the ZIP and open chrome://extensions"],["02","Turn on Developer mode and select Load unpacked"],["03","Choose the CampusShield folder and save this portal address in Settings"]].map(([n,t]) => <div className="install-step" key={n}><span>{n}</span><strong>{t}</strong></div>)}</div><div className="browser-mock"><div className="browser-bar"><i/><i/><i/><div>student.northbridge.example</div><span className="brand-mark"><Icon name="shield" size={15}/></span></div><div className="extension-pop"><div className="mini-brand"><span className="brand-mark"><Icon name="shield" size={14}/></span> CampusShield</div><small>CURRENT PAGE</small><strong>student.northbridge.example</strong><Badge verdict="lower_observed_risk"/><p>Official university-domain match confirmed.</p><button onClick={() => navigate("/scans/demo-short-fee-01")}>View sample report</button></div></div></section><section className="three-features">{[["current_page","Current-page tag","Open CampusShield to check the page in the active tab."],["selected_link","Right-click link check","Check a selected link before your browser visits it."],["report","Full portal report","Open the exact authorized report without starting another scan."]].map(([i,t,c]) => <article className="card" key={i}><Icon name={i === "report" ? "external" : "puzzle"}/><h3>{t}</h3><p>{c}</p></article>)}</section></>
}

function HelpPage() {
  const faqs = [["What do the risk labels mean?","Lower observed risk means no significant warnings were observed. Needs review means more context or destination inspection is needed. Higher risk means CampusShield observed warning signs."],["Can CampusShield scan QR codes?","Yes. Upload a clear image and your browser decodes the destination, then check it using the same report format as a pasted link."],["What happens when a link is shortened?","Quick check marks a known shortener as Needs review. When live inspection is configured, you can ask the isolated service to inspect the redirect chain."],["What should I do with a suspicious link?","Do not sign in or pay. Find the official portal, flag the link for review, and tell your university security team if you shared information."]]
  return <><PageHead eyebrow="Support" title="Help & guidance" copy="Practical answers for checking links and responding to suspicious destinations."/><section className="help-layout"><div className="card help-list">{faqs.map(([q,a],i) => <details key={q} open={i === 0}><summary>{q}<span>＋</span></summary><p>{a}</p></details>)}</div><aside className="card help-aside"><span className="brand-mark"><Icon name="shield"/></span><h3>Not sure about a link?</h3><p>Run a check first. CampusShield won’t open the destination in your browser.</p><Button onClick={() => navigate("/scan")}>Start a scan</Button><Button kind="secondary" onClick={() => navigate("/portals")}>Find official portal</Button></aside></section></>
}

function Empty({ title, copy, action, onClick }: { title: string; copy: string; action: string; onClick: () => void }) {
  return <div className="empty"><span><Icon name="search"/></span><h3>{title}</h3><p>{copy}</p><Button kind="secondary" onClick={onClick}>{action}</Button></div>
}

function StatePage({ icon, title, copy, action, onClick }: { icon: string; title: string; copy: string; action: string; onClick: () => void }) {
  return <div className="state-page"><span><Icon name={icon} size={30}/></span><h1>{title}</h1><p>{copy}</p><Button onClick={onClick}>{action}</Button></div>
}

function SettingsPage() {
  const [key, setKey] = useState("")
  const [configured, setConfigured] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState("")
  useEffect(() => {
    api<{configured:boolean;available:boolean}>("openai-status").then(result => {
      setConfigured(result.configured)
      if (!result.available) setNotice("Set CAMPUSSHIELD_SECRET in Vercel before adding a key.")
    }).catch(error => setNotice(error.message))
  }, [])
  async function update(clear = false) {
    setBusy(true);setNotice("")
    try {
      const result = await api<{configured:boolean}>("openai-key",clear ? {clear:true} : {key})
      setConfigured(result.configured);setKey("")
      setNotice(clear ? "OpenAI key removed." : "Key saved. New scans can use OpenAI.")
    } catch (error) {setNotice(error instanceof Error ? error.message : "Could not update the key.")}
    finally {setBusy(false)}
  }
  return <><PageHead eyebrow="Workspace" title="Settings" copy="Manage AI-assisted link checks."/>
    <form className="card scan-panel ai-settings" onSubmit={event => {event.preventDefault();void update()}}>
      <CardTitle title="OpenAI API key" copy={configured ? "A key is configured for this browser." : "Add your own key to enable AI-assisted URL analysis."}/>
      <p>CampusShield sends the hostname and URL warning signals to OpenAI. Private paths, queries, and QR images stay out of the model request.</p>
      <label htmlFor="openai-key">API key</label>
      <input id="openai-key" type="password" autoComplete="off" value={key} onChange={event => setKey(event.target.value)} placeholder="sk-…" maxLength={233}/>
      <div className="report-actions"><Button type="submit" disabled={busy || !key.trim()}>{busy ? "Working…" : "Save OpenAI key"}</Button>{configured && <Button kind="secondary" disabled={busy} onClick={() => void update(true)}>Remove key</Button>}</div>
      {notice && <p className="field-error" role="status">{notice}</p>}
    </form></>
}

const cacheKey = "campusshield-live-scans-v1"
const demoScanKey = "campusshield-demo-scans-v1"
const demoFlagKey = "campusshield-demo-flags-v1"
const demoRecords = fixtureScans.map(scan => ({...scan,demo:true,
  destinationHidden:scan.id === "scan-3A2J6" || scan.inputUrl.includes("campus-short.example") && scan.scanMode === "Quick check"
}))
const sharedDemo = demoRecords.find(scan => scan.id === "demo-short-fee-01")!

function put<T extends {id:string}>(items: T[], value: T) {
  return [value,...items.filter(item => item.id !== value.id)]
}

export default function App() {
  const [route, setRoute] = useState(parseRoute)
  const [demo, setDemo] = useState(() => stored("campusshield-demo-mode",false))
  const [scans, setScans] = useState<Scan[]>(() => stored(cacheKey,[]))
  const [flags, setFlags] = useState<Flag[]>([])
  const [demoScans, setDemoScans] = useState<Scan[]>(() => stored(demoScanKey,demoRecords))
  const [demoFlags, setDemoFlags] = useState<Flag[]>(() => stored(demoFlagKey,initialFlags))
  const [workspace, setWorkspace] = useState<Workspace | null>(null)
  const [syncIssue, setSyncIssue] = useState("")
  const [reportIssue, setReportIssue] = useState("")
  const [reportLoading, setReportLoading] = useState(false)
  const [flagging, setFlagging] = useState<Scan | null>(null)
  const [toast, setToast] = useState("")
  const originals = useRef(new Map<string,string>())
  const handoff = useRef(new Map<string,Promise<{scan:Scan}>>())
  const bootstrap = useRef<Promise<Workspace> | null>(null)

  useEffect(() => {
    const handler = () => setRoute(parseRoute())
    window.addEventListener("popstate", handler)
    return () => window.removeEventListener("popstate", handler)
  }, [])
  useEffect(() => {
    let active = true
    bootstrap.current ||= api<Workspace>("bootstrap")
    bootstrap.current.then(data => {
      if (!active) return
      setWorkspace(data)
      if (data.persistent) {
        setScans(data.scans)
        save(cacheKey,[])
      }
      setFlags(data.flags)
    }).catch(error => {if (active) setSyncIssue(error.message)})
    return () => {active = false}
  }, [])
  useEffect(() => {if (workspace && !workspace.persistent) save(cacheKey,scans.slice(0,200))}, [workspace,scans])
  useEffect(() => {save(demoScanKey,demoScans);save(demoFlagKey,demoFlags);save("campusshield-demo-mode",demo)}, [demoScans,demoFlags,demo])
  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(""), 4500)
    return () => window.clearTimeout(timeout)
  }, [toast])

  const current = useMemo(() => scans.find(s => s.id === route.id) || demoScans.find(s => s.id === route.id), [scans,demoScans,route.id])
  useEffect(() => {
    setReportIssue("")
    setReportLoading(false)
    setFlagging(null)
    if (route.page === "reports" && !demo) {
      void api<Workspace>("bootstrap").then(data => setFlags(data.flags)).catch(() => {})
    }
    if (route.page !== "report" || !route.id) return
    const id = route.id
    const token = new URLSearchParams(window.location.hash.slice(1)).get("report")
    const requestFlag = new URLSearchParams(window.location.search).get("flag") === "1"
    if (!token && current) {
      if (requestFlag) {
        window.history.replaceState({}, "", window.location.pathname)
        setFlagging(current)
      }
      return
    }
    let active = true
    setReportLoading(true)
    let pending
    if (token) {
      pending = handoff.current.get(token) || (bootstrap.current ?? Promise.resolve()).then(() => api<{scan:Scan}>("claim",{id,token}))
      handoff.current.set(token,pending)
    } else pending = api<{scan:Scan}>("report",undefined,id)
    pending.then(({scan}) => {
      if (!active) return
      if (token || requestFlag) window.history.replaceState({}, "", window.location.pathname)
      if (token) setDemo(false)
      setScans(current => put(current,scan))
      if (requestFlag) setFlagging(scan)
    }).catch(error => {
      if (active) {
        if (token) window.history.replaceState({}, "", window.location.pathname)
        setReportIssue(error.message)
      }
    }).finally(() => {if (active) setReportLoading(false)})
    return () => {active = false}
  // Route changes own requests, while the scan returned from a request updates its view without restarting it.
  // The current result on route entry is sufficient here.
  }, [route])

  const start: StartScan = async (url,source,sample) => {
    if (sample) {
      const scan = createScan(url,source)
      if (scan.destinationHidden) {
        scan.destinationHost = "Destination unknown"
        scan.recommendedAction = "Run the demo inspection to see the simulated redirect chain."
      }
      setDemo(true)
      setDemoScans(prev => put(prev,scan))
      return scan
    }
    await bootstrap.current?.catch(() => null)
    const {scan} = await api<{scan:Scan}>("scan",{url,source})
    originals.current.set(scan.id,url)
    if (originals.current.size > 24) {
      const first = originals.current.keys().next()
      if (!first.done) originals.current.delete(first.value)
    }
    setDemo(false)
    setScans(prev => put(prev,scan))
    return scan
  }

  async function inspect(scan: Scan, original?: string) {
    if (scan.demo) {
      setDemoScans(items => put(items,{...sharedDemo,id:scan.id,source:scan.source,
        inputUrl:scan.inputUrl,reportUrl:scan.reportUrl, checkedAt:new Date().toISOString(), destinationHidden:false}))
      return
    }
    const url = original?.trim() || originals.current.get(scan.id)
    if (!url) throw new Error("Enter the URL originally used for this check.")
    const data = await api<{scan:Scan}>("inspect",{id:scan.id,url})
    setScans(previous => put(previous,data.scan))
  }

  async function submitFlag(scan: Scan, reason: string, note: string) {
    let flag: Flag
    if (scan.demo) {
      if (demoFlags.some(item => item.scanId === scan.id)) throw new Error("You already flagged this demo scan.")
      flag = {id:"demo-" + crypto.randomUUID().slice(0,8),scanId:scan.id,domain:scan.destinationHost,
        reason,note,status:"Submitted",submittedAt:new Date().toISOString(),originalVerdict:scan.verdict}
      setDemoFlags(previous => put(previous,flag))
      setDemo(true)
    } else {
      const result = await api<{flag:Flag}>("flag",{scanId:scan.id,reason,note})
      flag = result.flag
      setFlags(previous => put(previous,flag))
    }
    setFlagging(null)
    setToast("Flag submitted · Receipt " + flag.id)
  }

  const visibleScans = demo ? demoScans : scans
  const visibleFlags = demo ? demoFlags : flags
  let content: ReactNode
  switch (route.page) {
    case "scan": content = <ScanCenter onScan={start}/>; break
    case "history": content = <History key={window.location.search} scans={visibleScans}/>; break
    case "report": content = <Report key={route.id} scan={current} onFlag={setFlagging} onInspect={inspect}
      ready={Boolean(workspace?.inspectionAvailable)} needsInput={!originals.current.has(route.id || "")}
      loading={reportLoading} issue={reportIssue}/>; break
    case "reports": content = <Reports flags={visibleFlags}/>; break
    case "portals": content = <Portals directory={workspace?.directory || []}/>; break
    case "extension": content = <ExtensionPage/>; break
    case "settings": content = <SettingsPage/>; break
    case "help": content = <HelpPage/>; break
    case "review": content = <ReviewWorkspace key={String(demo)} demo={demo} demoFlags={demoFlags} demoScans={demoScans}
      onDemoChange={flag => setDemoFlags(prev => put(prev,flag))}/>; break
    default: content = <Dashboard scans={visibleScans} flags={visibleFlags} demo={demo}/>
  }
  return <Shell route={route} demo={demo} flagCount={visibleFlags.length} toggleDemo={() => {setDemo(!demo);navigate("/")}}>
    {route.page === "dashboard" && syncIssue && !demo && <p className="field-error" role="alert">{syncIssue}</p>}
    {content}
    {flagging && <FlagModal scan={flagging} onClose={() => setFlagging(null)} onSubmit={submitFlag}/>}
    {toast && <div className="toast" role="status"><Icon name="shield"/><div><strong>Request received</strong><span>{toast}</span></div><button onClick={() => navigate("/reports")}>View reports</button></div>}
  </Shell>
}
