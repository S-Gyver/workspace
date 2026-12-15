const DEVICE_ID_KEY = 'gyver_v2_device_id'

function getCookie(name) {
  try {
    const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'))
    return m ? decodeURIComponent(m[1]) : ''
  } catch {
    return ''
  }
}

function setCookie(name, value) {
  try {
    document.cookie = `${name}=${encodeURIComponent(value)}; max-age=31536000; path=/; SameSite=Lax`
  } catch {
    // ignore cookie errors in restricted contexts
  }
}

export function getOrCreateDeviceId() {
  let id = ''
  try {
    id = localStorage.getItem(DEVICE_ID_KEY) || ''
  } catch {
    id = ''
  }
  if (!id) {
    id = getCookie(DEVICE_ID_KEY)
  }
  if (!id) {
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase()
    const time = Date.now().toString(36).slice(-4).toUpperCase()
    id = `DEV-${rand}${time}`
  }
  try {
    localStorage.setItem(DEVICE_ID_KEY, id)
  } catch {
    // ignore
  }
  setCookie(DEVICE_ID_KEY, id)
  return id
}

export function getDeviceLabel() {
  const ua = navigator.userAgent || ''
  if (/iPad/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    return 'iPad'
  }
  if (/iPhone/i.test(ua)) return 'iPhone'
  if (/Android/i.test(ua)) return 'Android'
  if (/Macintosh|Mac OS/i.test(ua)) return 'Mac'
  if (/Windows/i.test(ua)) return 'Windows PC'
  return 'Browser'
}
