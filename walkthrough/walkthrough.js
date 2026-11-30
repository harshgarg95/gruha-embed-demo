/* Gruha walkthrough (dummy). Runs the REAL widget, but nothing reaches our server:
   the page points the widget at a non-existent address and answers every call here,
   with a saved example. No render happens and nothing can be charged. */
(function () {
  'use strict'
  window.__GRUHA_TEST__ = true        // exposes the widget's own setPhoto hook
  // "Your Look" pill is ON. It answers with a REAL saved two-product look (19 Oct, gemini-3-pro):
  // room -> + Royal Orbit Bar Cart -> + Versailles Floor Mirror. Only that pair has a real result,
  // so the look is limited to those two here; anything else gets a note instead of a fake image.
  var LOOK_KEY = 'gruha_look_gk_walkthrough_dummy'
  var LOOK_BASE = new URL('look/', document.currentScript.src).href
  var LOOK_OK = [/bar cart/i, /floor mirror/i]
  var RENDER_MS = 4000
  var me = document.currentScript
  var price = Number(me.getAttribute('data-price')), name = me.getAttribute('data-name'), handle = me.getAttribute('data-handle')
  var json = function (o) { return new Response(JSON.stringify(o), { status: 200, headers: { 'Content-Type': 'application/json' } }) }
  var realFetch = window.fetch.bind(window)
  window.fetch = function (url, opts) {
    var u = String((url && url.url) || url)
    if (u.indexOf('data:') === 0 || u.indexOf('blob:') === 0 || u.indexOf(LOOK_BASE) === 0) return realFetch(url, opts)
    if (u.indexOf('?config=1') > -1) return Promise.resolve(json({}))
    if (u.indexOf('?rooms=1') > -1) return Promise.resolve(json({ rooms: [] }))
    if (u.indexOf('walkthrough.invalid') > -1 && opts && opts.method === 'POST' && u.indexOf('?') === -1) {
      var body = {}; try { body = JSON.parse(opts.body) } catch (e) {}
      if (body.look) {
        var pn = (body.product && body.product.name) || ''
        var file = LOOK_OK[0].test(pn) ? 'step1-bar-cart.jpg' : 'step2-mirror.jpg'
        return new Promise(function (ok) {
          setTimeout(function () {
            ok(json({ renderDataUrl: LOOK_BASE + file, buy_link: '#buy',
              quote: { items: [{ name: pn, qty: 1, line_inr: body.product.price_inr }], total_inr: body.product.price_inr } }))
          }, RENDER_MS)
        })
      }
      return new Promise(function (ok) {
        setTimeout(function () {
          ok(json({ renderDataUrl: window.WT.after, buy_link: '#buy',
            quote: { items: [{ name: name, qty: 1, line_inr: price }], total_inr: price } }))
        }, RENDER_MS)
      })
    }
    return Promise.resolve(json({ ok: true }))   // track beacons, cart tagging: answered locally
  }

  function toast (t) {
    var e = document.getElementById('wt-toast')
    e.textContent = t; e.classList.add('on')
    clearTimeout(toast.t); toast.t = setTimeout(function () { e.classList.remove('on') }, 3200)
  }
  window.wtToast = toast
  if (navigator.canShare) navigator.canShare = function () { return false }
  window.open = function (u) {
    toast(String(u).indexOf('wa.me') > -1 ? 'On a live store, this shares the preview on WhatsApp.' : 'On a live store, this opens the product.')
    return null
  }

  function host () {
    var all = document.querySelectorAll('*')
    for (var i = 0; i < all.length; i++) if (all[i].__gruha) return all[i]
    return null
  }
  function fileFrom (dataUrl) {
    var p = dataUrl.split(','), b = atob(p[1]), a = new Uint8Array(b.length)
    for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i)
    return new File([a], 'sample-room.jpg', { type: 'image/jpeg' })
  }
  // One click on "Upload a photo" loads the sample room instead of opening the file picker.
  var realClick = HTMLInputElement.prototype.click
  HTMLInputElement.prototype.click = function () {
    if (this.type === 'file' && this.classList.contains('l-file')) {   // the Your Look drawer
      var inp = this
      fetch(LOOK_BASE + 'room.jpg').then(function (r) { return r.blob() }).then(function (b) {
        var dt = new DataTransfer(); dt.items.add(new File([b], 'sample-room.jpg', { type: 'image/jpeg' }))
        inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }))
        skipWarning(inp.getRootNode())
      })
      return
    }
    if (this.type === 'file' && window.WT && host()) { host().__gruha.setPhoto(fileFrom(window.WT.before)); skipWarning(); showGenerate(); return }
    return realClick.call(this)
  }
  // The sample photos are known-good, so the live photo-quality warning is not shown for them.
  function skipWarning (root) {
    var n = 0, r = root || host().__gruha.root, iv = setInterval(function () {
      var a = r.querySelector('.g-anyway')
      if (a) { var box = a.parentElement; a.click(); box.style.display = 'none'; clearInterval(iv) }
      else if (++n > 40) clearInterval(iv)
    }, 50)
  }
  // Bring the Generate button into view once the sample room has loaded.
  function showGenerate () {
    var n = 0, r = host().__gruha.root, iv = setInterval(function () {
      var b = r.querySelector('.g-cta')
      if (b && !b.disabled) { b.scrollIntoView({ block: 'center', behavior: 'smooth' }); clearInterval(iv) }
      else if (++n > 60) clearInterval(iv)
    }, 50)
  }
  var wait = setInterval(function () {
    if (!window.WT) { clearInterval(wait); return }   // shop listing page: pill only, no product panel
    var h = host()
    if (!h) return
    var root = h.__gruha.root, cb = root.querySelector('.g-consent-cb')
    if (!cb) return
    clearInterval(wait)
    var st = document.createElement('style')
    st.textContent = '.g-phone{display:none!important}'
    root.appendChild(st)
    cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true }))
    var hint = root.querySelector('.g-drop span')
    if (hint) hint.textContent = 'tap to use the sample room'
    root.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('.g-buy')) { e.preventDefault(); e.stopPropagation(); toast('On a live store, this opens the product to buy.') }
    }, true)
  }, 80)

  // Your Look drawer: hide the phone hand-off, pre-tick consent, and keep the look to the pair we
  // have a real result for (bar cart first, then the mirror, the order it was rendered in).
  var waitLook = setInterval(function () {
    var lh = document.querySelector('[data-gruha-look]'), lr = lh && lh.shadowRoot
    var cb = lr && lr.querySelector('.l-consent-cb')
    if (!cb) return
    clearInterval(waitLook)
    var st = document.createElement('style')
    st.textContent = '.l-phone{display:none!important}'
    lr.appendChild(st)
    lr.querySelector('.l-pill').addEventListener('click', function () {
      setTimeout(function () {
        if (!cb.checked) { cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })) }
        var h = lr.querySelector('.l-drop span'); if (h) h.textContent = 'tap to use the sample room'
      }, 0)
    })
    lr.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('.l-buy')) { e.preventDefault(); e.stopPropagation(); toast('On a live store, this opens the product to buy.'); return }
      if (!(e.target.closest && e.target.closest('.l-go'))) return
      var a = []; try { a = JSON.parse(localStorage.getItem(LOOK_KEY) || '[]') } catch (x) {}
      var bar = a.filter(function (i) { return LOOK_OK[0].test(i.name || '') })
      var mir = a.filter(function (i) { return LOOK_OK[1].test(i.name || '') })
      if (!bar.length || bar.length + mir.length !== a.length) {
        e.preventDefault(); e.stopPropagation()
        toast('In this walkthrough, Your Look is set up for the Royal Orbit Bar Cart + Versailles Floor Mirror.')
        return
      }
      try { localStorage.setItem(LOOK_KEY, JSON.stringify(bar.concat(mir))) } catch (x) {}
    }, true)
  }, 120)
})()
