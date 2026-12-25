/** v17: rugs placed in the browser + the new notice. 0 credits: every backend call is faked, and any request that
 *  carries the photo in the rug flow fails the test.   node scripts/v17_flow_test.mjs   (BASE=https://room.gruhalabs.com for live) */
import { chromium, devices } from '/Users/harshgarg/Desktop/Gruha/code/design-your-dream-home/node_modules/playwright/index.mjs'
import { spawn } from 'child_process'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), PORT = 8779, BASE = process.env.BASE || `http://127.0.0.1:${PORT}`
const SHOTS = process.env.SHOTS || '/private/tmp/claude-501/s/459814844069/scratchpad/v17'; fs.mkdirSync(SHOTS, { recursive: true })
const ROOM = fs.readFileSync(path.join(ROOT, 'media/sample-rooms/living.jpg')).toString('base64'), CORS = { 'access-control-allow-origin': '*' }
const server = process.env.BASE ? null : spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' }); await new Promise(r => setTimeout(r, 1000))
const browser = await chromium.launch(); let failed = 0
const check = (n, ok, i) => { if (!ok) failed++; console.log((ok ? 'ok    ' : 'FAIL  ') + n + (i !== undefined && !ok ? '  ' + JSON.stringify(i) : '')) }
async function open (ctx, url) {
  const page = await ctx.newPage(), log = { posts: [], renders: [], gets: [], errs: [] }; page.on('pageerror', e => log.errs.push(e.message))
  await page.route('**/*', r => {
    const q = r.request(), u = q.url()
    if (/functions\/v1/.test(u)) { if (q.method() === 'POST') { const b = q.postData() || ''; log.posts.push(b); if (b.includes('"consent"')) { log.renders.push(JSON.parse(b)); return r.fulfill({ status: 503, contentType: 'application/json', headers: CORS, body: '{"error":"x"}' }) } } else log.gets.push(u); return r.fulfill({ status: 200, contentType: 'application/json', headers: { ...CORS, 'access-control-allow-headers': '*' }, body: '{}' }) }
    if (q.method() !== 'GET') { log.posts.push(q.postData() || ''); return r.abort() }
    return r.continue()
  })
  await page.goto(BASE + url, { waitUntil: 'load' }); await page.getByText('See it in your room').first().click(); await page.waitForTimeout(300); return { page, log }
}
const upload = p => p.evaluate(b => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < u.length; i++) u[i] = s.charCodeAt(i);[...document.querySelectorAll('*')].find(e => e.__gruha).__gruha.setPhoto(new File([u], 'room.jpg', { type: 'image/jpeg' })) }, ROOM)
const place = p => p.evaluate(() => { const h = [...document.querySelectorAll('*')].find(e => e.__gruha); return h.__gruha.place ? h.__gruha.place.state() : null })
const rugAt = p => p.evaluate(() => { const g = [...document.querySelectorAll('*')].find(e => e.__gruha).__gruha, sc = g.place.scene, c = sc.cv.getBoundingClientRect(), o = sc.outline(), x = o.reduce((a, q) => a + q[0], 0) / 4, y = o.reduce((a, q) => a + q[1], 0) / 4; return [c.left + x * c.width / sc.w, c.top + y * c.height / sc.h] })
const OV = '.g-ov:not(.l-ov) '
async function rug (name, opts) {
  const ctx = await browser.newContext(opts); await ctx.addInitScript(() => { window.__GRUHA_TEST__ = true }); let { page, log } = await open(ctx, '/v17/test/rug-kilim.html')
  check(name + ': Place button off before a photo; says the photo stays on the device; no camera-only upload', await page.locator(OV + '.g-step-upload .g-cta').evaluate(e => e.hasAttribute('disabled') && e.textContent === 'Place it in my room') && await page.locator(OV + '.g-step-upload .g-keep').isVisible() && !await page.locator(OV + '.g-file').getAttribute('capture'))
  await upload(page); await page.waitForTimeout(700); check(name + ': does not auto-start after the photo', !(await place(page)))
  const t = Date.now(); await page.locator(OV + '.g-step-upload .g-cta').click(); await page.locator(OV + '.p-wrap canvas').waitFor({ timeout: 90000 }); await page.waitForFunction(() => [...document.querySelectorAll('*')].find(e => e.__gruha).__gruha.place, null, { timeout: 9000 }); console.log(`      ${name}: placed in ${((Date.now() - t) / 1000).toFixed(1)} s (first time, local files)`)
  await page.waitForTimeout(250); await page.screenshot({ path: `${SHOTS}/${name}_1_placed.png` }); const a = await place(page)
  await page.locator(OV + '.p-wrap').scrollIntoViewIfNeeded(); let [x, y] = await rugAt(page); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x - 30, y - 6, { steps: 4 }); await page.mouse.move(x - 60, y - 12, { steps: 4 }); await page.mouse.up(); const b = await place(page); await page.waitForTimeout(100); const [x2] = await rugAt(page)
  check(name + ': drag moves the rug with the finger', Math.abs(x2 - (x - 60)) < 25 && a.pos[0] !== b.pos[0], [x, x2])
  if (opts.hasTouch) {
    const cd = await ctx.newCDPSession(page), T = (type, ...ps) => cd.send('Input.dispatchTouchEvent', { type, touchPoints: ps.map(([x, y], id) => ({ x, y, id })) }), scr = () => page.locator(OV + '.g-card').evaluate(e => e.scrollTop)
    let [u, v] = await rugAt(page); const s0 = await scr(), p0 = (await place(page)).pos[0]; await T('touchStart', [u, v]); for (let i = 1; i <= 6; i++) await T('touchMove', [u + i * 6, v - i * 5]); await T('touchEnd'); await page.waitForTimeout(150)
    check(name + ': real touch on the rug drags it and does not scroll the panel', (await place(page)).pos[0] !== p0 && await scr() === s0);[u, v] = await rugAt(page); const t0 = (await place(page)).turn
    await T('touchStart', [u - 40, v], [u + 40, v]); for (let i = 1; i <= 6; i++) await T('touchMove', [u - 40, v - i * 4], [u + 40, v + i * 4]); await T('touchEnd'); check(name + ': two-finger twist turns the rug', Math.abs((await place(page)).turn - t0) > 15, [t0, (await place(page)).turn])
    const r = await page.locator(OV + '.p-wrap').boundingBox(), p1 = (await place(page)).pos[0], s1 = await scr(), up = s1 > 60 ? 1 : -1; await T('touchStart', [r.x + 60, r.y + 60]); for (let i = 1; i <= 8; i++) await T('touchMove', [r.x + 60, r.y + 60 + up * i * 9]); await T('touchEnd'); await page.waitForTimeout(400); check(name + ': a swipe away from the rug scrolls the panel instead', await scr() !== s1 && (await place(page)).pos[0] === p1, [s1, await scr()])
  }
  const b2 = await place(page); await page.locator(OV + '.p-90').click(); const c = await place(page); check(name + ': Turn 90 turns it', Math.abs(Math.abs(c.turn - b2.turn) - 90) < 1, c)
  await page.locator(OV + '.p-row input').fill('20'); check(name + ': slider turns it', (await place(page)).turn === 20)
  const area = () => page.evaluate(() => { const q = [...document.querySelectorAll('*')].find(e => e.__gruha).__gruha.place.scene.outline(); return Math.abs(q.reduce((s, p, i) => s + p[0] * q[(i + 1) % 4][1] - q[(i + 1) % 4][0] * p[1], 0) / 2) }); const a1 = await area(); await page.locator(OV + '.p-sizes .p-s').nth(2).click(); const a2 = await area()
  check(name + ': 6 x 9 is bigger than 4 x 6 and the price follows', a2 > a1 * 1.6 && /10,999/.test(await page.locator(OV + '.g-place .g-quote').innerText()), [a1, a2])
  await page.locator(OV + '.p-meas').click(); await page.waitForTimeout(100); const n = await page.locator(OV + '.p-now').innerText(); await page.locator(OV + '.p-m').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${SHOTS}/${name}_2_measure.png` })
  const pts = (await place(page)).pts, h = await page.evaluate(() => { const s = [...document.querySelectorAll('*')].find(e => e.__gruha).__gruha.place.scene, r = s.cv.getBoundingClientRect(); return [r.left, r.top, r.width / s.w] })
  await page.mouse.move(h[0] + pts[1][0] * h[2], h[1] + pts[1][1] * h[2]); await page.mouse.down(); await page.mouse.move(h[0] + pts[1][0] * h[2], h[1] + pts[1][1] * h[2] + 25, { steps: 4 }); await page.mouse.up(); const n2 = await page.locator(OV + '.p-now').innerText(); check(name + ': measuring points drag and the reading changes', n !== n2 && /cm/.test(n2), [n, n2])
  const read = Number(n2.match(/\((\d+) cm/)[1]); await page.locator(OV + '.p-m select').selectOption('0.01'); await page.locator(OV + '.p-m input').fill(String(Math.round(read * 1.1))); await page.locator(OV + '.p-go').click(); const d = await place(page); check(name + ': typing a length 10% longer rescales by 10%', Math.abs(d.camH / c.camH - 1.1) < .02 && !d.mode, d.camH / c.camH)
  await page.locator(OV + '.p-m input').evaluate(() => 0)
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator(OV + '.g-place .g-dl').click()]); await dl.saveAs(`${SHOTS}/${name}_3_download.jpg`); check(name + ': Download saves the picture', fs.statSync(`${SHOTS}/${name}_3_download.jpg`).size > 40000)
  check(name + ': the photo was never sent, no render was asked for, no saved-room lookup', log.renders.length === 0 && log.posts.every(p => p.length < 1000 && !/base64|roomImage/.test(p)) && !log.gets.some(u => /rooms=1/.test(u)), log.posts.map(p => p.slice(0, 80))); check(name + ': no page errors', !log.errs.length, log.errs)
  await page.goto(BASE + '/v17/test/rug-kilim.html?next'); await page.getByText('See it in your room').first().click(); await page.waitForTimeout(500); check(name + ': next rug page keeps the room, no re-upload', await page.locator(OV + '.g-prev').isVisible() && !await page.locator(OV + '.g-step-upload .g-cta').evaluate(e => e.hasAttribute('disabled'))); await page.screenshot({ path: `${SHOTS}/${name}_4_next.png` }); await ctx.close()
}
async function notice () {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } }); await ctx.addInitScript(() => { window.__GRUHA_TEST__ = true }); const { page, log } = await open(ctx, '/v17/test/curtain.html'), note = page.locator(OV + '.g-cnote')
  check('notice: says preview + improve, with a way out', /create this preview and to train our AI/.test(await note.innerText()) && /preview only/.test(await note.innerText())); await page.waitForTimeout(300); await page.screenshot({ path: `${SHOTS}/notice.png` })
  await upload(page); await page.waitForTimeout(900); await page.locator(OV + '.g-step-upload .g-cta').click(); await page.waitForTimeout(600); check('notice: Generate records "improve"', log.renders.at(-1)?.consent.version === '2026-12-24.v4-improve' && !!log.renders.at(-1).consent.at)
  await page.locator(OV + '.g-retry').click(); await page.locator(OV + '.g-optout').click(); await page.screenshot({ path: `${SHOTS}/notice_optout.png` }); check('notice: after opting out it says preview only', /create this preview only/.test(await note.innerText())); await page.locator(OV + '.g-step-upload .g-cta').evaluate(e => e.removeAttribute('disabled')); await page.locator(OV + '.g-step-upload .g-cta').click(); await page.waitForTimeout(600); check('notice: Generate records "preview only"', log.renders.at(-1)?.consent.version === '2026-12-24.v4-preview-only' && log.renders.length === 2)
  await page.reload(); await page.getByText('See it in your room').first().click(); check('notice: the choice is remembered', /this preview only/.test(await note.innerText())); check('notice: Your Look panel carries it too', await page.evaluate(() => /See my look.*preview only/.test(document.querySelector('[data-gruha-look]').shadowRoot.querySelector('.l-cnote').textContent)))
  const r = await page.request.get(BASE + '/privacy.html'); check('notice: privacy page loads and says the same', r.ok() && /train our AI/i.test(await r.text())); check('notice: no page errors', !log.errs.length, log.errs); await ctx.close()
}
await Promise.all([rug('phone', { ...devices['Pixel 7'], viewport: { width: 390, height: 640 } }), rug('desktop', { viewport: { width: 1280, height: 860 } }), notice()].map(p => p.catch(e => check('ran to the end', false, e.message.slice(0, 500)))))
await browser.close(); if (server) server.kill(); console.log(failed ? failed + ' FAILED' : 'ALL PASSED (0 credits)'); process.exit(failed ? 1 : 0)
