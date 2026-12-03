// InstaPadel — app per Amazfit GTR 3 (Zepp OS 1.0)
// Tocchi il pulsante CLIP quando vuoi salvare un highlight.
// A fine partita premi FINE: l'orologio mostra un QR (aggiornato ogni secondo)
// che contiene i tuoi tocchi. Lo inquadri col telefono che sta ancora registrando,
// poi la pagina web trova il QR nel video e taglia le clip.

const FILE = 'padelclip_v1.txt'
const KEY = 'padelclip_v1'
const DEBOUNCE_MS = 2500 // due tocchi troppo vicini contano come uno
const MAX_TAPS = 60

const timeSensor = hmSensor.createSensor(hmSensor.id.TIME)
const vibrate = hmSensor.createSensor(hmSensor.id.VIBRATE)

function now() {
  const u = timeSensor && timeSensor.utc
  return u ? u : Date.now()
}

// ---------- salvataggio (file + memoria di sistema come riserva) ----------
function strToBuf(s) {
  const b = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff
  return b
}
function bufToStr(b) {
  let s = ''
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i])
  return s
}
function serialize(d) {
  return d.state + '|' + d.start + '|' + d.taps.join(',')
}
function parse(s) {
  const p = (s || '').split('|')
  if (p.length < 3) return null
  return {
    state: p[0] || 'idle',
    start: parseInt(p[1], 10) || 0,
    taps: p[2] ? p[2].split(',').map(x => parseInt(x, 10)).filter(x => x > 0) : []
  }
}
function load() {
  try {
    const r = hmFS.stat(FILE)
    const st = Array.isArray(r) ? r[0] : r
    const err = Array.isArray(r) ? r[1] : 0
    if (err === 0 && st && st.size > 0) {
      const fd = hmFS.open(FILE, hmFS.O_RDONLY)
      const buf = new Uint8Array(st.size)
      hmFS.read(fd, buf.buffer, 0, st.size)
      hmFS.close(fd)
      const d = parse(bufToStr(buf))
      if (d) return d
    }
  } catch (e) {}
  try {
    const d = parse(hmFS.SysProGetChars(KEY))
    if (d) return d
  } catch (e) {}
  return { state: 'idle', start: 0, taps: [] }
}
function save(d) {
  const s = serialize(d)
  try {
    const fd = hmFS.open(FILE, hmFS.O_RDWR | hmFS.O_CREAT | hmFS.O_TRUNC)
    const b = strToBuf(s)
    hmFS.write(fd, b.buffer, 0, b.length)
    hmFS.close(fd)
  } catch (e) {}
  try { hmFS.SysProSetChars(KEY, s) } catch (e) {}
}

// ---------- utilità ----------
function buzz() {
  try {
    vibrate.stop()
    vibrate.scene = 0 // due vibrazioni brevi
    vibrate.start()
    const id = timer.createTimer(900, 1000, () => {
      try { vibrate.stop() } catch (e) {}
      try { timer.stopTimer(id) } catch (e) {}
    }, {})
  } catch (e) {}
}
function toast(text) {
  try { hmUI.showToast({ text }) } catch (e) {}
}
function keepScreenOn(on) {
  try {
    if (on) hmSetting.setBrightScreen(1800)
    else hmSetting.setBrightScreenCancel()
  } catch (e) {}
}
function mmss(ms) {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = s % 60
  const p = n => (n < 10 ? '0' : '') + n
  return (h ? h + ':' + p(m) : m) + ':' + p(ss)
}
function qrContent(d) {
  // PC1.<seq>.<età dei tocchi in secondi, base 36>
  // L'età è calcolata rispetto all'istante in cui il QR viene disegnato:
  // la pagina web vede nel video quando il QR cambia e da lì risale ai tocchi.
  const t = now()
  const seq = (Math.floor(t / 1000) % 1296).toString(36).toUpperCase()
  const ages = d.taps.slice(-MAX_TAPS).map(x => Math.max(0, Math.round((t - x) / 1000)).toString(36).toUpperCase())
  return 'PC1.' + seq + '.' + ages.join('.')
}

// ---------- pagina ----------
let data = null
let widgets = []
let qr = null
let tickId = null
let elapsedText = null
let countText = null
let finBtnArmed = 0
let newBtnArmed = 0
let lastTap = 0
let ticks = 0

const C = {
  green: 0x2ecc71, greenDark: 0x1e8f4e,
  orange: 0xff7a00, orangeDark: 0xc25e00,
  grey: 0x333333, greyLight: 0x555555,
  ball: 0xd4ec1e, white: 0xffffff, muted: 0xaaaaaa, black: 0x000000
}

function add(type, p) {
  const w = hmUI.createWidget(type, p)
  widgets.push(w)
  return w
}
function text(x, y, w, h, t, size, color) {
  return add(hmUI.widget.TEXT, {
    x, y, w, h, text: t, text_size: size, color: color || C.white,
    align_h: hmUI.align.CENTER_H, align_v: hmUI.align.CENTER_V,
    text_style: hmUI.text_style.NONE
  })
}
function button(x, y, w, h, t, size, bg, bgPress, color, fn) {
  return add(hmUI.widget.BUTTON, {
    x, y, w, h, radius: Math.floor(Math.min(w, h) / 2),
    normal_color: bg, press_color: bgPress,
    text: t, text_size: size, color: color || C.white,
    click_func: fn
  })
}
function clearAll() {
  widgets.forEach(w => { try { hmUI.deleteWidget(w) } catch (e) {} })
  widgets = []
  if (qr) { try { hmUI.deleteWidget(qr) } catch (e) {} qr = null }
  elapsedText = null
  countText = null
}

function render() {
  clearAll()
  if (data.state === 'rec') renderRec()
  else if (data.state === 'sync') renderSync()
  else renderIdle()
}

function renderIdle() {
  keepScreenOn(false)
  text(77, 50, 300, 50, 'INSTAPADEL', 34, C.ball)
  button(107, 112, 240, 240, 'INIZIA', 48, C.green, C.greenDark, C.black, () => {
    data = { state: 'rec', start: now(), taps: [] }
    save(data)
    buzz()
    render()
  })
  text(77, 362, 300, 40, 'Premi a inizio partita', 22, C.muted)
}

function renderRec() {
  keepScreenOn(true)
  finBtnArmed = 0
  elapsedText = text(127, 24, 200, 40, mmss(now() - data.start), 30, C.white)
  button(114, 64, 226, 226, 'CLIP', 60, C.orange, C.orangeDark, C.white, onClip)
  countText = text(97, 292, 260, 34, countLabel(), 24, C.ball)
  // FINE grande e largo in basso: le misure tengono gli angoli dentro lo schermo rotondo
  button(107, 334, 240, 84, 'FINE', 36, C.grey, C.greyLight, C.white, () => {
    const t = now()
    if (t - finBtnArmed < 3000) {
      data.state = 'sync'
      save(data)
      buzz()
      render()
    } else {
      finBtnArmed = t
      toast('Tocca ancora FINE per chiudere')
    }
  })
}

function countLabel() {
  const n = data.taps.length
  return n === 1 ? '1 highlight' : n + ' highlight'
}

function onClip() {
  const t = now()
  if (t - lastTap < DEBOUNCE_MS) return
  lastTap = t
  data.taps.push(t)
  if (data.taps.length > MAX_TAPS) data.taps = data.taps.slice(-MAX_TAPS)
  save(data)
  buzz()
  if (countText) {
    countText.setProperty(hmUI.prop.TEXT, 'SALVATO!')
    const id = timer.createTimer(1200, 1000, () => {
      try { if (countText) countText.setProperty(hmUI.prop.TEXT, countLabel()) } catch (e) {}
      try { timer.stopTimer(id) } catch (e) {}
    }, {})
  }
}

function drawQr() {
  if (qr) { try { hmUI.deleteWidget(qr) } catch (e) {} qr = null }
  qr = hmUI.createWidget(hmUI.widget.QRCODE, {
    content: qrContent(data),
    x: 97, y: 86, w: 260, h: 260,
    bg_x: 87, bg_y: 76, bg_w: 280, bg_h: 280
  })
}

function renderSync() {
  keepScreenOn(true)
  newBtnArmed = 0
  // INDIETRO sopra e NUOVA sotto il QR: tasti grandi e lontani tra loro
  button(137, 12, 180, 58, 'INDIETRO', 26, C.grey, C.greyLight, C.white, () => {
    data.state = 'rec'
    save(data)
    render()
  })
  drawQr()
  button(117, 362, 220, 70, 'NUOVA', 30, C.grey, C.greyLight, C.white, () => {
    const t = now()
    if (t - newBtnArmed < 3000) {
      data = { state: 'idle', start: 0, taps: [] }
      save(data)
      render()
    } else {
      newBtnArmed = t
      toast('Tocca ancora per una nuova partita')
    }
  })
}

function tick() {
  ticks++
  if (data.state === 'rec' && elapsedText) {
    try { elapsedText.setProperty(hmUI.prop.TEXT, mmss(now() - data.start)) } catch (e) {}
  }
  if (data.state === 'sync') drawQr()
  if (ticks % 600 === 0 && data.state !== 'idle') keepScreenOn(true) // rinnovo ogni 10 minuti
}

Page({
  build() {
    try { hmApp.setScreenKeep(true) } catch (e) {} // se lo schermo si spegne, riapre l'app qui
    data = load()
    render()
    tickId = timer.createTimer(1000, 1000, tick, {})
  },
  onDestroy() {
    try { if (tickId) timer.stopTimer(tickId) } catch (e) {}
    try { vibrate.stop() } catch (e) {}
    keepScreenOn(false)
  }
})
