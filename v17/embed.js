/*!
 * Gruha "See it in your room" — universal embed loader.
 * One <script> a brand pastes on any platform (Shopify / WooCommerce / Wix / custom).
 * This file is ONLY a loader + UI: all rendering happens on Gruha's server, gated by the
 * brand key. No key / inactive key -> the feature is simply disabled. Nothing proprietary ships.
 *
 * Usage:
 *   <script src="https://<gruha-host>/embed/embed.js"
 *           data-gruha-key="gk_live_xxx"
 *           data-endpoint="https://<project>.supabase.co/functions/v1/embed-render"
 *           data-apikey="<supabase-anon-key>"
 *           data-product-name="Nira Modular Sofa"
 *           data-product-price="263999"
 *           data-product-image="https://.../sofa.jpg"
 *           data-product-buylink="https://brand.com/products/nira"
 *           data-product-dims="213 cm x 95 cm x 78 cm"   <-- width x depth x height; drives scale
 *           data-mount="#gruha-btn"   (optional; omit for a floating button)
 *           async></script>
 * Or set window.GruhaEmbed = { product: {...} } before load for dynamic product pages.
 */
(function () {
  'use strict'
  var script = document.currentScript
  if (!script) return
  var cfg = {
    key: script.getAttribute('data-gruha-key'),
    endpoint: script.getAttribute('data-endpoint'),
    apikey: script.getAttribute('data-apikey') || '',
    mount: script.getAttribute('data-mount') || '',
    label: script.getAttribute('data-label') || 'See it in your room',
  }
  var product = (window.GruhaEmbed && window.GruhaEmbed.product) || {
    name: script.getAttribute('data-product-name') || 'this product',
    price_inr: Number(script.getAttribute('data-product-price') || 0),
    image_url: script.getAttribute('data-product-image') || '',
    buy_link: script.getAttribute('data-product-buylink') || '',
    // Z1, 25 Oct: the server has expected `product.dims` since the C1 fix and the client has NEVER
    // sent it, so every scale cue in production ran on an empty string and the size gate saw 0 cm.
    // The fix was made on one side only; the assertion for it lives on the COMPOSED REQUEST.
    dims: script.getAttribute('data-product-dims') || '',
    // B1, 26 Oct: the class is known BEFORE the upload, so the panel can ask for the right photo
    // instead of refusing 45 s later. One furnished room in eight has a free wall — but we were
    // asking shoppers to photograph "their room" when, for a floor mirror, the useful input is
    // the wall where it would go. The scarcity was partly in the request, not in their homes.
    klass: script.getAttribute('data-product-class') || '',
  }
  // v16: sample rooms are OFF unless a placement opts in with data-sample-rooms="on".
  var SAMPLE_ON = /^(on|true|1)$/i.test(script.getAttribute('data-sample-rooms') || '')
  var SAMPLE_BASE = 'https://room.gruhalabs.com/media/sample-rooms/'
  if (!cfg.key || !cfg.endpoint) { console.warn('[Gruha] missing data-gruha-key or data-endpoint'); return }

  // ---------------------------------------------------------------- T-6: a test hook, opt-in
  // N-3, 2 Nov: NOTHING could drive this widget. The file input lives in a shadow root and is
  // display:none, so find()/read_page() and the accessibility tree all return nothing, and the
  // only way to exercise a real upload was to bridge a light-DOM input and hand the File across
  // with DataTransfer. That is WHY the eight-day g-step nesting bug survived eight days: no
  // harness could reach the path where it failed.
  //
  // Set window.__GRUHA_TEST__ = true BEFORE the script loads and the host element gets
  // __gruha: { root, setPhoto(file), state() }. It is opt-in and absent otherwise, so nothing
  // ships to shoppers. The smoke test that uses it asserts the rendered PIXEL — result <img>
  // naturalWidth > 0 — not the HTTP response, because the response was fine for eight days
  // while the picture never reached the screen.
  // A product is OPTIONAL: on non-product pages the script still loads so the "Your Look" pill
  // follows the shopper around the store. Without a product we mount the pill only.
  var hasProduct = !!(product && product.image_url)
  // Colour / fabric / finish options. Each is just a different reference image, which is what a
  // 2D image model can actually honour — so switching one is a re-render, not a 3D material swap.
  if (!product.variants) {
    try { product.variants = JSON.parse(script.getAttribute('data-variants') || '[]') } catch (e) { product.variants = [] }
  }
  ;(product.variants || []).forEach(function (v) {
    if (v && v.image_url && v.image_url.indexOf('//') === 0) v.image_url = 'https:' + v.image_url
  })

  // Consent audit trail. Bump CONSENT_VERSION whenever the wording below changes.
  // v16, 22 Dec 2026 (Harsh): no separate tick box. A short notice sits right under the Generate
  // button, and tapping Generate is the affirmative action that gives consent -- nothing leaves the
  // shopper's device before that tap. Version + time of the tap go with every render (audit trail).
  // v17, 24 Dec 2026 (Harsh): the notice also covers using the photo to improve Gruha's own preview tool, with a
  // one-tap way out. The CHOICE is part of the version string saved with every render, so photos may be used for
  // improvement only where consent_version = CONSENT_IMPROVE. Every earlier version = that preview only.
  var CONSENT_IMPROVE = '2026-12-24.v4-improve', CONSENT_ONLY = '2026-12-24.v4-preview-only'
  function optedOut () { try { return localStorage.getItem('gruha_preview_only') === '1' } catch (e) { return noImprove } }
  var noImprove = false, noteEls = []
  function consentVersion () { return optedOut() ? CONSENT_ONLY : CONSENT_IMPROVE }
  function paintNote (elm, action) {
    if (elm) noteEls.push([elm, action])
    noteEls.forEach(function (x) {
      var out = optedOut()
      x[0].innerHTML = 'By tapping ' + x[1] + ', you agree to Gruha using your photo to create this preview' +
        (out ? ' only' : ' and to train our AI to make better ones') + '. It stays private and can be deleted on request. ' +
        '<a href="' + PRIVACY_URL + '" target="_blank" rel="noopener">Privacy note</a> &middot; ' +
        '<button type="button" class="g-optout">' + (out ? 'Undo' : 'Use it for this preview only') + '</button>'
      x[0].querySelector('.g-optout').addEventListener('click', function () {
        noImprove = !out; try { if (out) localStorage.removeItem('gruha_preview_only'); else localStorage.setItem('gruha_preview_only', '1') } catch (e) {}
        paintNote()
      })
    })
  }
  // 10 Dec 2026 (Harsh): anything that is not the shopper's fault gets one short, plain message --
  // never raw browser/parser text such as "Failed to fetch", "Load failed" or "Unexpected token <".
  // The server's own messages are already short and are shown as sent; everything else gets this.
  var MSG_TEMP = 'Previews are temporarily unavailable. Please try again in a few minutes.'
  // A reply that is not JSON (a paused or unreachable backend answers with an HTML page) must read
  // as "temporarily unavailable", not as a parser error.
  function readJson (r) {
    return r.json().then(function (j) { return { ok: r.ok, j: j || {} } }, function () { return { ok: false, j: {} } })
  }
  function shopperMsg (e) { return (e && e.srv && e.message) || MSG_TEMP }
  var BASE = script.src.replace(/[^\/]*$/, '')
  var PRIVACY_URL = BASE + '../privacy.html'
  // Stable random per-browser id, used only for the per-device daily cap. Not personal data;
  // the server stores it hashed. Clearing it is possible, which is why an IP cap backs it up.
  // 16 Nov 2026: funnel beacon — counts button opens and photo picks (no image is sent, nothing is
  // charged). Fire-and-forget; a failure here must never affect the shopper.
  function track (ev, prodName) {
    try {
      fetch(cfg.endpoint + '?track=1', { method: 'POST', keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: cfg.key, event: ev, device: deviceId(), product: prodName || (product && product.name),
                               page: location.pathname }) }).catch(function () {})
    } catch (e) { /* never break the widget */ }
  }
  // 17 Nov 2026: Level 2 proof report (Shopify stores only). Marks this shopper's cart as having
  // seen a product in their room, so the store's Gruha order pixel can count orders and revenue
  // from these shoppers. The leading underscore keeps the attribute hidden from the shopper.
  // Fire-and-forget: it must never affect the widget or the cart.
  function tagCart (names) {
    try {
      if (!(window.Shopify && window.Shopify.shop) || !window.fetch) return
      var seen = []
      try { seen = JSON.parse(sessionStorage.getItem('gruha_seen') || '[]') } catch (e) {}
      ;(names || []).forEach(function (n) { if (n && seen.indexOf(n) < 0) seen.push(String(n)) })
      seen = seen.slice(-5)
      try { sessionStorage.setItem('gruha_seen', JSON.stringify(seen)) } catch (e) {}
      var root = (window.Shopify.routes && window.Shopify.routes.root) || '/'
      fetch(root + 'cart/update.js', { method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ attributes: { _gruha_seen: new Date().toISOString().slice(0, 10),
          _gruha_products: seen.join(' | ').slice(0, 250) } }) }).catch(function () {})
    } catch (e) { /* never break the widget */ }
  }
  function deviceId () {
    try {
      var k = 'gruha_did', v = localStorage.getItem(k)
      if (!v) {
        v = (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
          : String(Date.now()) + Math.random().toString(36).slice(2)
        localStorage.setItem(k, v)
      }
      return v
    } catch (e) { return null }
  }

  // Currency comes from the store (Shopify passes its ISO code); ₹ is only the fallback.
  var CURRENCY = String(script.getAttribute('data-currency') ||
    (window.GruhaEmbed && window.GruhaEmbed.currency) || 'INR').toUpperCase()
  var LOCALE = script.getAttribute('data-locale') || (CURRENCY === 'INR' ? 'en-IN' : undefined)
  var money = function (n) {
    var v = Number(n || 0)
    try { return new Intl.NumberFormat(LOCALE, { style: 'currency', currency: CURRENCY }).format(v) }
    catch (e) { return CURRENCY + ' ' + v }
  }

  // --- isolated root (shadow DOM) so the brand's CSS can't break us and vice-versa ---
  var host = document.createElement('div')
  host.setAttribute('data-gruha-embed', '')
  // Theme-proofing: Shopify's Dawn (base.css) ships `div:empty { display:none }`. Our host has
  // no LIGHT-dom children (everything lives in the shadow root), so it matches :empty and the
  // whole widget — button and panel — silently disappears. Force a display the theme can't win.
  host.style.setProperty('display', 'block', 'important')
  document.body.appendChild(host)
  var root = host.attachShadow({ mode: 'open' })

  // T-6 — see the note above. Opt-in only; absent unless the page sets the flag before load.
  if (window.__GRUHA_TEST__) {
    host.__gruha = {
      root: root,
      // the real path: put a File on the shadow input and fire the event the widget listens for
      setPhoto: function (file) {
        var inp = root.querySelector('.g-file')
        if (!inp) throw new Error('[Gruha test] .g-file is not in the shadow root yet — open the panel first')
        var dt = new DataTransfer(); dt.items.add(file); inp.files = dt.files
        inp.dispatchEvent(new Event('change', { bubbles: true }))
        return true
      },
      // what a test should assert on. renderedWidth is the PIXEL: it was 0 for eight days while
      // the HTTP response was a clean 200.
      state: function () {
        var img = root.querySelector('.g-res img')
        var shown = function (sel) { var e = root.querySelector(sel); return !!e && getComputedStyle(e).display !== 'none' }
        var txt = function (sel) { var e = root.querySelector(sel); return e ? (e.textContent || '').trim() : '' }
        return {
          step: ['upload', 'load', 'res', 'err', 'place'].filter(function (k) { return shown('.g-step-' + k) })[0] || null,
          renderedWidth: img ? img.naturalWidth : 0,
          renderedHeight: img ? img.naturalHeight : 0,
          resultHeight: (function () { var e = root.querySelector('.g-step-res'); return e ? e.clientHeight : 0 })(),
          error: txt('.g-err'),
          quote: txt('.g-quote'),
        }
      },
    }
  }

  var CSS = '\
  :host{all:initial}\
  *{box-sizing:border-box;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}\
  .g-btn{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:8px;background:#1f2d2b;color:#fff;\
    font-weight:600;font-size:14px;padding:12px 18px;border-radius:999px;box-shadow:0 6px 20px rgba(0,0,0,.18)}\
  .g-btn:hover{background:#2a3d3a}\
  .g-float{position:fixed;right:18px;bottom:18px;z-index:2147483000}\
  .g-ov{position:fixed;inset:0;z-index:2147483600;background:rgba(17,20,19,.55);display:none;align-items:center;\
    justify-content:center;padding:16px}\
  .g-ov.open{display:flex}\
  .g-card{background:#fff;width:100%;max-width:440px;max-height:92vh;overflow:auto;border-radius:16px;\
    box-shadow:0 24px 70px rgba(0,0,0,.35)}\
  .g-hd{display:flex;align-items:center;justify-content:space-between;padding:16px 18px;border-bottom:1px solid #eee}\
  .g-hd h3{margin:0;font-size:16px;font-weight:700;color:#1f2d2b}\
  .g-x{all:unset;cursor:pointer;font-size:22px;color:#888;line-height:1;padding:2px 6px}\
  .g-bd{padding:18px}\
  .g-prod{display:flex;gap:12px;align-items:center;margin-bottom:14px}\
  .g-prod img{width:56px;height:56px;object-fit:cover;border-radius:10px;background:#f3f3f1}\
  .g-prod .n{font-weight:600;font-size:14px;color:#222}\
  .g-prod .p{font-size:14px;color:#1f2d2b;font-weight:700;margin-top:2px}\
  .g-drop{border:1.5px dashed #cfd6d4;border-radius:12px;padding:20px;text-align:center;color:#667;cursor:pointer;\
    font-size:14px;background:#fafbfb}\
  .g-drop:hover{border-color:#1f2d2b;color:#1f2d2b}\
  .g-prev{width:100%;border-radius:12px;margin-top:10px;display:none}\
  .g-cta{all:unset;cursor:pointer;display:block;text-align:center;background:#1f2d2b;color:#fff;font-weight:700;\
    font-size:15px;padding:13px;border-radius:12px;margin-top:14px}\
  .g-cta[disabled]{opacity:.45;cursor:not-allowed}\
  .g-consent{display:flex;gap:8px;align-items:flex-start;margin:0 0 12px;font-size:12px;color:#667;line-height:1.45;cursor:pointer}\
  .g-drop.g-off{opacity:.5;cursor:not-allowed;border-color:#e3e7e6}\
  .g-drop.g-off:hover{border-color:#e3e7e6;color:#667}\
  .g-consent input{margin:2px 0 0 0;flex:0 0 auto;width:15px;height:15px;accent-color:#1f2d2b;cursor:pointer}\
  .g-consent a{color:#1f2d2b}\
  .g-addlook{all:unset;cursor:pointer;display:block;text-align:center;font-size:13px;font-weight:600;color:#1f2d2b;\
    border:1px solid #d8dedc;border-radius:10px;padding:9px;margin:0 0 12px}\
  .g-addlook:hover{background:#f3f6f5}\
  .g-rooms{margin-top:4px;margin-bottom:10px}\
  .g-pick-t{font-size:13px;font-weight:600;color:#1f2d2b;margin:2px 0 6px}\
  .g-cnote{font-size:11.5px;line-height:1.4;color:#8a938f;margin-top:8px}\
  .g-cnote a{color:#4a5351}\
  .g-optout{all:unset;cursor:pointer;color:#4a5351;text-decoration:underline}\
  .g-optout:focus-visible{outline:2px solid #b08642;outline-offset:2px}\
  .g-card.g-wide{max-width:760px}\
  @media(min-width:900px){.g-card.g-wide{max-width:min(1240px,96vw)}.g-wide .g-place{display:grid;grid-template-columns:minmax(0,1fr) 280px;grid-template-rows:repeat(7,max-content) 1fr;column-gap:24px}.g-wide .g-pl{display:contents}.g-wide .g-place>*,.g-wide .g-pl>*{grid-column:2}.g-wide .g-pl>.p-stage{grid-column:1;grid-row:1/-1}.g-wide .g-place .g-keep{text-align:left}}\
  .g-keep{font-size:12px;color:#4a5351;margin-top:8px;text-align:center}\
  .g-bar{height:6px;border-radius:3px;background:#e6ebe9;overflow:hidden;max-width:240px;margin:12px auto 0}\
  .g-bar i{display:block;height:100%;width:0;background:#1f2d2b;transition:width .2s}\
  .g-roomnote{font-size:12px;color:#4a5351;margin-top:6px}\
  .g-tile{position:relative;flex:0 0 auto}\
  .g-tile span{position:absolute;left:4px;bottom:4px;font-size:10px;background:rgba(31,45,43,.85);color:#fff;border-radius:5px;padding:1px 5px}\
  .g-new{width:62px;height:48px;border:1.5px dashed #cfd6d4;border-radius:8px;display:flex;align-items:center;justify-content:center;\
    text-align:center;font-size:10.5px;line-height:1.15;color:#1f2d2b;cursor:pointer;flex:0 0 auto;background:#fff}\
  .g-samples{margin-top:8px}\
  .g-rooms-t{font-size:12px;color:#8a938f;margin-bottom:6px}\
  .g-rooms-s{display:flex;gap:7px;overflow-x:auto;padding-bottom:2px}\
  .g-rooms-s img{width:62px;height:48px;object-fit:cover;border-radius:8px;cursor:pointer;\
    border:2px solid transparent;flex:0 0 auto;background:#f1ece4}\
  .g-rooms-s img.sel{border-color:#1f2d2b}\
  .g-saved{margin-top:10px}\
  .g-chip{all:unset;cursor:pointer;display:inline-block;font-size:12px;color:#1f2d2b;background:#f0f3f2;\
    border-radius:999px;padding:6px 11px;margin:0 6px 6px 0}\
  .g-chip:hover{background:#e3e9e7}\
  .g-chip.on{background:#1f2d2b;color:#fff}\
  .g-vars{margin-top:12px}\
  .g-hand{margin-top:12px;text-align:center}\
  .g-qr{background:#fff;border:1px solid #e9e4dc;border-radius:12px;padding:10px;display:inline-block;margin:6px 0}\
  .g-qr svg{width:148px;height:148px;display:block}\
  .g-hand-s{font-size:12px;color:#8a938f}\
  .g-photowarn{font-size:12px;color:#8a6d1f;background:#fdf6e6;border:1px solid #f0e2bd;\
    border-radius:10px;padding:10px 12px;margin-top:10px;line-height:1.5;display:none}\
  .g-photowarn b{display:block;margin-bottom:4px;color:#7a5f14}\
  .g-photowarn ul{margin:0 0 8px;padding-left:16px}\
  .g-anyway{all:unset;cursor:pointer;font-size:12px;font-weight:700;color:#1f2d2b;\
    text-decoration:underline}\
  .g-muted{font-size:12px;color:#8a938f;text-align:center;margin-top:12px}\
  .g-muted a{color:#8a938f}\
  .g-spin{text-align:center;padding:26px 10px;color:#445}\
  .g-dot{display:inline-block;width:22px;height:22px;border:3px solid #dfe5e3;border-top-color:#1f2d2b;\
    border-radius:50%;animation:gs .8s linear infinite;margin-bottom:10px}\
  @keyframes gs{to{transform:rotate(360deg)}}\
  .g-res img{width:100%;border-radius:12px;display:block}\
  .g-quote{border:1px solid #eee;border-radius:12px;padding:12px 14px;margin-top:14px}\
  .g-note{font-size:12.5px;line-height:1.45;color:#4a5351;background:#f3f6f5;border-radius:10px;padding:9px 11px;margin-top:10px}\
  .g-row{display:flex;justify-content:space-between;font-size:14px;color:#333;padding:3px 0}\
  .g-tot{display:flex;justify-content:space-between;font-weight:800;color:#1f2d2b;border-top:1px solid #eee;\
    margin-top:6px;padding-top:8px;font-size:15px}\
  .g-actions{display:flex;gap:10px;margin-top:14px;flex-wrap:wrap}\
  .g-actions>*{flex:1 1 30%;min-width:98px;all:unset;cursor:pointer;text-align:center;padding:12px;border-radius:12px;font-weight:700;font-size:14px;box-sizing:border-box}\
  .g-dl{background:#f0f3f2;color:#1f2d2b;box-shadow:inset 0 0 0 1px #d8dedc}\
  .g-dl:hover{background:#e6ecea}\
  .g-buy{background:#1f2d2b;color:#fff}\
  .g-wa{background:#25d366;color:#fff}\
  .g-err{background:#fdeceb;color:#b4231b;border-radius:12px;padding:12px 14px;font-size:14px;margin-top:4px}.g-err.g-limit{background:#fff5e1;color:#6b4a00;border:1px solid #f1d9a6}\
  .g-link{all:unset;cursor:pointer;color:#1f2d2b;font-weight:600;text-decoration:underline;font-size:14px;display:inline-block;margin-top:10px}\
  .g-tips{background:#f7f9f8;border:1px solid #e7ecea;border-radius:12px;padding:10px 12px;margin:0 0 12px}\
  .g-tips-t{font-size:12px;font-weight:700;color:#1f2d2b;margin-bottom:8px;letter-spacing:.01em}\
  .g-tips-g{display:grid;grid-template-columns:1fr 1fr;gap:8px 10px}\
  .g-ex{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:0 0 12px}\
  .g-ex figure{margin:0}\
  .g-ex img{width:100%;aspect-ratio:1;object-fit:cover;border-radius:10px;display:block;background:#f1ece4}\
  .g-ex figcaption{font-size:11.5px;line-height:1.3;margin-top:5px;color:#4a5351}\
  .g-ex figcaption.ok{color:#2c6e49}\
  .g-ex figcaption.no{color:#b4231b}\
  .g-ask{font-size:12.5px;line-height:1.45;color:#1f2d2b;background:#f3f6f5;border-radius:10px;\
    padding:9px 11px;margin:0 0 12px}\
  .g-tip{display:flex;gap:7px;align-items:flex-start;font-size:12px;line-height:1.35;color:#4a5351}\
  .g-tip svg{flex:0 0 auto;width:26px;height:26px;margin-top:-1px}\
  .g-tip.no{color:#8a5a55}\
  @media (max-width:360px){.g-tips-g{grid-template-columns:1fr}}'

  var el = document.createElement('div')
  el.innerHTML =
    '<style>' + CSS + '</style>' +
    '<div class="g-ov" part="overlay">' +
      '<div class="g-card">' +
        '<div class="g-hd"><h3>See it in your room</h3><button class="g-x" aria-label="Close">×</button></div>' +
        '<div class="g-bd">' +
          '<div class="g-prod"><img src="' + (product.image_url || '') + '" alt=""><div><div class="n"></div><div class="p"></div></div></div>' +
          '<button class="g-addlook">+ Add to Your Look</button>' +
          '<div class="g-step g-step-upload">' +

            '<div class="g-tips">' +
            // Item 19, 25 Oct. Four icon-and-text tips were the 'too much text before a photo
            // is chosen' Harsh flagged twice. Two real photos say it faster: both are ours, and
            // both are measured -- the Howrah living room (mean 147, rendered well) and the
            // terrace (98.2, rendered badly and passed every photometric threshold we had).
            '<div class="g-ex">' +
              '<figure><img src="https://txkxblempgconaeplqde.supabase.co/storage/v1/object/public/embed-public/guide/good_example.jpg" alt="an example photo of where a piece would go">' +
                '<figcaption class="ok">&#10003; the spot where it would go</figcaption></figure>' +
            '</div>' +
            '<div class="g-ask"></div>' +
          '<div class="g-pick-t" style="display:none">Choose a room</div>' +
          '<div class="g-rooms" style="display:none"></div>' +
          '<div class="g-drop">📷 Upload a photo of your room<br>' +
              '<span style="font-size:12px">tap to choose or take a photo</span></div>' +
            '<input class="g-file" type="file" accept="image/*" style="display:none">' +
            '<img class="g-prev" alt="your room">' +
            '<div class="g-roomnote" style="display:none"></div>' +
            '<div class="g-photowarn"></div>' +
            '<div class="g-samples-wrap"></div>' +
            '<button class="g-link g-phone" style="display:none">📱 Continue on your phone</button>' +
            '<div class="g-hand" style="display:none"></div>' +
            '<button class="g-cta" disabled>Generate</button>' +
            '<div class="g-cnote"></div>' +
          '</div>' +
          // 2 Nov: `.g-step-upload` was NEVER CLOSED. The block opens 8 <div>s and closes 7, so
          // the one '</div>' above closes `.g-tips` and the parser then nests g-step-load,
          // g-step-res and g-step-err INSIDE g-step-upload. show('res') sets upload to
          // display:none -- which took the result down with it. On the live demo a shopper
          // ticked consent, uploaded, pressed Generate, and the panel collapsed to its header:
          // no spinner, no render, no quote, and no error either. Verified in the PRISTINE DOM
          // with no interaction: .g-bd had three children instead of six.
          '</div>' +
          '<div class="g-step g-step-load" style="display:none"><div class="g-spin"><div class="g-dot"></div><div class="g-loadmsg">Staging your room… this usually takes about a minute</div></div></div>' +
          '<div class="g-step g-step-res" style="display:none">' +
            '<div class="g-res"><img alt="your room with the product"></div>' +
            '<div class="g-note" style="display:none"></div>' +
            '<div class="g-quote"></div>' +
            '<div class="g-vars" style="display:none"></div>' +
            '<div class="g-actions"><a class="g-buy" target="_blank" rel="noopener">Buy now</a><button class="g-wa">Share on WhatsApp</button>' +
              '<a class="g-dl" download>Download</a></div>' +
            '<button class="g-link g-again">↻ Try another room</button>' +
          '</div>' +
          '<div class="g-step g-step-place" style="display:none"><div class="g-place"></div></div>' +
          '<div class="g-step g-step-err" style="display:none"><div class="g-err"></div><button class="g-cta g-retry">Try again</button></div>' +
          '<div class="g-muted">Powered by <a href="https://gruha-decor-studio.vercel.app" target="_blank" rel="noopener">Gruha</a></div>' +
        '</div>' +
      '</div>' +
    '</div>'
  root.appendChild(el)

  var $ = function (s) { return root.querySelector(s) }
  $('.g-prod .n').textContent = product.name
  $('.g-prod .p').textContent = money(product.price_inr)
  if (!product.image_url) $('.g-prod img').style.display = 'none'

  // trigger button
  var btn = document.createElement('button')
  btn.className = 'g-btn'
  // Inline styles so the trigger looks right even when mounted into the brand's LIGHT DOM
  // (the shadow-root <style> only reaches the panel, which lives inside the shadow tree).
  btn.style.cssText = 'all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:8px;' +
    'background:#1f2d2b;color:#fff;font-weight:600;font-size:14px;line-height:1;padding:12px 18px;' +
    'border-radius:999px;box-shadow:0 6px 20px rgba(0,0,0,.18);' +
    'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif'
  btn.addEventListener('mouseenter', function () { btn.style.background = '#2a3d3a' })
  btn.addEventListener('mouseleave', function () { btn.style.background = '#1f2d2b' })
  btn.innerHTML = '<span>🛋️</span><span>' + cfg.label + '</span>'
  if (!hasProduct) {
    // Non-product page: this script is here only so the "Your Look" pill follows the shopper.
  } else if (cfg.mount && document.querySelector(cfg.mount)) {
    document.querySelector(cfg.mount).appendChild(btn)
  } else {
    var fl = document.createElement('div'); fl.className = 'g-float'; fl.appendChild(btn); root.appendChild(fl)
    // The trigger is now bottom-RIGHT and so is the Your Look pill, so the pill has to stack above
    // it. A global flag rather than a DOM query because either script instance may mount first:
    // the one that floats a trigger is not necessarily the one that mounts the pill.
    window.__gruhaFloatingTrigger = true
  }

  paintNote($('.g-cnote'), 'Generate')
  var ov = $('.g-ov'), fileInput = $('.g-file'), prev = $('.g-prev'), genBtn = $('.g-cta')
  // One line, chosen by the product's class. Replaces guidance we were only giving as a refusal.
  var ASK = {
    largepiece:  'Photograph the wall where you\'d put it — stand back far enough to see the floor meet the wall.',
    replaceable: 'Photograph the piece you\'d be replacing, with the room around it.',
    small:       'Photograph the table or shelf where it would sit.',
    textile:     /curtain|drape|sheer/i.test(product.name) ? 'Photograph the window you\'d hang it at, with a bit of wall around it.'
               : /bed\s*sheet|bedsheet|bedding|pillow|duvet|quilt/i.test(product.name) ? 'Photograph the bed you\'d dress, from the foot or the side.'
               : 'Photograph the floor where it would lie, with the furniture around it.',
  }
  // v17: a rug (data-product-class="rug" with data-rug-sizes) is PLACED on the floor in the browser -- no AI render,
  // no credits, and the photo never leaves the device.
  var RUG = hasProduct && product.klass === 'rug'
  var TIPS_OFF = RUG || product.klass === 'textile'   // v16: curtains/bedding/rugs skip the photo tips
  if (TIPS_OFF) { var exEl = $('.g-ex'); if (exEl) exEl.style.display = 'none' }
  var askEl = $('.g-ask')
  if (askEl) {
    var line = ASK[product.klass] || ASK.largepiece
    if (hasProduct && !TIPS_OFF) askEl.textContent = line; else askEl.style.display = 'none'
  }
  var roomDataUrl = null
  function show(step) {
    ;['upload', 'load', 'res', 'err', 'place'].forEach(function (s) {
      $('.g-step-' + s).style.display = s === step ? 'block' : 'none'
    })
    $('.g-card').classList.toggle('g-wide', step === 'place')
  }
  // White-label is a per-brand paid switch, so the widget asks the server (the brand cannot
  // simply strip the badge from the snippet). Fails open = badge stays.
  var brandCfgPromise = null
  function brandConfig () {
    if (!brandCfgPromise) {
      try {
        brandCfgPromise = fetch(cfg.endpoint + '?config=1&key=' + encodeURIComponent(cfg.key))
          .then(function (r) { return r.json() }).catch(function () { return {} })
      } catch (e) { brandCfgPromise = Promise.resolve({}) }
    }
    return brandCfgPromise
  }
  // Hide the badge in whichever shadow root we're given. Fails open: badge stays.
  function applyBrandConfigTo (sel) {
    brandConfig().then(function (c) {
      if (c && c.white_label) { var m = sel('.g-muted'); if (m) m.style.display = 'none' }
    })
  }
  function applyBrandConfig () { applyBrandConfigTo($) }
  function open() {
    ov.classList.add('open'); show('upload'); applyBrandConfig()
    try { updateConsent() } catch (e) {}
    track('open')
    if (isDesktop() && !RUG) $('.g-phone').style.display = 'inline-block'
    if (RUG) rugOpen()
  }
  function close() { ov.classList.remove('open') }
  btn.addEventListener('click', open)
  $('.g-x').addEventListener('click', close)
  ov.addEventListener('click', function (e) { if (e.target === ov) close() })
  $('.g-drop').addEventListener('click', function () { fileInput.click() })
  $('.g-again').addEventListener('click', function () { roomDataUrl = null; roomKeyPicked = null; sampleUsed = null; roomNote(''); roomChosen(false); genBtn.setAttribute('disabled', ''); prev.style.display = 'none'; show('upload') })
  $('.g-retry').addEventListener('click', function () { show('upload') })

  // v16: no checkbox. consentCb stays as a shim so the old checks read 'given'; consentAt is set
  // only when the shopper actually chooses a photo or a saved room.
  var consentCb = { checked: true }, dropEl = $('.g-drop'), consentAt = null, roomKeyPicked = null, sampleUsed = null
  var photoWarnings = []          // warnings on the CURRENT upload
  var photoAck = false            // the shopper chose to use a photo we warned about
  function updateGen () {
    var warned = photoWarnings.length > 0 && !photoAck
    if ((roomDataUrl || roomKeyPicked) && !warned) genBtn.removeAttribute('disabled')
    else genBtn.setAttribute('disabled', '')
  }

  // Render the warnings, if any, with a way past them. Fails OPEN: any error here leaves the
  // upload exactly as it was before the gate existed.
  function showPhotoWarnings (sel, onAck) {
    try {
      var box = $(sel)
      if (!box) return
      if (!photoWarnings.length) { box.style.display = 'none'; box.innerHTML = ''; return }
      box.innerHTML = '<b>This photo may not give a good preview</b><ul>' +
        photoWarnings.map(function (w) { return '<li>' + w + '</li>' }).join('') +
        '</ul><button class="g-anyway" type="button">Use this photo anyway</button>'
      box.style.display = 'block'
      var btn = box.querySelector('.g-anyway')
      if (btn) btn.addEventListener('click', function () {
        photoAck = true
        box.innerHTML = '<b>Using this photo.</b> If the preview disappoints, try a brighter, steadier shot.'
        onAck()
      })
    } catch (e) { photoWarnings = []; photoAck = true; onAck() }
  }
  // DPDP: consent is an affirmative action taken BEFORE we take the photo, so it gates the
  // picker itself. Unticked by default — never pre-tick this.
  // v16: saved rooms show as soon as the panel opens -- a row of your rooms ('Last used' first and
  // preselected) plus a '+ New photo' tile. Picking one is the consent action, like an upload.
  function updateConsent () {
    if (RUG) return                                     // rugs never ask the server for saved rooms
    paintRooms($('.g-rooms'), function (r, auto) {
      roomKeyPicked = r.key; roomDataUrl = null; sampleUsed = null
      prev.src = r.url; prev.style.display = 'block'
      roomNote(auto ? 'Your last room is selected. Tap Generate, or choose another above.' : '')
      roomChosen(true)
      updateGen()
    }, function () { return !roomDataUrl && !roomKeyPicked && !sampleUsed },
    function () { fileInput.click() }, $)
    updateGen()
  }
  if (SAMPLE_ON) {
    var sw = $('.g-samples-wrap')
    sw.innerHTML = '<button class="g-link g-sample-open" type="button">No photo handy? Try a sample room</button>' +
      '<div class="g-samples" style="display:none"><div class="g-rooms-t">Pick a sample room (no photo of yours is used)</div><div class="g-rooms-s">' +
      '<img data-s="living" src="' + SAMPLE_BASE + 'living_thumb.jpg" alt="sample living room">' +
      '<img data-s="bedroom" src="' + SAMPLE_BASE + 'bedroom_thumb.jpg" alt="sample bedroom"></div></div>'
    sw.querySelector('.g-sample-open').addEventListener('click', function () {
      var b = sw.querySelector('.g-samples'); b.style.display = b.style.display === 'none' ? 'block' : 'none'
    })
    Array.prototype.forEach.call(sw.querySelectorAll('.g-samples img'), function (im) {
      im.addEventListener('click', function () {
        var which = im.getAttribute('data-s')
        Array.prototype.forEach.call(root.querySelectorAll('.g-samples img, .g-rooms img'), function (x) { x.classList.remove('sel') })
        im.classList.add('sel')
        fetch(SAMPLE_BASE + which + '.jpg').then(function (r) { return r.blob() }).then(function (b) {
          var fr = new FileReader()
          fr.onload = function () {
            roomDataUrl = fr.result; roomKeyPicked = null; photoMeta = null; sampleUsed = which
            photoWarnings = []; photoAck = false
            prev.src = roomDataUrl; prev.style.display = 'block'
            roomNote('Sample room selected. Tap Generate.'); roomChosen(true); track('sample'); updateGen()
          }
          fr.readAsDataURL(b)
        }).catch(function () { roomNote('Could not load the sample room. Please try again.') })
      })
    })
  }
  function roomNote (t) { var n = $('.g-roomnote'); if (n) { n.textContent = t; n.style.display = t ? 'block' : 'none' } }
  // Once a room is chosen the photo tips are noise: fold them and bring Generate into view.
  function roomChosen (on) {
    var hide = on || TIPS_OFF
    ;['.g-ex', '.g-ask'].forEach(function (sel) {
      var e = $(sel); if (!e) return
      e.style.display = (hide || (sel === '.g-ask' && !hasProduct)) ? 'none' : ''
    })
    if (on) setTimeout(function () { try { genBtn.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) } catch (e) {} }, 60)
  }

  var photoMeta = null
  // Prepare the upload in the browser: measure quality on the ORIGINAL pixels (faithful, and it
  // keeps heavy decoding off the edge function), then downscale so the payload — and the stored
  // copy — land in the 200-400 KB band. Also cuts what we send to Gemini.
  // ---- upload gate -------------------------------------------------------------------
  // Refuse to spend a render on a photo that cannot produce a good one. WARNS, never blocks:
  // the shopper may know something we do not, so every warning has a way past it.
  //
  // CALIBRATED AGAINST REAL FILES, and the thresholds are deliberately low. Measured means of
  // rooms that rendered WELL: 80, 91, 104, 147, 149, 153, 156. The client's night-terrace photo
  // that rendered BADLY measures 98 — INSIDE that range, and so do its p5, median, dark share
  // and dynamic range. No exposure statistic separates it from a good room, so this gate is a
  // floor for genuinely unusable photos, not a quality oracle. It will not catch a terrace at
  // night, and tuning it until it does would false-warn on rooms we know work.
  //   dark      < 72   below every known-good room (lowest was 80)
  //   blurry    < 120  the empty-flat photo that rendered well measures 245
  //   small     < 800  px on the short edge
  //   blown     > 15%  highest observed on a good room was 3.4%
  function assessPhoto (m) {
    var out = []
    if (!m) return out
    if (m.brightness !== null && m.brightness < 72) out.push(
      'This room looks quite dark. A photo taken in daylight, or with the lights on, gives a much better result.')
    if (m.sharpness !== null && m.sharpness < 120) out.push(
      'This photo looks a little soft. Hold the phone steady and try again.')
    if (m.w && m.h && Math.min(m.w, m.h) < 800) out.push(
      'This photo is low resolution. A photo straight from your camera works best.')
    if (m.blown !== undefined && m.blown > 15) out.push(
      'The window is washing out the shot. Try standing with the window behind you.')
    return out
  }

  function prepPhoto (file, cb) {
    var fr = new FileReader()
    fr.onload = function () {
      var img = new Image()
      img.onload = function () {
        var ow = img.naturalWidth, oh = img.naturalHeight
        var m = { w: ow, h: oh, bytes: file.size, brightness: null, sharpness: null }
        try {
          // small grayscale sample of the original
          var S = 192, sc = Math.min(S / ow, S / oh, 1)
          var mw = Math.max(8, Math.round(ow * sc)), mh = Math.max(8, Math.round(oh * sc))
          var mc = document.createElement('canvas'); mc.width = mw; mc.height = mh
          var mx = mc.getContext('2d'); mx.drawImage(img, 0, 0, mw, mh)
          var d = mx.getImageData(0, 0, mw, mh).data
          var g = new Float32Array(mw * mh), sum = 0
          for (var i = 0, q = 0; i < d.length; i += 4, q++) {
            var y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
            g[q] = y; sum += y
          }
          m.brightness = Math.round((sum / g.length) * 10) / 10          // 0..255 mean luma
          var lsum = 0, lsq = 0, n = 0                                    // variance of Laplacian
          for (var yy = 1; yy < mh - 1; yy++) {
            for (var xx = 1; xx < mw - 1; xx++) {
              var k = yy * mw + xx
              var L = 4 * g[k] - g[k - 1] - g[k + 1] - g[k - mw] - g[k + mw]
              lsum += L; lsq += L * L; n++
            }
          }
          if (n) { var mu = lsum / n; m.sharpness = Math.round(((lsq / n) - mu * mu) * 10) / 10 }
          var blown = 0
          for (var bq = 0; bq < g.length; bq++) if (g[bq] > 250) blown++
          m.blown = Math.round((1000 * blown) / g.length) / 10          // % of pixels near-clipped
        } catch (e) { /* metrics are best-effort; never block the upload */ }
        var MAX = 1440, s2 = Math.min(MAX / ow, MAX / oh, 1)
        var c = document.createElement('canvas')
        c.width = Math.max(1, Math.round(ow * s2)); c.height = Math.max(1, Math.round(oh * s2))
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
        var out
        // B2, 26 Oct. A phone photo is ALREADY a JPEG, so this is a SECOND encode on every real
        // upload — not a fixture artifact. Measured on the checklist's walls step, which has to
        // enumerate the walls in the room before anything can be placed against one:
        //     two encodes @0.82  ->  free wall found 0/4   (it sees 2 walls, not 3)
        //     two encodes @0.92  ->  free wall found 4/4
        //     two encodes @0.95  ->  free wall found 4/4   (+30% bytes over 0.92, no better)
        // 0.82 was quietly costing us the one wall the product needed. 195 KB -> 297 KB buys it
        // back. If the photo is already small enough, skip the round-trip entirely.
        var noResize = s2 === 1
        try {
          out = (noResize && file.size <= 2 * 1024 * 1024 && /jpe?g/i.test(file.type))
            ? fr.result                                   // already fine: send the original bytes
            : c.toDataURL('image/jpeg', 0.92)
        } catch (e) { out = fr.result }
        cb(out, m)
      }
      img.onerror = function () { cb(fr.result, null) }
      img.src = fr.result
    }
    fr.readAsDataURL(file)
  }

  fileInput.addEventListener('change', function () {
    var f = fileInput.files && fileInput.files[0]; if (!f) return
    track('photo')
    if (RUG) return rugPhoto(f)
    prepPhoto(f, function (dataUrl, meta) {
      roomDataUrl = dataUrl; photoMeta = meta; roomKeyPicked = null; sampleUsed = null   // a fresh upload wins
      roomNote(''); roomChosen(true)
      Array.prototype.forEach.call(root.querySelectorAll('.g-rooms img, .g-samples img'), function (x) { x.classList.remove('sel') })
      prev.src = dataUrl; prev.style.display = 'block'
      photoWarnings = assessPhoto(meta); photoAck = false
      showPhotoWarnings('.g-photowarn', updateGen)
      updateGen()
    })
  })

  // One render call, reused by Generate AND by a variant swap. A variant re-render runs against
  // the SAME room, so the shopper never leaves the view or re-uploads; it is a normal render and
  // meters as one.
  var inFlight = false
  var loadTimer = null
  var LOAD_1 = 'Staging your room… this usually takes about a minute'
  var LOAD_2 = 'Still working — this one is taking longer than usual.'
  function loadMsg (t) { var e = $('.g-loadmsg'); if (e) e.textContent = t }
  function postRender (prod) {
    show('load')
    loadMsg(LOAD_1)
    clearTimeout(loadTimer)
    loadTimer = setTimeout(function () { loadMsg(LOAD_2) }, 80000)
    var headers = { 'Content-Type': 'application/json' }
    if (cfg.apikey) { headers['apikey'] = cfg.apikey; headers['Authorization'] = 'Bearer ' + cfg.apikey }
    return fetch(cfg.endpoint, {
      method: 'POST', headers: headers,
      body: JSON.stringify({
        key: cfg.key, product: prod,
        roomImage: roomKeyPicked ? null : roomDataUrl,
        roomKey: roomKeyPicked || null,
        consent: sampleUsed ? { version: 'sample-room:' + sampleUsed, at: new Date().toISOString() }
                            : { version: consentVersion(), at: consentAt },
        deviceId: deviceId(),
        photo: roomKeyPicked ? null : photoMeta,   // metrics describe a NEW upload only
        currency: CURRENCY,
      }),
    })
      .then(readJson)
      .then(function (res) {
        clearTimeout(loadTimer)
        if (!res.ok || !res.j.renderDataUrl) {
          var er = new Error((res.j && res.j.error) || MSG_TEMP)
          er.srv = true
          er.limit = !!(res.j && res.j.limit_reached)   // 1 Dec: a daily limit is a notice, not an error
          throw er
        }
        inFlight = false
        renderResult(res.j, prod)
      })
      .catch(function (e) {
        clearTimeout(loadTimer); inFlight = false
        var box = $('.g-err'), lim = !!(e && e.limit)
        box.classList.toggle('g-limit', lim)
        box.textContent = ''
        if (lim) { var h = document.createElement('b'); h.textContent = 'Daily limit reached'; box.appendChild(h); box.appendChild(document.createElement('br')) }
        box.appendChild(document.createTextNode(lim ? (e.message || '') : shopperMsg(e)))
        $('.g-retry').style.display = lim ? 'none' : ''
        show('err')
      })
  }

  // A rapid double-tap must never buy two renders. Observed behaviour was already one render per
  // double-tap, but nothing in the code guaranteed it: show('load') merely hides the button, which
  // is a layout accident rather than a lock. inFlight is the actual guarantee, and both the success
  // and failure paths clear it so a failed render can still be retried.
  genBtn.addEventListener('click', function () {
    if (inFlight) return
    if (RUG) return rugPlace()
    if (!roomDataUrl && !roomKeyPicked) return
    consentAt = new Date().toISOString()              // v16: the Generate tap IS the consent action
    inFlight = true
    genBtn.setAttribute('disabled', '')
    roomsCache = null                                  // a new render adds a room; refresh next time
    postRender(product)
  })

  $('.g-phone').addEventListener('click', function () {
    startHandoff({ key: cfg.key, currency: CURRENCY, items: [product] }, $, function (imgUrl) {
      $('.g-res img').src = imgUrl
      wireDownload($('.g-dl'), imgUrl, product.name)
      $('.g-quote').innerHTML = '<div class="g-row"><span>' + product.name + ' × 1</span><span>' +
        money(product.price_inr) + '</span></div><div class="g-tot"><span>Total</span><span>' +
        money(product.price_inr) + '</span></div>'
      var buy = $('.g-buy')
      if (product.buy_link) { buy.href = product.buy_link; buy.style.display = '' } else { buy.style.display = 'none' }
      $('.g-vars').style.display = 'none'
      tagCart([product.name])
      show('res')
    })
  })


  // ---------------------------------------------------------------- v17: rugs, placed in the browser
  var rugMod = null, rugRoom = null, rugUi = null, rugTex = null, rugSizes = []
  if (RUG) {
    try { rugSizes = JSON.parse(script.getAttribute('data-rug-sizes') || '[]') } catch (e) {}
    rugSizes = rugSizes.filter(function (s) { return s && s.l_cm > 0 && s.w_cm > 0 }).map(function (s) {
      return { label: String(s.label || (s.w_cm + ' × ' + s.l_cm + ' cm')), l: Math.max(s.l_cm, s.w_cm) / 100, w: Math.min(s.l_cm, s.w_cm) / 100, price: s.price } })
    if (!rugSizes.length) rugSizes = [{ label: '5 × 8 ft', l: 2.44, w: 1.52 }]
    $('.g-addlook').style.display = 'none'; $('.g-cnote').style.display = 'none'
    genBtn.textContent = 'Place it in my room'
    var keep = document.createElement('div'); keep.className = 'g-keep'
    keep.textContent = 'Your photo stays on this device. Nothing is uploaded.'
    genBtn.parentNode.insertBefore(keep, genBtn.nextSibling)
  }
  function rugEngine () {
    if (!rugMod) { rugMod = import(BASE + 'engine/place.js').then(function (m) { m.preload(); return m }); rugMod.catch(function () { rugMod = null }) }
    return rugMod
  }
  // The room is kept in this tab only (sessionStorage), so the next rug needs no second upload.
  function rugStore () { try { sessionStorage.setItem('gruha_rug_room', JSON.stringify(rugRoom)) } catch (e) { try { sessionStorage.removeItem('gruha_rug_room') } catch (x) {} } }
  function rugShow (note) {
    roomDataUrl = rugRoom.url; prev.src = rugRoom.url; prev.style.display = 'block'
    dropEl.innerHTML = '📷 Use a different photo'; dropEl.style.padding = '12px'
    roomNote(note || ''); updateGen(); rugEngine()
  }
  function rugOpen () {
    if (rugRoom) return
    try { rugRoom = JSON.parse(sessionStorage.getItem('gruha_rug_room') || 'null') } catch (e) {}
    if (rugRoom && rugRoom.url) rugShow('Your last room is ready.'); else rugRoom = null
  }
  function rugPhoto (f) {
    var fr = new FileReader()
    fr.onload = function () {
      rugEngine().then(function (m) {
        var lens = m.lensFromExif(fr.result)
        prepPhoto(f, function (dataUrl) {
          rugRoom = { url: dataUrl, lens: lens, scale: null }; photoWarnings = []; rugStore(); rugShow()
          try { genBtn.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) } catch (e) {}
        })
      }).catch(rugFail)
    }
    fr.readAsArrayBuffer(f)
  }
  function rugFail (e) { inFlight = false; try { console.warn('[Gruha] place it:', e && e.message) } catch (x) {} ; $('.g-err').textContent = 'We couldn’t place the rug just now. Please try again.'; $('.g-retry').style.display = ''; show('err') }
  function rugPlace () {
    if (!rugRoom) return
    inFlight = true; show('load')
    var lm = $('.g-loadmsg'); lm.innerHTML = '<span></span><div class="g-bar"><i></i></div>'
    var tx = lm.querySelector('span'), bar = lm.querySelector('.g-bar'); tx.textContent = 'Finding the floor in your photo…'; bar.style.display = 'none'
    var small = !isDesktop(), M
    rugEngine().then(function (m) {
      M = m
      if (!rugTex) {
        var c = (script.getAttribute('data-rug-corners') || '').split(';').map(function (p) { return p.split(',').map(Number) }).filter(function (p) { return p.length === 2 && p[0] >= 0 && p[1] >= 0 })
        rugTex = m.loadImage(script.getAttribute('data-rug-image') || product.image_url, true).then(function (i) { return m.makeTexture(i, c.length === 4 ? c : null) }); rugTex.catch(function () { rugTex = null })
      }
      return m.loadImage(rugRoom.url)
    }).then(function (img) {
      return Promise.all([rugTex, M.readRoom(img, rugRoom.lens, small, function (pct) {
        bar.style.display = pct < 100 ? '' : 'none'; bar.firstChild.style.width = pct + '%'
        tx.textContent = pct < 100 ? 'Getting the room tool ready: ' + Math.round(pct || 0) + '%. This happens only the first time.' : 'Finding the floor in your photo…'
      })])
    }).then(function (r) {
      if (!r[1].room.ok) {
        inFlight = false; show('upload')
        roomNote('We couldn’t find the floor in this photo. Try one that shows more of the floor and a wall.'); return
      }
      show('place')
      var box = $('.g-place'); box.innerHTML = '<div class="g-pl"></div><div class="g-quote"></div><div class="g-actions"><a class="g-buy" target="_blank" rel="noopener">Buy now</a><button class="g-wa" type="button">Share on WhatsApp</button><a class="g-dl" href="#">Download</a></div><button class="g-link g-other" type="button">↻ Try another room</button><div class="g-keep">Your photo stays on this device. Nothing is uploaded.</div>'
      var priceOf = function (s) { return s.price != null ? s.price : product.price_inr }, now = rugSizes[0], chosen = [now]
      var quote = box.querySelector('.g-quote'), act = box.querySelector('.g-actions'), buy = box.querySelector('.g-buy')
      if (product.buy_link) buy.href = product.buy_link; else buy.style.display = 'none'
      buy.addEventListener('click', function () { track('buy') })
      box.querySelector('.g-other').addEventListener('click', function () { rugRoom = null; roomDataUrl = null; prev.style.display = 'none'; roomNote(''); updateGen(); show('upload'); fileInput.value = '' })
      var file = function () { return rugUi.toBlob().then(function (b) { return new File([b], 'gruha-rug-in-my-room.jpg', { type: 'image/jpeg' }) }) }
      box.querySelector('.g-dl').addEventListener('click', function (e) {
        e.preventDefault(); file().then(function (f) { var a = document.createElement('a'), u = URL.createObjectURL(f); a.href = u; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u) }, 10000) })
      })
      box.querySelector('.g-wa').addEventListener('click', function () {
        track('share')
        var msg = 'Check out the ' + product.name + ' (' + chosen.map(function (c) { return c.label }).join(' + ') + ') in my room, ' + money(chosen.reduce(function (n, c) { return n + (Number(priceOf(c)) || 0) }, 0)) + (product.buy_link ? '  ' + product.buy_link : '')
        var fb = function () { window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank') }
        file().then(function (f) { if (navigator.canShare && navigator.canShare({ files: [f] })) navigator.share({ files: [f], text: msg }).catch(function (e) { if (!e || e.name !== 'AbortError') fb() }); else fb() }).catch(fb)
      })
      return M.mount({
        el: box.querySelector('.g-pl'), roomUrl: rugRoom.url, tex: r[0], sizes: rugSizes, room: r[1].room, mask: r[1].mask, scale: rugRoom.scale, small: small,
        onSize: function (s, i, all) {
          now = s; chosen = all && all.length ? all : [s]; quote.innerHTML = ''; var many = chosen.length > 1, sum = 0
          var row = function (cls, a, b) { var d = document.createElement('div'); d.className = cls; if (!many) d.style.cssText = 'border:0;margin:0;padding:0;gap:12px'; d.innerHTML = '<span></span><span></span>'; d.firstChild.textContent = a; d.lastChild.textContent = b; quote.appendChild(d) }
          chosen.forEach(function (c) { sum += Number(priceOf(c)) || 0; row(many ? 'g-row' : 'g-tot', product.name + ', ' + c.label, priceOf(c) ? money(priceOf(c)) : '') })
          if (many) row('g-tot', 'Total', sum ? money(sum) : '')
        },
        onScale: function (v) { rugRoom.scale = v; rugStore() },
        onMode: function (on) { act.style.display = quote.style.display = on ? 'none' : '' },
      }).then(function (ui) { rugUi = ui; inFlight = false; tagCart([product.name]); if (host.__gruha) host.__gruha.place = ui })
    }).catch(rugFail)
  }

  var lastRenderUrl = null

  // The result can be a data: URL (normal render) or a cross-origin signed R2 URL (phone
  // hand-off). Browsers IGNORE the download attribute on a cross-origin href and navigate
  // instead, so that case is fetched to a blob first. The shopper is on the brand's own site,
  // not in a sandboxed frame, so a plain anchor is all this needs.
  // Takes the anchor rather than finding it, because the LOOK panel is a different shadow root
  // and used to have no Download button at all -- Flow A had Buy/Share/Download while a look only
  // ever offered Share, which is what the client hit.
  function wireDownload(a, url, prodName) {
    if (!a) return
    var safe = String(prodName || 'room').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48)
    var name = 'gruha-' + (safe || 'room') + '.jpg'
    a.setAttribute('download', name)
    a.href = url || '#'
    a.style.display = url ? '' : 'none'
    a.onclick = function (e) {
      if (!url || url.indexOf('data:') === 0) return           // same-origin data URL: let it through
      e.preventDefault()
      fetch(url).then(function (r) { return r.blob() }).then(function (b) {
        var o = URL.createObjectURL(b), t = document.createElement('a')
        t.href = o; t.download = name; document.body.appendChild(t); t.click()
        document.body.removeChild(t); setTimeout(function () { URL.revokeObjectURL(o) }, 10000)
      }).catch(function () { window.open(url, '_blank', 'noopener') })
    }
  }
  function renderResult(j, shown) {
    lastRenderUrl = j.renderDataUrl
    $('.g-res img').src = j.renderDataUrl
    // 16 Nov render-and-explain: the server may attach a short note about how it placed the
    // piece. Shown UNDER the result as a calm tip, never as an error; textContent, never HTML.
    var noteEl = $('.g-note')
    if (noteEl) { if (j.note) { noteEl.textContent = j.note; noteEl.style.display = '' } else { noteEl.textContent = ''; noteEl.style.display = 'none' } }
    wireDownload($('.g-dl'), j.renderDataUrl, (shown && shown.name) || product.name)
    var q = j.quote || { items: [], total_inr: product.price_inr }
    var html = ''
    ;(q.items || []).forEach(function (it) {
      html += '<div class="g-row"><span>' + it.name + ' × ' + it.qty + '</span><span>' + money(it.line_inr) + '</span></div>'
    })
    html += '<div class="g-tot"><span>Total</span><span>' + money(q.total_inr) + '</span></div>'
    $('.g-quote').innerHTML = html
    var buy = $('.g-buy')
    if (j.buy_link) { buy.href = j.buy_link; buy.style.display = '' } else { buy.style.display = 'none' }
    paintVariants(shown || product)
    tagCart([(shown && shown.name) || product.name])
    show('res')
  }

  // Colour / finish switcher. Each chip re-renders the same room against that variant's own
  // reference image. We deliberately do NOT offer 360° rotation: that needs a real 3D model,
  // which a 2D image model cannot fake.
  function paintVariants (shown) {
    var box = $('.g-vars'), vs = product.variants || []
    // Only worth showing if the variants actually LOOK different. Many catalogues (Shopify's own
    // sample data included) reuse one image for every variant — chips that all re-render the same
    // reference would just be dead buttons.
    var distinct = {}; vs.forEach(function (v) { if (v && v.image_url) distinct[v.image_url] = 1 })
    if (vs.length < 2 || Object.keys(distinct).length < 2) { box.style.display = 'none'; return }
    var activeImg = (shown && shown.image_url) || product.image_url
    box.style.display = 'block'
    box.innerHTML = '<div class="g-rooms-t">try another finish</div>' + vs.map(function (v, i) {
      return '<button class="g-chip g-var' + (v.image_url === activeImg ? ' on' : '') +
        '" data-i="' + i + '">' + v.label + '</button>' }).join('')
    Array.prototype.forEach.call(box.querySelectorAll('.g-var'), function (b) {
      b.addEventListener('click', function () {
        var v = vs[Number(b.getAttribute('data-i'))]
        if (!v || v.image_url === activeImg) return
        postRender({
          name: product.name,
          price_inr: (v.price_inr != null ? v.price_inr : product.price_inr),
          image_url: v.image_url,
          buy_link: v.buy_link || product.buy_link,
          dims: product.dims || '',
          product_id: product.product_id || null,
          variant: v.label,
        })
      })
    })
  }

  // ---------------------------------------------------------------- Desktop -> phone hand-off
  // A desktop shopper has no camera pointing at their room. We open a short-lived session, show
  // a QR, and poll it; the phone shoots the room, renders, and writes the result back here.
  var HANDOFF_URL = script.getAttribute('data-handoff') ||
    'https://harshgarg95.github.io/gruha-embed-demo/handoff.html'
  function isDesktop () {
    try { return !window.matchMedia('(pointer: coarse)').matches } catch (e) { return true }
  }
  function loadQrLib () {
    if (window.qrcode) return Promise.resolve(window.qrcode)
    return new Promise(function (res, rej) {
      var sc = document.createElement('script')
      sc.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js'
      sc.onload = function () { res(window.qrcode) }
      sc.onerror = rej
      document.head.appendChild(sc)
    })
  }
  function startHandoff (payload, sel, onResult) {
    var box = sel('.g-hand')
    box.style.display = 'block'
    box.innerHTML = '<div class="g-hand-s">starting…</div>'
    fetch(cfg.endpoint + '?session=new', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: cfg.key, payload: payload }),
    })
      .then(function (r) { return r.json() })
      .then(function (se) {
        if (!se || !se.id) throw new Error((se && se.error) || 'Could not start')
        var url = HANDOFF_URL + '?s=' + encodeURIComponent(se.id) + '&t=' + encodeURIComponent(se.token)
        return loadQrLib().then(function (qr) {
          var q = qr(0, 'M'); q.addData(url); q.make()
          box.innerHTML = '<div class="g-rooms-t">scan to use your phone\'s camera</div>' +
            '<div class="g-qr">' + q.createSvgTag({ cellSize: 4, margin: 1, scalable: true }) + '</div>' +
            '<div class="g-hand-s">Waiting for your phone…</div>'
          // Poll for the full life of the session (30 min server-side), measured on the wall
          // clock -- a try counter lies when the tab is backgrounded and timers get throttled,
          // which is exactly what happens while the shopper is looking at their phone. Tight
          // while they are likely mid-shot, slower after, so a long wait stays cheap.
          var startedAt = Date.now()
          var SESSION_MS = 30 * 60 * 1000
          function handEnd (msg) {
            box.innerHTML = '<div class="g-hand-s">' + msg + '</div>' +
              '<button class="g-chip g-hand-retry" type="button" style="margin-top:8px">Show a new code</button>'
            var again = box.querySelector('.g-hand-retry')
            if (again) again.addEventListener('click', function () { startHandoff(payload, sel, onResult) })
          }
          ;(function tick () {
            var waited = Date.now() - startedAt
            if (waited > SESSION_MS) return handEnd('That code has expired.')
            fetch(cfg.endpoint + '?session=' + encodeURIComponent(se.id) + '&t=' + encodeURIComponent(se.token))
              .then(function (r) {
                if (r.status === 410) { handEnd('That code has expired.'); return null }
                return r.json()
              })
              .then(function (j) {
                if (!j) return
                if (j.status === 'done' && j.result_url) { box.style.display = 'none'; onResult(j.result_url) }
                else setTimeout(tick, waited < 120000 ? 2000 : 5000)
              })
              .catch(function () { setTimeout(tick, 5000) })
          })()
        })
      })
      .catch(function () { box.innerHTML = '<div class="g-hand-s">' + MSG_TEMP + '</div>' })
  }

  // ---------------------------------------------------------------- Saved rooms
  // A shopper's saved rooms are just the input photos already archived from their past renders,
  // scoped server-side to this brand + this device. Nothing extra is stored, and when the
  // 90-day purge clears those images the list empties by itself.
  var roomsCache = null
  function fetchRooms () {
    if (roomsCache) return roomsCache
    var d = deviceId()
    if (!d) { roomsCache = Promise.resolve([]); return roomsCache }
    try {
      roomsCache = fetch(cfg.endpoint + '?rooms=1&key=' + encodeURIComponent(cfg.key) +
        '&device=' + encodeURIComponent(d))
        .then(function (r) { return r.json() })
        .then(function (j) { return (j && j.rooms) || [] })
        .catch(function () { return [] })
    } catch (e) { roomsCache = Promise.resolve([]) }
    return roomsCache
  }
  function paintRooms (box, onPick, shouldPreselect, onNew, sel) {
    fetchRooms().then(function (rooms) {
      var t = sel && box.parentNode && box.parentNode.querySelector('.g-pick-t')
      var drop = box.parentNode && box.parentNode.querySelector('.g-drop')
      if (!rooms.length) { box.style.display = 'none'; if (t) t.style.display = 'none'; if (drop) drop.style.display = ''; return }
      box.style.display = 'block'
      if (t) t.style.display = 'block'
      if (drop && onNew) drop.style.display = 'none'      // the '+ New photo' tile replaces the big box
      box.innerHTML = '<div class="g-rooms-s">' +
        (onNew ? '<div class="g-new" role="button" tabindex="0">+ New<br>photo</div>' : '') +
        rooms.map(function (r, i) {
          return '<div class="g-tile"><img data-i="' + i + '" src="' + r.url + '" alt="saved room">' +
            (i === 0 ? '<span>Last used</span>' : '') + '</div>'
        }).join('') +
        '</div>'
      var nt = box.querySelector('.g-new'); if (nt && onNew) nt.addEventListener('click', onNew)
      Array.prototype.forEach.call(box.querySelectorAll('img'), function (im) {
        im.addEventListener('click', function () {
          Array.prototype.forEach.call(box.querySelectorAll('img'), function (x) { x.classList.remove('sel') })
          im.classList.add('sel')
          onPick(rooms[Number(im.getAttribute('data-i'))], false)
        })
      })
      if (shouldPreselect && shouldPreselect()) {
        var first = box.querySelector('img'); if (first) first.classList.add('sel')
        onPick(rooms[0], true)
      }
    })
  }

  // ---------------------------------------------------------------- Your Look (multi-product)
  // The look lives in localStorage keyed by brand, so it accumulates as the shopper moves from
  // one product page to the next (the Shopify block only ever knows about the CURRENT product).
  var LOOK_KEY = 'gruha_look_' + cfg.key
  var HARD_CAP = 8                       // never hold more than this
  var CAP_EMPTY = 6, CAP_FURNISHED = 4   // soft caps from our own render testing
  function lookGet () { try { return JSON.parse(localStorage.getItem(LOOK_KEY) || '[]') } catch (e) { return [] } }
  function lookSet (a) {
    try { localStorage.setItem(LOOK_KEY, JSON.stringify(a.slice(0, HARD_CAP))) } catch (e) {}
    if (window.__gruhaLookRefresh) window.__gruhaLookRefresh()
  }
  function lookAdd (p) {
    var a = lookGet()
    if (a.some(function (x) { return x.image_url === p.image_url && x.name === p.name })) return 'dup'
    if (a.length >= HARD_CAP) return 'full'
    a.push({ name: p.name, price_inr: p.price_inr, image_url: p.image_url, buy_link: p.buy_link,
             product_id: p.product_id || null, variant: p.variant || null,
             klass: p.klass || '', dims: p.dims || '' })   // 1 Dec: a look item lost its class + size
    lookSet(a); return 'ok'
  }

  if (hasProduct) {
    var addBtn = $('.g-addlook')
    addBtn.addEventListener('click', function () {
      var r = lookAdd(product)
      addBtn.textContent = r === 'ok' ? '✓ Added to Your Look'
        : r === 'dup' ? 'Already in Your Look'
        : 'Your Look is full (' + HARD_CAP + ')'
      setTimeout(function () { addBtn.textContent = '+ Add to Your Look' }, 1800)
    })
  }

  // One pill + drawer per page, no matter how many product scripts the page carries.
  if (!window.__gruhaLookMounted) {
    window.__gruhaLookMounted = true
    mountLook()
  }

  function mountLook () {
    var lh = document.createElement('div')
    lh.setAttribute('data-gruha-look', '')
    lh.style.setProperty('display', 'block', 'important')   // themes hide :empty divs (Dawn)
    document.body.appendChild(lh)
    var lr = lh.attachShadow({ mode: 'open' })
    lr.innerHTML =
      '<style>' + CSS +
      // `all:unset` MUST come first. It used to sit after position/left/bottom/z-index and reset
      // every one of them, so the pill computed to position:static and sat in normal flow at the
      // very end of <body> -- on a live product page that left ~15px of it peeking above the fold
      // at the bottom-left, label cut off. Measured on the live page before the fix:
      // position:static, left:auto, bottom:auto, z-index:auto, rect y=728 in a 743px viewport.
      // `.g-btn` always had the correct order, which is why only this one was broken.
      '.l-pill{all:unset;position:fixed;right:18px;bottom:18px;z-index:2147483000;cursor:pointer;' +
        'display:inline-flex;align-items:center;gap:8px;background:#b08642;color:#fff;font-weight:700;' +
        'font-size:14px;line-height:1;padding:12px 17px;border-radius:999px;' +
        'box-shadow:0 6px 20px rgba(0,0,0,.22);max-width:calc(100vw - 36px);white-space:nowrap;' +
        'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}' +
      '.l-pill.l-left{right:auto;left:18px}' +
      '.l-buy{display:inline-block;margin-left:8px;padding:2px 8px;border-radius:999px;background:#1f2d2b;' +
        'color:#fff;font-size:11px;font-weight:700;text-decoration:none;white-space:nowrap;vertical-align:1px}' +
      '.l-row{display:flex;gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid #f0eee9}' +
      '.l-row img{width:42px;height:42px;object-fit:cover;border-radius:8px;background:#f3f3f1}' +
      '.l-row .t{flex:1;min-width:0}.l-row .t b{display:block;font-size:13px;font-weight:600;' +
        'overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.l-row .t span{font-size:12px;color:#8a938f}' +
      '.l-x{all:unset;cursor:pointer;color:#b4231b;font-size:17px;padding:0 4px}' +
      '.l-seg{display:flex;gap:6px;margin:12px 0}' +
      '.l-seg button{all:unset;cursor:pointer;flex:1;text-align:center;font-size:12px;font-weight:600;' +
        'padding:8px;border-radius:9px;border:1px solid #d8dedc;color:#53605c}' +
      '.l-seg button[aria-pressed="true"]{background:#1f2d2b;color:#fff;border-color:#1f2d2b}' +
      '.l-note{font-size:12px;color:#8a938f;margin-top:8px;line-height:1.5}' +
      '.l-warn{font-size:12px;color:#8a6d1f;background:#fdf6e6;border-radius:9px;padding:9px 11px;margin-top:10px}' +
      '</style>' +
      '<button class="l-pill"><span>🛋️</span><span class="l-pill-t">Your Look</span></button>' +
      '<div class="g-ov l-ov"><div class="g-card"><div class="g-hd">' +
        '<h3>Your Look</h3><button class="g-x l-close" aria-label="Close">×</button></div>' +
        '<div class="g-bd">' +
          '<div class="l-items"></div>' +
          '<div class="g-saved l-saved"></div>' +
          '<div class="l-seg"><button class="l-furn" aria-pressed="true">My room has furniture</button>' +
            '<button class="l-empty" aria-pressed="false">My room is empty</button></div>' +
          '<div class="l-warn" style="display:none"></div>' +
          '<button class="g-addlook l-more">+ Add another product</button>' +
          '<div class="g-step l-step-upload">' +

            '<div class="g-pick-t l-pick-t" style="display:none">Choose a room</div>' +
            '<div class="g-rooms l-rooms" style="display:none"></div>' +
            '<div class="g-drop l-drop">📷 Upload a photo of your room<br>' +
              '<span style="font-size:12px">tap to choose or take a photo</span></div>' +
            '<input class="l-file" type="file" accept="image/*" style="display:none">' +
            '<img class="g-prev l-prev" alt="your room">' +
            '<div class="g-photowarn l-photowarn"></div>' +
            '<button class="g-link g-phone l-phone" style="display:none">📱 Continue on your phone</button>' +
            '<div class="g-hand l-hand" style="display:none"></div>' +
            '<button class="g-cta l-go" disabled>See my look</button>' +
            '<div class="g-cnote l-cnote"></div>' +
          '</div>' +
          '<div class="g-step l-step-load" style="display:none"><div class="g-spin"><div class="g-dot"></div>' +
            '<div class="l-prog">Staging your room…</div></div></div>' +
          '<div class="g-step l-step-res" style="display:none">' +
            '<div class="g-res"><img alt="your look"></div><div class="g-quote l-quote"></div>' +
            '<div class="g-actions"><button class="g-wa l-wa">Share on WhatsApp</button>' +
              '<a class="g-dl l-dl" download>Download</a></div>' +
            '<button class="g-link l-again">↻ Try another room</button></div>' +
          '<div class="g-step l-step-err" style="display:none"><div class="g-err l-err"></div>' +
            '<button class="g-cta l-retry">Try again</button></div>' +
          '<div class="g-muted l-muted">Powered by <a href="https://gruha-decor-studio.vercel.app" target="_blank" rel="noopener">Gruha</a></div>' +
        '</div></div></div>'

    var L = function (s) { return lr.querySelector(s) }
    paintNote(L('.l-cnote'), 'See my look')
    var pill = L('.l-pill'), lov = L('.l-ov'), lfile = L('.l-file'), lprev = L('.l-prev')
    var lWarnings = [], lAck = false        // same upload gate as the single-product panel
    var lgo = L('.l-go'), lcb = { checked: true }, ldrop = L('.l-drop')   // v16: no checkbox; the photo action is consent

    // Bottom-RIGHT is the category convention and what shoppers expect. Two collisions to avoid:
    //   1. our own floating trigger, also bottom-right -- stack the pill above it;
    //   2. a chat launcher the merchant already runs (Intercom, Crisp, Tawk all sit bottom-right).
    //      We cannot see into a cross-origin chat iframe to measure it, so rather than guess,
    //      `data-look-position="left"` on the snippet moves the pill to the other corner. One
    //      attribute, and it is the only honest answer to a widget we cannot inspect.
    if ((script.getAttribute('data-look-position') || '').toLowerCase() === 'left') {
      pill.classList.add('l-left')
    }
    function placePill () {
      pill.style.bottom = window.__gruhaFloatingTrigger ? '78px' : '18px'
    }
    placePill()
    setTimeout(placePill, 600)            // another script tag may float its trigger after us
    window.addEventListener('resize', placePill)
    var roomType = 'furnished', lroom = null, lmeta = null, lconsentAt = null, lastLook = null
    var lroomKey = null
    // Saved looks are product references only — no images — so they carry no retention burden.
    var SAVED_KEY = 'gruha_looks_saved_' + cfg.key
    function savedGet () { try { return JSON.parse(localStorage.getItem(SAVED_KEY) || '[]') } catch (e) { return [] } }
    function savedSet (a) { try { localStorage.setItem(SAVED_KEY, JSON.stringify(a.slice(0, 10))) } catch (e) {} }
    function renderSaved () {
      var box = L('.l-saved'), saved = savedGet(), cur = lookGet()
      box.innerHTML =
        (cur.length ? '<button class="g-chip l-save">💾 Save this look</button>' : '') +
        saved.map(function (x, i) {
          return '<button class="g-chip l-open" data-i="' + i + '">' + x.name + '</button>' }).join('')
      var sb = L('.l-save')
      if (sb) sb.addEventListener('click', function () {
        var a = savedGet()
        a.unshift({ name: cur.length + ' items · ' + new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
                    items: cur, at: new Date().toISOString() })
        savedSet(a); renderSaved()
        sb.textContent = '✓ Saved'
      })
      Array.prototype.forEach.call(lr.querySelectorAll('.l-open'), function (b) {
        b.addEventListener('click', function () {
          var x = savedGet()[Number(b.getAttribute('data-i'))]
          if (x && x.items) { lookSet(x.items); refresh() }
        })
      })
    }

    function cap () { return roomType === 'empty' ? CAP_EMPTY : CAP_FURNISHED }
    function lshow (st) {
      ;['upload', 'load', 'res', 'err'].forEach(function (x) {
        L('.l-step-' + x).style.display = x === st ? 'block' : 'none' })
    }
    function refresh () {
      var a = lookGet()
      // The pill is ALWAYS visible, including on a first ever page view. It used to be hidden
      // until something was added, which meant the multi-product feature -- the headline one --
      // could only be discovered by a shopper who had already used it. Empty, it reads
      // "Your Look" and opening it explains what it is for.
      pill.style.display = 'inline-flex'
      L('.l-pill-t').textContent = a.length ? 'Your Look (' + a.length + ')' : 'Your Look'
      L('.l-items').innerHTML = a.length ? a.map(function (it, i) {
        return '<div class="l-row"><img src="' + (it.image_url || '') + '" alt="">' +
          '<div class="t"><b>' + (it.name || '') + '</b><span>' + money(it.price_inr) + '</span></div>' +
          '<button class="l-x" data-i="' + i + '" aria-label="Remove">×</button></div>' }).join('')
        : '<p class="l-note"><b>Your Look stages several pieces in one photo of your room.</b><br>' +
          'Open any product, tap “+ Add to Your Look”, then come back here and upload your room once.</p>'
      Array.prototype.forEach.call(lr.querySelectorAll('.l-x'), function (b) {
        b.addEventListener('click', function () {
          var arr = lookGet(); arr.splice(Number(b.getAttribute('data-i')), 1); lookSet(arr)
        })
      })
      var w = L('.l-warn')
      if (a.length > cap()) {
        w.style.display = 'block'
        w.textContent = (roomType === 'empty' ? 'An empty' : 'A furnished') + ' room holds about ' +
          cap() + ' pieces convincingly. We\'ll show your top ' + cap() + ' of ' + a.length + '.'
      } else w.style.display = 'none'
      lgo.textContent = 'See my look' + (a.length ? ' (' + Math.min(a.length, cap()) + ')' : '')
      updL()   // removing the last item must re-disable the button, not just change its label
    }
    window.__gruhaLookRefresh = refresh

    function updL () {
      // An empty look must not be renderable. Before the pill was shown from the first page view
      // this could not happen -- you could only reach the drawer by adding something. Now that a
      // first-time visitor can open it with nothing in it, "See my look" has to stay disabled or
      // it would spend a credit staging nothing.
      var warned = lWarnings.length > 0 && !lAck
      if ((lroom || lroomKey) && lookGet().length && !warned) lgo.removeAttribute('disabled'); else lgo.setAttribute('disabled', '')
    }
    function lPaintRooms () {
      paintRooms(L('.l-rooms'), function (r) {
        lroomKey = r.key; lroom = null
        lprev.src = r.url; lprev.style.display = 'block'; updL()
      }, function () { return !lroom && !lroomKey }, function () { lfile.click() }, L)
      updL()
    }
    ldrop.addEventListener('click', function () { lfile.click() })
    lfile.addEventListener('change', function () {
      var f = lfile.files && lfile.files[0]; if (!f) return
      prepPhoto(f, function (d, m) {
        lroom = d; lmeta = m; lroomKey = null; lprev.src = d; lprev.style.display = 'block'
        lWarnings = assessPhoto(m); lAck = false
        try {
          var box = L('.l-photowarn')
          if (box) {
            if (!lWarnings.length) { box.style.display = 'none'; box.innerHTML = '' }
            else {
              box.innerHTML = '<b>This photo may not give a good preview</b><ul>' +
                lWarnings.map(function (w) { return '<li>' + w + '</li>' }).join('') +
                '</ul><button class="g-anyway" type="button">Use this photo anyway</button>'
              box.style.display = 'block'
              box.querySelector('.g-anyway').addEventListener('click', function () {
                lAck = true
                box.innerHTML = '<b>Using this photo.</b> If the preview disappoints, try a brighter, steadier shot.'
                updL()
              })
            }
          }
        } catch (e) { lWarnings = []; lAck = true }   // fail open
        updL()
      })
    })
    pill.addEventListener('click', function () {
      roomsCache = null; refresh(); renderSaved(); lov.classList.add('open'); lshow('upload'); applyBrandConfigTo(L)
      try { lPaintRooms() } catch (e) {}
      if (isDesktop()) L('.l-phone').style.display = 'inline-block'
    })
    L('.l-phone').addEventListener('click', function () {
      var all = lookGet(), items = all.slice(0, cap())
      if (!items.length) return
      startHandoff({ key: cfg.key, currency: CURRENCY, items: items }, L, function (imgUrl) {
        finish(imgUrl, items, all.length)
      })
    })
    L('.l-close').addEventListener('click', function () { lov.classList.remove('open') })
    lov.addEventListener('click', function (e) { if (e.target === lov) lov.classList.remove('open') })
    // "+ Add another product" used to ONLY close the drawer -- no navigation, no picker, no
    // network call (the edge logs for the client's session show zero POSTs between 17:01 and
    // 17:05, just the panel re-initialising). It was a no-op with no destination.
    //
    // The widget cannot know a merchant's catalogue, so it cannot show a product picker
    // generically. What it CAN do is send the shopper back to where products are. The look
    // itself is in localStorage, so it survives the navigation untouched and the pill shows the
    // count on the page they land on.
    L('.l-more').addEventListener('click', function () {
      lov.classList.remove('open')
      var dest = script.getAttribute('data-shop-url')
      if (!dest) {
        var path = location.pathname
        // A product page on either of the two shapes we actually ship on: Shopify's /products/
        // and our own /<store>/p/<handle>.html. Step up to the listing that contains it.
        if (/\/products\//.test(path)) dest = '/collections/all'
        else if (/\/p\/[^/]+\.html?$/.test(path)) dest = path.replace(/\/p\/[^/]+\.html?$/, '/')
        else dest = '/'
      }
      // Never navigate away from the page we are already on -- that would look like the same
      // dead button it used to be.
      if (dest && dest !== location.pathname) location.href = dest
    })
    L('.l-retry').addEventListener('click', function () { lshow('upload') })
    L('.l-again').addEventListener('click', function () { lroom = null; lroomKey = null; lprev.style.display = 'none'; updL(); lshow('upload') })
    ;[['furn', 'furnished'], ['empty', 'empty']].forEach(function (pair) {
      L('.l-' + pair[0]).addEventListener('click', function () {
        roomType = pair[1]
        L('.l-furn').setAttribute('aria-pressed', String(roomType === 'furnished'))
        L('.l-empty').setAttribute('aria-pressed', String(roomType === 'empty'))
        refresh()
      })
    })

    lgo.addEventListener('click', function () {
      var all = lookGet(), items = all.slice(0, cap())
      if (!items.length || (!lroom && !lroomKey)) return
      lconsentAt = new Date().toISOString()             // v16: the See-my-look tap IS the consent action
      lshow('load')
      // SEQUENTIAL: one product per pass, each pass feeding the previous render forward. This is
      // what our testing showed keeps the room locked and each product recognisable; a single
      // multi-reference call drifts the camera and oversizes large items. Each pass is a real
      // render, so a look of N items costs N credits — that is deliberate and documented.
      var lookId = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : null
      var current = lroom, i = 0
      function step () {
        if (i >= items.length) { finish(current, items, all.length); return }
        var it = items[i]
        L('.l-prog').textContent = 'Placing ' + (i + 1) + ' of ' + items.length + ' — ' + (it.name || 'item')
        fetch(cfg.endpoint, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            key: cfg.key, product: it, currency: CURRENCY,
            roomImage: (i === 0 && lroomKey) ? null : current,   // pass 1 may be a SAVED room
            roomKey: (i === 0 && lroomKey) ? lroomKey : null,
            consent: { version: consentVersion(), at: lconsentAt }, deviceId: deviceId(),
            photo: (i === 0 && !lroomKey) ? lmeta : null,        // metrics describe a NEW upload only
            look: lookId ? { id: lookId, index: i + 1, size: items.length } : null,
          }),
        }).then(readJson)
          .then(function (res) {
            if (!res.ok || !res.j.renderDataUrl) { var er = new Error((res.j && res.j.limit_reached ? 'Daily limit reached. ' : '') + ((res.j && res.j.error) || MSG_TEMP)); er.srv = true; throw er }
            current = res.j.renderDataUrl; i++; step()
          })
          .catch(function (e) { L('.l-err').textContent = shopperMsg(e); lshow('err') })
      }
      step()
    })

    function finish (img, items, total) {
      lastLook = img
      L('.l-step-res').querySelector('img').src = img
      // Download the COMPOSED look, exactly as Flow A downloads a single render. The look's
      // result lives in a different shadow root, which is why it was missed when Download was
      // added to the product panel.
      wireDownload(L('.l-dl'), img, 'your-look')
      var sum = 0
      var rows = items.map(function (it) {
        sum += Number(it.price_inr) || 0
        var buy = it.buy_link
          ? '<a class="l-buy" data-name="' + String(it.name).replace(/"/g, '&quot;') + '" href="' + it.buy_link + '" target="_blank" rel="noopener">Buy ↗</a>' : ''
        return '<div class="g-row"><span>' + it.name + ' × 1' + buy + '</span><span>' +
          money(it.price_inr) + '</span></div>'
      }).join('')
      if (total > items.length) {
        rows += '<div class="g-row"><span style="color:#8a6d1f">Showing your top ' + items.length +
          ' of ' + total + '</span><span></span></div>'
      }
      L('.l-quote').onclick = function (e) {
        var a = e.target && e.target.closest && e.target.closest('.l-buy')
        if (a) track('buy', a.getAttribute('data-name'))
      }
      L('.l-quote').innerHTML = rows + '<div class="g-tot"><span>Total</span><span>' + money(sum) + '</span></div>'
      tagCart(items.map(function (it) { return it.name }))
      lshow('res')
    }

    L('.l-wa').addEventListener('click', function () {
      var items = lookGet().slice(0, cap())
      track('share', 'Look: ' + items.map(function (i) { return i.name }).join(', ').slice(0, 140))
      var msg = 'My look: ' + items.map(function (i) { return i.name }).join(', ')
      function fb () { window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank') }
      try {
        if (navigator.canShare && lastLook) {
          fetch(lastLook).then(function (r) { return r.blob() }).then(function (b) {
            var f = new File([b], 'gruha-look.jpg', { type: b.type || 'image/jpeg' })
            if (navigator.canShare({ files: [f] })) navigator.share({ files: [f], text: msg }).catch(fb); else fb()
          }).catch(fb)
        } else fb()
      } catch (e) { fb() }
    })

    refresh(); renderSaved()
  }

  // 17 Nov: Level 1 proof report — count taps on the brand's Buy button from a result.
  $('.g-buy').addEventListener('click', function () { track('buy') })

  // WhatsApp: share the actual render image where the browser supports it (mobile), else a text link.
  $('.g-wa').addEventListener('click', function () {
    track('share')
    var msg = 'Check out the ' + product.name + ' in my room — ' + money(product.price_inr) + (product.buy_link ? ('  ' + product.buy_link) : '')
    function fallback() { window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank') }
    try {
      if (navigator.canShare && lastRenderUrl) {
        fetch(lastRenderUrl).then(function (r) { return r.blob() }).then(function (b) {
          var file = new File([b], 'gruha-room.jpg', { type: b.type || 'image/jpeg' })
          if (navigator.canShare({ files: [file] })) { navigator.share({ files: [file], text: msg }).catch(fallback) }
          else fallback()
        }).catch(fallback)
      } else fallback()
    } catch (e) { fallback() }
  })
})()
