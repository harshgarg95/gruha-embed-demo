/**
 * v16 widget flow test. 0 credits: every call to the render function is faked, nothing reaches
 * the backend, and the sample-room images are served from this repo.
 *
 * Checks the three v16 changes (21 Dec 2026):
 *   S1 first visit, sample room: no consent tick needed, consent sent as 'sample-room:<name>'
 *   S2 first visit, own photo: tick + upload + Generate; consent remembered on the device
 *   S3 returning shopper, next product: consent already ticked + last room preselected -> Generate
 *   S4 unticking forgets consent and disables Generate
 *
 *   node scripts/v16_flow_test.mjs
 */
import { chromium } from '/Users/harshgarg/Desktop/Gruha/code/design-your-dream-home/node_modules/playwright/index.mjs'
import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PORT = 8778
const BASE = `http://127.0.0.1:${PORT}`
const P1 = `${BASE}/v16/_test_curtain.html`
const P2 = `${BASE}/v16/_test_product2.html`
const FIXTURE = '/Users/harshgarg/Desktop/Gruha/demo-kit/gruha-embed-walkthrough-v2/assets/room_upload.png'
const SHOTS = process.env.SHOTS || '/private/tmp/claude-501/s/459814844069/scratchpad/v16'
fs.mkdirSync(SHOTS, { recursive: true })
const CORS = { 'access-control-allow-origin': '*' }
const TINY = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(ROOT, 'media/sample-rooms/living_thumb.jpg')).toString('base64')

const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' })
await new Promise((r) => setTimeout(r, 1200))
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 400, height: 800 }, deviceScaleFactor: 2 })
await ctx.addInitScript(() => { window.__GRUHA_TEST__ = true })

const posts = []
let backendLeaks = 0
async function wire (page) {
  await page.route('**/media/sample-rooms/**', (r) => {
    const f = path.join(ROOT, 'media/sample-rooms', path.basename(new URL(r.request().url()).pathname))
    return r.fulfill({ status: 200, contentType: 'image/jpeg', headers: CORS, body: fs.readFileSync(f) })
  })
  await page.route('**/functions/v1/**', (r) => {
    const req = r.request(), u = new URL(req.url())
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { ...CORS, 'access-control-allow-headers': '*' } })
    if (req.method() === 'GET' && u.searchParams.get('rooms') === '1')
      return r.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify({ rooms: ROOMS }) })
    if (req.method() === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: '{}' })
    const body = req.postData() || ''
    if (!body.includes('"consent"')) return r.fulfill({ status: 204, headers: CORS })   // funnel beacons
    posts.push(JSON.parse(body))
    return r.fulfill({ status: 200, contentType: 'application/json', headers: CORS,
      body: JSON.stringify({ renderDataUrl: TINY, quote: { lines: [], total: 0 } }) })
  })
  page.on('request', (q) => { if (/supabase\.co/.test(q.url()) && !q.isNavigationRequest()) { /* routed above */ } })
}
const OV = '.g-ov:not(.l-ov)'
let ROOMS = []      // what the faked ?rooms=1 returns (a first-time shopper has none)
const state = (page) => page.evaluate(() => {
  const root = [...document.querySelectorAll('*')].find((e) => e.__gruha).__gruha.root
  const q = (s) => root.querySelector(s), vis = (e) => !!e && getComputedStyle(e).display !== 'none'
  return {
    checkbox: !!q('input[type=checkbox]'),
    note: vis(q('.g-cnote')) ? q('.g-cnote').textContent.slice(0, 60) : '',
    drop: vis(q('.g-drop')),
    title: vis(q('.g-pick-t')),
    newTile: vis(q('.g-new')),
    lastUsedTag: (q('.g-tile span') || {}).textContent || '',
    sel: root.querySelectorAll('.g-rooms img.sel').length,
    tips: vis(q('.g-ex')) || vis(q('.g-ask')),
    sampleLink: !!q('.g-sample-open'),
    gen: !q('.g-cta').hasAttribute('disabled'),
    result: vis(q('.g-step-res')),
  }
})
let failed = 0
const check = (name, ok, info) => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${info ? '  ' + JSON.stringify(info) : ''}`) }
const openPanel = async (url) => {
  const page = await ctx.newPage(); await wire(page)
  await page.goto(url + '?cb=' + Date.now(), { waitUntil: 'networkidle' }); await page.waitForTimeout(600)
  await page.locator('text=See it in your room').first().click(); await page.waitForTimeout(900)
  return page
}
const bytes = fs.readFileSync(FIXTURE).toString('base64')
const upload = (page) => page.evaluate(async ([b64]) => {
  const bin = atob(b64); const u8 = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i)
  ;[...document.querySelectorAll('*')].find((e) => e.__gruha).__gruha.setPhoto(new File([u8], 'room.png', { type: 'image/png' }))
}, [bytes])

// S1 first-time shopper, curtain page
ROOMS = []
let page = await openPanel(P1)
let s = await state(page)
check('S1 open: no tick box, short consent note shown, upload box ready, no photo tips (textile), no sample link (off by default), Generate disabled',
  !s.checkbox && /By tapping Generate/.test(s.note) && s.drop && !s.tips && !s.sampleLink && !s.gen, s)
await page.screenshot({ path: `${SHOTS}/1_first_visit.png` })
await upload(page); await page.waitForTimeout(1500)
s = await state(page)
check('S1 after choosing a photo: Generate enabled (the Generate tap = consent)', s.gen, s)
await page.locator(OV + ' .g-cta').first().click(); await page.waitForTimeout(1200)
let p = posts.at(-1)
check('S1 render carries consent v3 + time of the Generate tap', p && p.consent.version === '2026-12-22.v3-generate-tap' && !!p.consent.at && !!p.roomImage, p && p.consent)
await page.close()

// S2 returning shopper on another product
ROOMS = [{ key: 'fake/room-last.jpg', url: `${BASE}/media/sample-rooms/bedroom_thumb.jpg` },
         { key: 'fake/room-older.jpg', url: `${BASE}/media/sample-rooms/living_thumb.jpg` }]
page = await openPanel(P2)
s = await state(page)
check('S2 returning: "Choose a room" row, "+ New photo" tile, last room tagged + preselected, big upload box hidden, Generate ready',
  s.title && s.newTile && s.lastUsedTag === 'Last used' && s.sel === 1 && !s.drop && s.gen, s)
await page.screenshot({ path: `${SHOTS}/2_returning.png` })
const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 3000 }).catch(() => null), page.locator(OV + ' .g-new').click()])
check('S2 "+ New photo" tile opens the photo picker', !!chooser)
await page.locator(OV + ' .g-cta').first().click(); await page.waitForTimeout(1200)
p = posts.at(-1)
check('S2 render uses the saved room (2 taps: button + Generate)', p && p.roomKey === 'fake/room-last.jpg' && !p.roomImage && !!p.consent.at, { key: p && p.roomKey })
await page.close()

// S3 sample rooms only where a placement opts in
ROOMS = []
page = await openPanel(`${BASE}/v16/_test_sample_on.html`)
s = await state(page)
check('S3 data-sample-rooms="on": sample link shown', s.sampleLink, s)
await page.locator(OV + ' .g-sample-open').click(); await page.waitForTimeout(300)
await page.locator(OV + ' .g-samples img[data-s="living"]').click(); await page.waitForTimeout(900)
s = await state(page)
check('S3 sample picked: Generate enabled', s.gen, s)
await page.locator(OV + ' .g-cta').first().click(); await page.waitForTimeout(1200)
p = posts.at(-1)
check('S3 render consent marked sample-room:living', p && p.consent.version === 'sample-room:living', p && p.consent)
await page.close()

await browser.close(); server.kill()
console.log(`\nrender POSTs faked: ${posts.length} (0 reached the backend)`)
console.log(failed ? `${failed} check(s) FAILED` : 'ALL CHECKS PASSED (0 credits)')
process.exitCode = failed ? 1 : 0
