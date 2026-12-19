/* Gruha "See it in your room" — trial loader for huesland.com (ShopDeck).
 * Added to the site with ONE line:  <script src="https://room.gruhalabs.com/hl/huesland.js" defer></script>
 * - Shows the button ONLY on the 10 trial products, and ONLY while the Huesland key is active
 *   (switched on/off from Gruha's side; inactive = this file does nothing at all).
 * - Reads name / price / photo from the page's own tags; re-checks when the shopper moves
 *   between products without a page reload (ShopDeck is a single-page app).
 */
(function () {
  'use strict'
  if (window.__gruhaHL) return
  window.__gruhaHL = true
  var KEY = 'gk_live_huesland_521988819fae'
  var EP = 'https://txkxblempgconaeplqde.supabase.co/functions/v1/embed-render'
  var EMBED = 'https://room.gruhalabs.com/v15/embed.js'
  var TRIAL = ['-gE7HbyJ', '9S88dsIL', 'kkjbPgVk', 'fJCrE_6f', '608U9BFr', 'xcHeRFSm',
               'K1GpNEeQd8Aa', '_bSqABkxVG0b', 'FDHzQWMdGq7Q', '20p79p8zQraJ']
  var active = null, mountedFor = null, timer = null

  function pid () { var m = location.pathname.match(/\/catalogue\/([^/]+)/); return m ? m[1] : null }
  function meta (n) { var e = document.querySelector('meta[property="' + n + '"]'); return e ? e.content : '' }
  function clear () {
    var n = document.querySelectorAll('[data-gruha-embed], #gruha-hl-slot, script[data-gruha-hl]')
    for (var i = 0; i < n.length; i++) n[i].parentNode.removeChild(n[i])
    mountedFor = null
  }
  function offersBlock () {
    var all = document.querySelectorAll('div'), off = null
    for (var i = 0; i < all.length; i++) {
      var t = (all[i].innerText || '').trim()
      if (t.indexOf('View Available Offers') === 0 && all[i].offsetParent) off = all[i]
    }
    while (off && off.parentElement && (off.parentElement.innerText || '').trim().indexOf('View Available Offers') === 0) off = off.parentElement
    return off
  }
  function mount (id) {
    var off = offersBlock()
    var price = meta('product:price:amount')
    var img = (meta('og:image') || '').replace(/tr:[^/]+\//, '')
    if (!off || !price || !img) return false          // page not painted yet; try again shortly
    clear()
    var slot = document.createElement('div')
    slot.id = 'gruha-hl-slot'; slot.style.margin = '12px 0'
    off.insertAdjacentElement('afterend', slot)
    var name = (document.title.split(' Price in India')[0] || '').replace(/^Huesland\s+/, '').split('|')[0].trim()
    // Lift the "Your Look" pill above ShopDeck's sticky BUY NOW bar on phones.
    window.__gruhaFloatingTrigger = true
    var s = document.createElement('script')
    s.src = EMBED; s.async = true; s.setAttribute('data-gruha-hl', '')
    var a = { 'data-gruha-key': KEY, 'data-endpoint': EP, 'data-product-id': id,
      'data-product-name': name, 'data-product-price': price, 'data-product-image': img,
      'data-product-buylink': location.href, 'data-product-class': 'textile',
      'data-mount': '#gruha-hl-slot', 'data-label': 'See it in your room', 'data-currency': 'INR' }
    for (var k in a) s.setAttribute(k, a[k])
    document.body.appendChild(s)
    mountedFor = id
    return true
  }
  function tick () {
    var id = pid()
    if (!id || TRIAL.indexOf(id) < 0) { if (mountedFor) clear(); return }
    if (mountedFor === id && document.getElementById('gruha-hl-slot')) return
    if (active === null) return
    if (active) mount(id)
  }
  fetch(EP + '?config=1&key=' + encodeURIComponent(KEY))
    .then(function (r) { return r.json() })
    .then(function (c) { active = !!(c && c.active); if (active) { tick(); timer = setInterval(tick, 800) } })
    .catch(function () { active = false })
})()
