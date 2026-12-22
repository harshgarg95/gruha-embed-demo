/**
 * What does a shopper SEE when something goes wrong? 0 credits: every reply is faked.
 *
 * Added 10 Dec 2026 after a prospect hit Google's "high demand" refusal twice on the live demo.
 * Rule (Harsh, 10 Dec): anything that is not the shopper's fault shows a short, plain message
 * that it is temporary and worth retrying. Never raw browser or parser text ("Failed to fetch",
 * "Load failed", "Unexpected token <"), never internals.
 *
 *   node scripts/failure_messages.mjs                         # against a local copy of this repo
 *   URL=https://room.gruhalabs.com node scripts/failure_messages.mjs   # against the live site
 *
 * Run it before every release of the widget (v16/embed.js since 22 Dec 2026).
 */
import { chromium } from '/Users/harshgarg/Desktop/Gruha/code/design-your-dream-home/node_modules/playwright/index.mjs'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PORT = 8777
const BASE = process.env.URL || `http://127.0.0.1:${PORT}`
const PAGE = `${BASE}/demo/home-textiles/p/100-cotton-curtains-for-living-room-bedroom-curtains-pack-of-2-curtains-palm-lagoon-green.html`
const FIXTURE = process.env.FIXTURE ||
  '/Users/harshgarg/Desktop/Gruha/demo-kit/gruha-embed-walkthrough-v2/assets/room_upload.png'

// Must match the constants in embed-render/index.ts and v15/embed.js.
const MSG_BUSY = 'Our rendering engine is overloaded right now. Please try again in a few minutes.'
const MSG_TEMP = 'Previews are temporarily unavailable. Please try again in a few minutes.'
const RAW = /failed to fetch|load failed|networkerror|unexpected token|json|syntaxerror|gemini|status \d{3}|undefined|null/i
const CORS = { 'access-control-allow-origin': '*' }

const SCENARIOS = [
  { name: 'image model overloaded (503 from the server)', expect: MSG_BUSY, retry: true,
    reply: (r) => r.fulfill({ status: 503, contentType: 'application/json', headers: CORS, body: JSON.stringify({ error: MSG_BUSY }) }) },
  { name: 'model credits out / any other server failure (503)', expect: MSG_TEMP, retry: true,
    reply: (r) => r.fulfill({ status: 503, contentType: 'application/json', headers: CORS, body: JSON.stringify({ error: MSG_TEMP }) }) },
  { name: 'backend unreachable (network error)', expect: MSG_TEMP, retry: true,
    reply: (r) => r.abort('failed') },
  { name: 'backend answers with an HTML page (paused / proxy error)', expect: MSG_TEMP, retry: true,
    reply: (r) => r.fulfill({ status: 502, contentType: 'text/html', headers: CORS, body: '<html><body><h1>502 Bad Gateway</h1></body></html>' }) },
  { name: 'empty 500 reply', expect: MSG_TEMP, retry: true,
    reply: (r) => r.fulfill({ status: 500, headers: CORS, body: '' }) },
  { name: '200 but no image in the reply', expect: MSG_TEMP, retry: true,
    reply: (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: '{}' }) },
  { name: "shopper's own photo problem is still explained (413)", expect: 'That photo is too large — please use an image under 10 MB.', retry: true,
    reply: (r) => r.fulfill({ status: 413, contentType: 'application/json', headers: CORS, body: JSON.stringify({ error: 'That photo is too large — please use an image under 10 MB.' }) }) },
  { name: 'daily limit is a notice with no retry button (429)', expect: 'Daily limit reached', retry: false,
    reply: (r) => r.fulfill({ status: 429, contentType: 'application/json', headers: CORS, body: JSON.stringify({ error: 'You have used today’s previews. Come back tomorrow.', limit_reached: true }) }) },
]

let server = null
if (!process.env.URL) {
  server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' })
  await new Promise((r) => setTimeout(r, 1200))
}

const browser = await chromium.launch()
let failed = 0
const bytes = fs.readFileSync(FIXTURE).toString('base64')

for (const sc of SCENARIOS) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } })
  await ctx.addInitScript(() => { window.__GRUHA_TEST__ = true })
  const page = await ctx.newPage()
  let calls = 0
  // Every call to the render function is faked. Nothing reaches the real backend, so 0 credits.
  await page.route('**/functions/v1/**', (r) => {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { ...CORS, 'access-control-allow-headers': '*' } })
    if (r.request().method() !== 'POST') return r.fulfill({ status: 204, headers: CORS })
    const body = r.request().postData() || ''
    if (!body.includes('"consent"')) return r.fulfill({ status: 204, headers: CORS })   // funnel beacons carry no consent
    calls++
    return sc.reply(r)
  })
  await page.goto(PAGE + '?cb=' + Date.now(), { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  await page.locator('text=See it in your room').first().click()
  await page.waitForTimeout(1000)
  const OV = '.g-ov:not(.l-ov)'
  // v16 has no tick box (the Generate tap is consent); v15 pages still do.
  if (await page.locator(OV + ' .g-consent-cb').count()) await page.locator(OV + ' .g-consent-cb').first().check()
  await page.evaluate(async ([b64, name]) => {
    const bin = atob(b64); const u8 = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i)
    const host = [...document.querySelectorAll('*')].find((e) => e.__gruha)
    host.__gruha.setPhoto(new File([u8], name, { type: 'image/png' }))
  }, [bytes, path.basename(FIXTURE)])
  await page.waitForTimeout(1500)
  await page.locator(OV + ' .g-cta').first().click()
  await page.waitForTimeout(2500)

  const seen = await page.evaluate(() => {
    const root = [...document.querySelectorAll('*')].find((e) => e.__gruha).__gruha.root
    const err = root.querySelector('.g-err'), btn = root.querySelector('.g-retry'), step = root.querySelector('.g-step-err')
    return {
      text: err ? err.textContent.trim() : '',
      errShown: !!step && getComputedStyle(step).display !== 'none',
      retryShown: !!btn && getComputedStyle(btn).display !== 'none',
    }
  })
  const problems = []
  if (calls !== 1) problems.push(`expected 1 render call, saw ${calls}`)
  if (!seen.errShown) problems.push('error panel not shown')
  if (!seen.text.includes(sc.expect)) problems.push(`text was "${seen.text}"`)
  if (RAW.test(seen.text)) problems.push(`raw technical text leaked: "${seen.text}"`)
  if (seen.retryShown !== sc.retry) problems.push(`"Try again" button ${seen.retryShown ? 'shown' : 'hidden'}, expected ${sc.retry ? 'shown' : 'hidden'}`)
  if (problems.length) { failed++; console.log(`FAIL  ${sc.name}\n      ${problems.join('\n      ')}`) }
  else console.log(`ok    ${sc.name}\n      shopper sees: "${seen.text}"`)
  await ctx.close()
}

await browser.close()
if (server) server.kill()
console.log(failed ? `\n${failed} of ${SCENARIOS.length} FAILED` : `\nALL ${SCENARIOS.length} PASSED (0 credits)`)
process.exitCode = failed ? 1 : 0
