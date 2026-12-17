import { supabase } from './supabase'

const API_KEY_STORAGE = 'gyver_gemini_api_key'
const MODEL_STORAGE = 'gyver_gemini_model'
const SETS_KEY = 'gyver_riddle_sets_v1'
const QUOTA_STORAGE = 'gyver_gemini_quota_v1'
export const GEMINI_QUOTA_EVENT = 'gyver-gemini-quota-updated'

export const GEMINI_MODELS = [
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (แนะนำ • เร็วและใหม่ล่าสุด)' },
  { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash (ฉลาดสุด)' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
]

export const GEMINI_MODEL_QUOTAS = {
  'gemini-3.5-flash-lite': { rpd: 1000, rpm: 15 },
  'gemini-3.5-flash': { rpd: 250, rpm: 10 },
  'gemini-2.5-flash': { rpd: 250, rpm: 10 },
}

const DEPRECATED_MODELS = new Set(['gemini-2.5-flash-lite', 'gemini-2.0-flash'])

function getTodayKey() {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function readQuotaStore() {
  try {
    const raw = localStorage.getItem(QUOTA_STORAGE)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writeQuotaStore(store) {
  try {
    localStorage.setItem(QUOTA_STORAGE, JSON.stringify(store))
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(GEMINI_QUOTA_EVENT))
  }
}

export function getGeminiQuotaStatus(model = 'gemini-3.5-flash-lite') {
  const activeModel = DEPRECATED_MODELS.has(model) ? 'gemini-3.5-flash-lite' : (model || 'gemini-3.5-flash-lite')
  const limits = GEMINI_MODEL_QUOTAS[activeModel] || { rpd: 1000, rpm: 15 }
  const today = getTodayKey()
  const now = Date.now()
  const store = readQuotaStore()
  const entry = store[activeModel]

  const isSameDay = entry && entry.date === today
  const usedToday = isSameDay ? Number(entry.usedToday) || 0 : 0
  const tokensToday = isSameDay ? Number(entry.tokensToday) || 0 : 0
  const recentTimestamps = (isSameDay && Array.isArray(entry.recentTimestamps) ? entry.recentTimestamps : []).filter(
    (ts) => now - ts < 60_000
  )
  const usedLastMinute = recentTimestamps.length
  const exhaustedDaily = isSameDay ? Boolean(entry.exhaustedDaily) : false
  const invalidKey = isSameDay ? Boolean(entry.invalidKey) : false
  const retryAfterTs = isSameDay ? Number(entry.retryAfterTs) || 0 : 0
  const isRateLimited = retryAfterTs > now
  const lastError = isSameDay ? String(entry.lastError || '') : ''

  const remainingToday = exhaustedDaily ? 0 : Math.max(0, limits.rpd - usedToday)
  const rawPct = limits.rpd > 0 ? Math.round((remainingToday / limits.rpd) * 100) : 100
  const remainingPercent = exhaustedDaily || invalidKey ? 0 : Math.min(100, Math.max(0, rawPct))

  let status = 'ok'
  if (invalidKey) status = 'invalid_key'
  else if (exhaustedDaily || remainingToday === 0) status = 'exhausted'
  else if (isRateLimited || usedLastMinute >= limits.rpm) status = 'rate_limited'
  else if (remainingPercent <= 25) status = 'low'

  return {
    model: activeModel,
    usedToday,
    rpdLimit: limits.rpd,
    remainingToday,
    remainingPercent,
    usedLastMinute,
    rpmLimit: limits.rpm,
    tokensToday,
    status,
    lastError,
    cooldownSeconds: isRateLimited ? Math.ceil((retryAfterTs - now) / 1000) : 0,
  }
}

export function recordGeminiCallResult(
  model = 'gemini-3.5-flash-lite',
  { ok = false, httpStatus = 0, errorMessage = '', totalTokens = 0 } = {}
) {
  const activeModel = DEPRECATED_MODELS.has(model) ? 'gemini-3.5-flash-lite' : (model || 'gemini-3.5-flash-lite')
  const today = getTodayKey()
  const now = Date.now()
  const store = readQuotaStore()
  const prev = store[activeModel]?.date === today ? store[activeModel] : {}
  const recentTimestamps = (Array.isArray(prev.recentTimestamps) ? prev.recentTimestamps : []).filter(
    (ts) => now - ts < 60_000
  )

  if (ok) {
    recentTimestamps.push(now)
    store[activeModel] = {
      date: today,
      usedToday: (Number(prev.usedToday) || 0) + 1,
      tokensToday: (Number(prev.tokensToday) || 0) + (Number(totalTokens) || 0),
      recentTimestamps,
      exhaustedDaily: false,
      invalidKey: false,
      retryAfterTs: 0,
      lastError: '',
    }
    writeQuotaStore(store)
    return
  }

  const lower = String(errorMessage || '').toLowerCase()
  const isAuthErr = httpStatus === 401 || httpStatus === 403 || lower.includes('api_key_invalid') || lower.includes('api key not valid')
  const isQuotaErr = httpStatus === 429 || lower.includes('quota') || lower.includes('resource_exhausted') || lower.includes('rate limit')
  const isDailyErr = isQuotaErr && (lower.includes('perday') || lower.includes('daily') || lower.includes('per day') || lower.includes('rpd'))

  store[activeModel] = {
    date: today,
    usedToday: Number(prev.usedToday) || 0,
    tokensToday: Number(prev.tokensToday) || 0,
    recentTimestamps,
    exhaustedDaily: isDailyErr ? true : Boolean(prev.exhaustedDaily),
    invalidKey: isAuthErr,
    retryAfterTs: isQuotaErr && !isDailyErr ? now + 60_000 : Number(prev.retryAfterTs) || 0,
    lastError: errorMessage || (httpStatus ? `HTTP ${httpStatus}` : ''),
  }
  writeQuotaStore(store)
}

export function resetGeminiQuotaStatus(model = 'gemini-3.5-flash-lite') {
  const activeModel = DEPRECATED_MODELS.has(model) ? 'gemini-3.5-flash-lite' : (model || 'gemini-3.5-flash-lite')
  const store = readQuotaStore()
  delete store[activeModel]
  writeQuotaStore(store)
}

export const STARTER_RIDDLES = [
  {
    id: 'r-1',
    question: 'จระเข้หางขาดจะเป็นอะไร?',
    answer: 'เป็นแผล',
    keywords: ['แผล', 'เจ็บ', 'เลือดออก'],
    hint: 'ไม่ต้องคิดลึกเรื่องชีววิทยา คิดตามความเป็นจริงเวลาโดนตัดหาง!',
  },
  {
    id: 'r-2',
    question: 'ปลาอะไรเอ่ย ขี้เกียจที่สุด?',
    answer: 'ปลาวาฬ',
    keywords: ['วาฬ', 'ปลาวาฬ', 'วาน'],
    hint: 'ชอบใช้ให้คนอื่นทำแทน... (วานคนอื่น)',
  },
  {
    id: 'r-3',
    question: 'ทำไมนกจึงบินไปทางทิศใต้ในฤดูหนาว?',
    answer: 'เพราะเดินไปมันไกล',
    keywords: ['เดิน', 'ไกล', 'ขี้เกียจเดิน', 'เหนื่อย'],
    hint: 'ลองเทียบระหว่าง "บิน" กับ "เดิน"',
  },
  {
    id: 'r-4',
    question: 'อะไรเอ่ย ยิ่งตัดยิ่งยาว?',
    answer: 'ถนน',
    keywords: ['ถนน', 'ทาง', 'เส้นทาง'],
    hint: 'เวลาสร้างเพิ่ม เขาใช้คำว่า "ตัด..."',
  },
  {
    id: 'r-5',
    question: 'มดอะไรเอ่ย ใหญ่กว่ามดเอ็กซ์?',
    answer: 'มดแอล (L) หรือ มดเอ็กซ์แอล (XL)',
    keywords: ['xl', 'เอ็กซ์แอล', 'แอล', 'xxl'],
    hint: 'คิดถึงไซส์เสื้อผ้า S, M, L, ...',
  },
  {
    id: 'r-6',
    question: 'ช้าง 1 ตัว อยู่ในตู้เย็นได้ยังไง?',
    answer: 'เปิดตู้เย็น เอาช้างใส่ แล้วปิดตู้เย็น',
    keywords: ['เปิดตู้เย็น', 'ใส่', 'ยัด', 'ปิดตู้เย็น'],
    hint: 'ง่ายๆ แค่ 3 ขั้นตอน ไม่ต้องคิดซับซ้อน!',
  },
]

export function generateRiddleShareCode() {
  return String(Math.floor(1000 + Math.random() * 9000))
}

export function getSavedGeminiKey() {
  try {
    return localStorage.getItem(API_KEY_STORAGE) || ''
  } catch {
    return ''
  }
}

export function saveGeminiKey(key) {
  try {
    const clean = String(key || '').trim()
    if (clean) localStorage.setItem(API_KEY_STORAGE, clean)
    else localStorage.removeItem(API_KEY_STORAGE)
  } catch {
    // ignore
  }
}

export function getSavedGeminiModel() {
  try {
    const saved = localStorage.getItem(MODEL_STORAGE) || ''
    if (!saved || DEPRECATED_MODELS.has(saved)) {
      return 'gemini-3.5-flash-lite'
    }
    return saved
  } catch {
    return 'gemini-3.5-flash-lite'
  }
}

export function saveGeminiModel(model) {
  try {
    localStorage.setItem(MODEL_STORAGE, model || 'gemini-3.5-flash-lite')
  } catch {
    // ignore
  }
}

export async function loadUserGeminiConfigAsync(ownerId) {
  if (!supabase) return null
  try {
    const keys = ownerId && ownerId !== 'guest'
      ? [`riddle_ai_cfg_${ownerId}`, 'riddle_ai_global_cfg']
      : ['riddle_ai_global_cfg']
    const { data, error } = await supabase
      .from('system_settings')
      .select('key, value')
      .in('key', keys)
    if (error || !Array.isArray(data) || data.length === 0) return null
    const personal = data.find((r) => r.key === `riddle_ai_cfg_${ownerId}`)?.value
    const globalCfg = data.find((r) => r.key === 'riddle_ai_global_cfg')?.value
    const chosen = personal?.apiKey ? personal : globalCfg
    if (!chosen) return null
    const rawModel = chosen.model || 'gemini-3.5-flash-lite'
    return {
      apiKey: String(chosen.apiKey || '').trim(),
      model: DEPRECATED_MODELS.has(rawModel) ? 'gemini-3.5-flash-lite' : rawModel,
    }
  } catch {
    return null
  }
}

export async function saveUserGeminiConfigAsync(
  ownerId,
  { apiKey = '', model = 'gemini-3.5-flash-lite', saveAsGlobal = false }
) {
  if (!supabase || !ownerId || ownerId === 'guest') return
  const payload = {
    apiKey: String(apiKey || '').trim(),
    model: DEPRECATED_MODELS.has(model) ? 'gemini-3.5-flash-lite' : (model || 'gemini-3.5-flash-lite'),
  }
  const now = new Date().toISOString()
  try {
    const rows = [{ key: `riddle_ai_cfg_${ownerId}`, value: payload, updated_at: now }]
    if (saveAsGlobal) {
      rows.push({ key: 'riddle_ai_global_cfg', value: payload, updated_at: now })
    }
    await supabase.from('system_settings').upsert(rows)
  } catch {
    // ignore
  }
}

// ====================================================
// Multi-Set Riddle Bank (ตาราง public.riddle_sets พร้อม fallback system_settings)
// ====================================================
function mapRiddleSetRow(row) {
  return {
    id: row.id,
    ownerId: row.owner_id || null,
    authorName: row.author_name || '',
    title: row.title || 'ชุดคำถามกวนๆ',
    description: row.description || '',
    category: row.category || '',
    isPublic: Boolean(row.is_public),
    shareCode: row.share_code || '',
    cloneCount: Number(row.clone_count) || 0,
    items: Array.isArray(row.items) ? row.items : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function isMissingRiddleTableError(err) {
  const msg = String(err?.message || '').toLowerCase()
  return msg.includes('riddle_sets') && (msg.includes('not found') || msg.includes('does not exist') || msg.includes('schema cache'))
}

export async function loadRiddleSetsAsync() {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('riddle_sets')
    .select('*')
    .order('updated_at', { ascending: false })

  if (!error && Array.isArray(data)) {
    return data.map(mapRiddleSetRow)
  }

  // Fallback กรณียังไม่ได้รัน SQL สร้างตาราง riddle_sets
  if (isMissingRiddleTableError(error)) {
    const fb = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', SETS_KEY)
      .maybeSingle()
    if (!fb.error && Array.isArray(fb.data?.value)) return fb.data.value
  }
  return []
}

export async function createRiddleSetAsync({
  ownerId = null,
  authorName = '',
  title,
  description = '',
  category = '',
  isPublic = false,
  items = [],
}) {
  if (!supabase) throw new Error('ยังไม่ได้เชื่อมต่อฐานข้อมูล')
  const validUuid = ownerId && /^[0-9a-f-]{36}$/i.test(String(ownerId)) ? ownerId : null

  let lastErr = null
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const { data, error } = await supabase
      .from('riddle_sets')
      .insert({
        owner_id: validUuid,
        author_name: String(authorName || '').trim(),
        title: String(title || '').trim() || 'ชุดคำถามกวนๆ',
        description: String(description || '').trim(),
        category: String(category || '').trim(),
        is_public: Boolean(isPublic),
        share_code: generateRiddleShareCode(),
        clone_count: 0,
        items: Array.isArray(items) ? items : [],
      })
      .select('*')
      .single()

    if (!error) return mapRiddleSetRow(data)
    lastErr = error
    if (error.code !== '23505') break
  }

  if (isMissingRiddleTableError(lastErr)) {
    throw new Error('กรุณารัน SQL สร้างตาราง riddle_sets ในฐานข้อมูลก่อนครับ')
  }
  throw lastErr
}

export async function updateRiddleSetAsync(id, patch) {
  if (!supabase) throw new Error('ยังไม่ได้เชื่อมต่อฐานข้อมูล')
  const payload = { updated_at: new Date().toISOString() }
  if (patch.title !== undefined) payload.title = String(patch.title || '').trim() || 'ชุดคำถามกวนๆ'
  if (patch.description !== undefined) payload.description = String(patch.description || '').trim()
  if (patch.category !== undefined) payload.category = String(patch.category || '').trim()
  if (patch.isPublic !== undefined) payload.is_public = Boolean(patch.isPublic)
  if (patch.shareCode !== undefined && patch.shareCode) payload.share_code = String(patch.shareCode).trim()
  if (patch.items !== undefined) payload.items = Array.isArray(patch.items) ? patch.items : []
  if (patch.cloneCount !== undefined) payload.clone_count = Number(patch.cloneCount) || 0

  const { data, error } = await supabase
    .from('riddle_sets')
    .update(payload)
    .eq('id', id)
    .select('*')
    .single()

  if (error) throw error
  return mapRiddleSetRow(data)
}

export async function deleteRiddleSetAsync(id) {
  if (!supabase) throw new Error('ยังไม่ได้เชื่อมต่อฐานข้อมูล')
  const { error } = await supabase.from('riddle_sets').delete().eq('id', id)
  if (error) throw error
}

export async function cloneRiddleSetAsync(source, { ownerId, authorName }) {
  const cloned = await createRiddleSetAsync({
    ownerId,
    authorName,
    title: `${source.title} (คัดลอก)`,
    description: source.description,
    category: source.category,
    isPublic: false,
    items: source.items || [],
  })
  await updateRiddleSetAsync(source.id, { cloneCount: (Number(source.cloneCount) || 0) + 1 }).catch(() => {})
  return cloned
}

export async function saveRiddleSetsAsync(sets) {
  if (!supabase) return sets
  const { error } = await supabase.from('system_settings').upsert({
    key: SETS_KEY,
    value: sets,
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
  return sets
}

// ====================================================
// Live Multiplayer Riddle Room (atomic rows in system_settings)
// ====================================================
export async function createRiddleRoomAsync({
  title,
  items = [],
  questionCount = 10,
  secondsPerQuestion = 30,
  apiKey = '',
  model = 'gemini-3.5-flash-lite',
}) {
  if (!supabase) throw new Error('ยังไม่ได้เชื่อมต่อฐานข้อมูล')
  const validItems = (items || []).filter((r) => String(r?.question || '').trim())
  const pin = generateRiddleShareCode()
  const room = {
    pin,
    title: String(title || '').trim() || 'คำถามกวนๆ',
    status: 'WAITING', // 'WAITING' | 'RUNNING' | 'FINISHED'
    questionCount: Math.min(Math.max(1, Number(questionCount) || 10), Math.max(1, validItems.length)),
    secondsPerQuestion: Math.max(5, Number(secondsPerQuestion) || 30),
    items: validItems,
    apiKey: String(apiKey || '').trim(),
    model: DEPRECATED_MODELS.has(model) ? 'gemini-3.5-flash-lite' : (model || 'gemini-3.5-flash-lite'),
    startedAt: null,
    finishedAt: null,
    createdAt: Date.now(),
  }

  const { error } = await supabase.from('system_settings').upsert({
    key: `riddle_room_${pin}`,
    value: room,
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
  return room
}

export async function getRiddleRoomAsync(pin) {
  if (!supabase || !pin) return null
  const clean = String(pin).trim()
  const { data, error } = await supabase
    .from('system_settings')
    .select('value')
    .eq('key', `riddle_room_${clean}`)
    .maybeSingle()
  if (error || !data?.value) return null
  return data.value
}

export async function updateRiddleRoomAsync(pin, patch) {
  if (!supabase || !pin) throw new Error('ยังไม่ได้เชื่อมต่อฐานข้อมูล')
  const current = await getRiddleRoomAsync(pin)
  if (!current) throw new Error('ไม่พบห้องเกมนี้')
  const next = { ...current, ...patch }
  const { error } = await supabase.from('system_settings').upsert({
    key: `riddle_room_${String(pin).trim()}`,
    value: next,
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
  return next
}

export async function upsertRiddlePlayerAsync(pin, player) {
  if (!supabase || !pin || !player?.id) throw new Error('ข้อมูลผู้เล่นไม่ครบ')
  const cleanPin = String(pin).trim()
  const payload = {
    id: player.id,
    name: String(player.name || '').trim() || 'ผู้เล่น',
    avatar: player.avatar || '',
    score: Number(player.score) || 0,
    answeredCount: Number(player.answeredCount) || 0,
    totalCount: Number(player.totalCount) || 0,
    status: player.status || 'WAITING', // 'WAITING' | 'PLAYING' | 'DONE'
    lastAnswerText: player.lastAnswerText || '',
    updatedAt: Date.now(),
  }
  const { error } = await supabase.from('system_settings').upsert({
    key: `riddle_p_${cleanPin}_${player.id}`,
    value: payload,
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
  return payload
}

export async function fetchRiddleRoomPlayersAsync(pin) {
  if (!supabase || !pin) return []
  const cleanPin = String(pin).trim()
  const { data, error } = await supabase
    .from('system_settings')
    .select('value')
    .like('key', `riddle_p_${cleanPin}_%`)
  if (error || !Array.isArray(data)) return []
  return data
    .map((r) => r.value)
    .filter(Boolean)
    .sort((a, b) => (b.score || 0) - (a.score || 0) || (b.answeredCount || 0) - (a.answeredCount || 0))
}

export const AI_RIDDLE_PROMPT = `ช่วยสร้างชุดคำถามกวนๆ / ปัญหาเชาวน์ภาษาไทยแบบไม่มีช้อยส์ จำนวน [ใส่จำนวนข้อ เช่น 10] ข้อ
แนวคำถาม: ตลก สร้างสรรค์ สุภาพ เหมาะสำหรับเล่นในห้องเรียนหรือกลุ่มเพื่อน

ข้อกำหนดสำคัญมาก: กรุณาจัดรูปแบบคำตอบตามแพทเทิร์นด้านล่างนี้เท่านั้น เพื่อให้ก๊อปวางลงระบบได้ทันที:

ข้อ 1. จระเข้หางขาดจะเป็นอะไร?
เฉลย: เป็นแผล
คำสำคัญ: แผล, เจ็บ, เลือดออก
คำใบ้: ไม่ต้องคิดลึก คิดตามความเป็นจริง

ข้อ 2. [คำถามข้อที่ 2]
เฉลย: [เฉลยสั้นๆ]
คำสำคัญ: [คำที่ยอมรับได้ คั่นด้วยลูกน้ำ]
คำใบ้: [คำใบ้สั้นๆ]

(ทำต่อเนื่องจนครบตามจำนวนข้อที่ระบุ)`

export function parseBulkRiddleText(rawText) {
  const cleaned = String(rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\*\*/g, '')
    .trim()
  if (!cleaned) return []

  const blocks = cleaned
    .split(/(?:^|\n)(?=(?:ข้อที่|ข้อ)\s*\d+|\d+[.)]\s)/)
    .map((b) => b.trim())
    .filter(Boolean)

  const parsed = []
  blocks.forEach((block) => {
    const numMatch = block.match(/^(?:ข้อที่|ข้อ)?\s*(\d+)[.)]?\s*/)
    const body = numMatch ? block.slice(numMatch[0].length).trim() : block
    const lines = body.split('\n').map((l) => l.trim()).filter(Boolean)

    let question = ''
    let answer = ''
    let keywords = []
    let hint = ''

    lines.forEach((line) => {
      const ansM = line.match(/^(?:เฉลย|คำตอบ)\s*[:：\-]?\s*(.+)$/i)
      const kwM = line.match(/^(?:คำสำคัญ|คีย์เวิร์ด|keywords?)\s*[:：\-]?\s*(.+)$/i)
      const hintM = line.match(/^(?:คำใบ้|ใบ้|hint)\s*[:：\-]?\s*(.+)$/i)

      if (ansM) {
        answer = ansM[1].trim()
      } else if (kwM) {
        keywords = kwM[1]
          .split(/[,،、]/)
          .map((s) => s.trim())
          .filter(Boolean)
      } else if (hintM) {
        hint = hintM[1].trim()
      } else {
        question = question ? `${question} ${line}` : line
      }
    })

    if (question && answer) {
      parsed.push({
        id: `r-imp-${Date.now()}-${parsed.length}-${Math.random().toString(36).slice(2, 5)}`,
        question,
        answer,
        keywords,
        hint,
      })
    }
  })

  return parsed
}

function normalizeThaiFuzzy(text) {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[\s.,!?()'"\-]+/g, '')
    // ตัดวรรณยุกต์ ไม้ไต่คู้ การันต์ และไม้หันอากาศที่มักพิมพ์สลับกัน (เช่น โตัะ / โต้ะ / โต๊ะ -> โตะ)
    .replace(/[\u0E31\u0E47-\u0E4E]/g, '')
    // ยุบตัวอักษรพิมพ์ซ้ำติดกัน (เช่น แผลลล -> แผล)
    .replace(/(.)\1+/g, '$1')
}

function localFallbackJudge(riddle, userAnswer) {
  const normUser = String(userAnswer || '').trim().toLowerCase().replace(/\s+/g, '')
  const fuzzyUser = normalizeThaiFuzzy(userAnswer)
  if (!fuzzyUser) {
    return {
      correct: false,
      mode: 'local',
      reaction: 'ยังไม่ตรงน้าา ลองคิดมุมกวนๆ ดูอีกที!',
    }
  }

  // แยกเฉลยหลักที่มีคำว่า "หรือ" / "/" / "," เช่น "โต๊ะ หรือ เก้าอี้"
  const answerParts = String(riddle.answer || '')
    .split(/\s*(?:หรือ|\/|,)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean)

  const candidates = [String(riddle.answer || '').trim(), ...answerParts, ...(Array.isArray(riddle.keywords) ? riddle.keywords : [])]
    .map((s) => String(s || '').trim())
    .filter(Boolean)

  const isHit = candidates.some((cand) => {
    const cleanCand = cand.toLowerCase().replace(/\s+/g, '')
    const fuzzyCand = normalizeThaiFuzzy(cand)
    if (!fuzzyCand) return false
    const exactMatch = cleanCand && (normUser.includes(cleanCand) || (normUser.length >= 2 && cleanCand.includes(normUser)))
    const fuzzyMatch =
      fuzzyUser === fuzzyCand ||
      fuzzyUser.includes(fuzzyCand) ||
      (fuzzyUser.length >= 2 && fuzzyCand.includes(fuzzyUser))
    return exactMatch || fuzzyMatch
  })

  if (isHit) {
    return {
      correct: true,
      mode: 'local',
      reaction: `ถูกต้องครับ! เฉลยคือ "${riddle.answer}" — ตอบได้กวนตรงใจเลย!`,
    }
  }
  return {
    correct: false,
    mode: 'local',
    reaction: 'ยังไม่ตรงน้าา ลองคิดมุมกวนๆ ดูอีกที หรือกดขอคำใบ้ได้เลย!',
  }
}

function parseJsonFromGemini(text) {
  const raw = String(text || '').trim()
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenced ? fenced[1].trim() : raw
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start >= 0 && end > start) {
    return JSON.parse(candidate.slice(start, end + 1))
  }
  return JSON.parse(candidate)
}

export async function judgeRiddleWithGemini({ riddle, userAnswer, apiKey, model = 'gemini-3.5-flash-lite' }) {
  const cleanKey = String(apiKey || '').trim()
  if (!cleanKey) {
    return localFallbackJudge(riddle, userAnswer)
  }
  const activeModel = DEPRECATED_MODELS.has(model) ? 'gemini-3.5-flash-lite' : (model || 'gemini-3.5-flash-lite')

  const prompt = `คุณคือพิธีกรเกม "คำถามกวนๆ" สไตล์สนุกสนาน เป็นกันเอง สุภาพเหมาะกับทุกวัย
หน้าที่ของคุณคือตรวจคำตอบของผู้เล่นแบบ "ดูความหมายและเจตนา" ไม่ยึดติดคำเป๊ะๆ

คำถาม: ${riddle.question}
เฉลยหลัก: ${riddle.answer}
คำสำคัญที่ยอมรับได้: ${(riddle.keywords || []).join(', ') || '-'}
คำตอบของผู้เล่น: ${userAnswer}

กติกาการตรวจ:
- ถ้าคำตอบของผู้เล่นมีความหมายตรงกับเฉลยหลัก หรือสื่อถึงใจความเดียวกัน (เช่น เฉลย "เป็นแผล" แต่ผู้เล่นตอบ "แผล", "น่าจะเป็นแผล", "คิดว่าเป็นแผล", "มีแผล", "หางเป็นแผล") ให้ถือว่า "correct": true
- ให้อภัยคำพิมพ์ผิด สะกดผิด พิมพ์ตัวอักษรซ้ำ หรือใช้วรรณยุกต์/สระคลาดเคลื่อนเล็กน้อย (เช่น ตอบ "โตัะ", "โต้ะ", "โตะ" แทน "โต๊ะ" หรือ "แผลล" แทน "แผล") ให้ถือว่า "correct": true
- ถ้าไม่ตรง ให้ถือว่า "correct": false และให้คำแซว/คำใบ้สั้นๆ ที่สนุก (ห้ามเฉลยคำตอบตรงๆ)

ตอบกลับเป็น JSON เท่านั้น ตามรูปแบบนี้:
{"correct": true หรือ false, "reaction": "ข้อความตอบกลับสั้นๆ 1-2 ประโยค สนุกและเป็นกันเอง"}`

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    activeModel
  )}:generateContent?key=${encodeURIComponent(cleanKey)}`

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.3,
          responseMimeType: 'application/json',
        },
      }),
    })

    if (!resp.ok) {
      const errBody = await resp.json().catch(() => ({}))
      recordGeminiCallResult(activeModel, {
        ok: false,
        httpStatus: resp.status,
        errorMessage: errBody?.error?.message || `HTTP ${resp.status}`,
      })
      return localFallbackJudge(riddle, userAnswer)
    }

    const json = await resp.json()
    recordGeminiCallResult(activeModel, {
      ok: true,
      httpStatus: resp.status,
      totalTokens: json?.usageMetadata?.totalTokenCount || 0,
    })
    const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || ''
    const parsed = parseJsonFromGemini(text)

    return {
      correct: Boolean(parsed.correct),
      mode: 'gemini',
      reaction: String(parsed.reaction || (parsed.correct ? 'ถูกต้องครับ!' : 'ยังไม่ใช่น้า ลองใหม่อีกที!')),
    }
  } catch {
    return localFallbackJudge(riddle, userAnswer)
  }
}

export async function generateRiddleWithGemini({ apiKey, model = 'gemini-3.5-flash-lite', existingQuestions = [] }) {
  const cleanKey = String(apiKey || '').trim()
  if (!cleanKey) {
    throw new Error('กรุณาใส่ API Key ของ Google AI Studio ก่อนเพื่อให้ AI คิดโจทย์ใหม่')
  }
  const activeModel = DEPRECATED_MODELS.has(model) ? 'gemini-3.5-flash-lite' : (model || 'gemini-3.5-flash-lite')

  const avoidList = existingQuestions.slice(-15).join(' | ')
  const prompt = `ช่วยคิด "คำถามกวนๆ / ปัญหาเชาวน์ภาษาไทย" ใหม่ 1 ข้อ ที่ตลก สร้างสรรค์ สุภาพ เหมาะสำหรับเล่นในห้องเรียนหรือกลุ่มเพื่อน (ห้ามซ้ำกับโจทย์เหล่านี้: ${avoidList || 'ไม่มี'})

ตอบกลับเป็น JSON เท่านั้น ตามรูปแบบนี้:
{
  "question": "คำถามกวนๆ ภาษาไทย",
  "answer": "เฉลยสั้นๆ ชัดเจน",
  "keywords": ["คำสำคัญ1", "คำสำคัญ2"],
  "hint": "คำใบ้สั้นๆ ที่ไม่เฉลยตรงๆ"
}`

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    activeModel
  )}:generateContent?key=${encodeURIComponent(cleanKey)}`

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.9,
        responseMimeType: 'application/json',
      },
    }),
  })

  if (!resp.ok) {
    const errBody = await resp.json().catch(() => ({}))
    const msg = errBody?.error?.message || `HTTP ${resp.status}`
    recordGeminiCallResult(activeModel, {
      ok: false,
      httpStatus: resp.status,
      errorMessage: msg,
    })
    throw new Error(`สร้างโจทย์จาก AI ไม่สำเร็จ: ${msg}`)
  }

  const json = await resp.json()
  recordGeminiCallResult(activeModel, {
    ok: true,
    httpStatus: resp.status,
    totalTokens: json?.usageMetadata?.totalTokenCount || 0,
  })
  const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || ''
  const parsed = parseJsonFromGemini(text)

  return {
    id: `r-ai-${Date.now()}`,
    question: String(parsed.question || '').trim(),
    answer: String(parsed.answer || '').trim(),
    keywords: Array.isArray(parsed.keywords) ? parsed.keywords : [],
    hint: String(parsed.hint || '').trim(),
  }
}

export async function chatWithSlideGemini({
  apiKey,
  model = 'gemini-3.5-flash-lite',
  deckTitle = '',
  slideContext = '',
  history = [],
  userMessage = '',
  imageDataUrl = '',
}) {
  const cleanKey = String(apiKey || '').trim()
  if (!cleanKey) {
    throw new Error('ยังไม่ได้ตั้งค่า Google AI Studio API Key (กรุณาใส่ Key ในหน้า คำถามกวนๆ AI หรือกดตั้งค่า Key)')
  }
  const activeModel = DEPRECATED_MODELS.has(model) ? 'gemini-3.5-flash-lite' : (model || 'gemini-3.5-flash-lite')

  const systemText = `คุณคือ "แว่นใหญ่" ผู้ช่วยสอน AI เพศชายประจำคลาส "${deckTitle || 'ห้องเรียน'}"
- พูดจาเป็นกันเอง สุภาพ ร่าเริง สไตล์ผู้ชาย ใช้คำแทนตัวว่า "ผม" ลงท้ายด้วย "ครับ" และเรียกผู้สอนว่า "ลูกพี่"
- อ้างอิงข้อมูลจากเนื้อหาสไลด์ที่ให้ด้านล่างเป็นหลัก
- สำคัญมาก: คำถามของลูกพี่มาจากการถอดเสียงพูดภาษาไทย (Speech-to-Text) ซึ่งมักสะกดคำศัพท์ภาษาอังกฤษเพี้ยนเป็นคำไทยตามเสียงอ่าน เช่น "ดี พลอย" หรือ "ดีพลอย" = Deploy, "เว็บแอฟ" = Web App, "เอชทีเอ็มแอล" = HTML, "ซีเอสเอส" = CSS, "เจเอส" = JS, "กิตฮับ" = GitHub ให้คุณเทียบเสียงอ่านกับคำศัพท์บนสไลด์เสมอแล้วตอบให้ตรงคำนั้นทันที!
- หากลูกพี่ถามนอกเหนือจากสไลด์ สามารถช่วยอธิบายเสริมได้สั้นๆ พร้อมบอกว่าเป็นการอธิบายเพิ่มเติม
- ตอบกระชับ ชัดเจน เป็นธรรมชาติ ประมาณ 2-4 ประโยคสั้นๆ ไม่เยิ่นเย้อ เพื่อให้สร้างเสียงพูดตอบกลับได้ไวและฟังง่าย
- เขียนคำทับศัพท์เป็นภาษาไทย (เช่น เว็บไซต์, เว็บแอป, โค้ด, สไลด์) และหลีกเลี่ยงการใส่วงเล็บคำภาษาอังกฤษ เพื่อให้เสียงพูดออกเสียงเป็นสำเนียงคนไทยแท้ 100%

เนื้อหาสไลด์อ้างอิง:
${slideContext || '(สไลด์นี้เป็นสื่อภาพหรือลิงก์ภายนอกที่ไม่มีข้อความกำกับ ให้ตอบตามชื่อวิชาและคำถามของลูกพี่)'}`

  const contents = []
  const recentHistory = Array.isArray(history) ? history.slice(-8) : []
  recentHistory.forEach((m) => {
    if (!m?.text) return
    contents.push({
      role: m.role === 'model' ? 'model' : 'user',
      parts: [{ text: String(m.text) }],
    })
  })

  const userParts = [{ text: String(userMessage || '').trim() }]
  if (imageDataUrl && imageDataUrl.startsWith('data:image/')) {
    const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/)
    if (match) {
      userParts.push({
        inlineData: {
          mimeType: match[1],
          data: match[2],
        },
      })
    }
  }
  contents.push({ role: 'user', parts: userParts })

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    activeModel
  )}:generateContent?key=${encodeURIComponent(cleanKey)}`

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemText }] },
      contents,
      generationConfig: {
        temperature: 0.5,
      },
    }),
  })

  if (!resp.ok) {
    const errBody = await resp.json().catch(() => ({}))
    const msg = errBody?.error?.message || `HTTP ${resp.status}`
    recordGeminiCallResult(activeModel, {
      ok: false,
      httpStatus: resp.status,
      errorMessage: msg,
    })
    throw new Error(`AI ตอบกลับไม่สำเร็จ: ${msg}`)
  }

  const json = await resp.json()
  recordGeminiCallResult(activeModel, {
    ok: true,
    httpStatus: resp.status,
    totalTokens: json?.usageMetadata?.totalTokenCount || 0,
  })

  const reply = json?.candidates?.[0]?.content?.parts?.[0]?.text || ''
  if (!reply.trim()) {
    throw new Error('AI ไม่ได้ส่งข้อความตอบกลับ')
  }
  return reply.trim()
}

function pcmBase64ToWavUrl(base64Pcm, sampleRate = 24000, numChannels = 1, bitsPerSample = 16) {
  const binary = atob(base64Pcm)
  const dataLen = binary.length
  const buffer = new ArrayBuffer(44 + dataLen)
  const view = new DataView(buffer)

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i))
    }
  }

  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + dataLen, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, numChannels, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * numChannels * (bitsPerSample / 8), true)
  view.setUint16(32, numChannels * (bitsPerSample / 8), true)
  view.setUint16(34, bitsPerSample, true)
  writeStr(36, 'data')
  view.setUint32(40, dataLen, true)

  const bytes = new Uint8Array(buffer, 44)
  for (let i = 0; i < dataLen; i += 1) {
    bytes[i] = binary.charCodeAt(i)
  }

  const blob = new Blob([buffer], { type: 'audio/wav' })
  return URL.createObjectURL(blob)
}

const ttsAudioCache = new Map()

export async function synthesizeThaiSpeechWithGemini({
  apiKey,
  text,
  voiceName = 'Puck',
}) {
  const cleanKey = String(apiKey || '').trim()
  if (!cleanKey) {
    throw new Error('ยังไม่ได้ตั้งค่า Google AI Studio API Key')
  }
  const cleanText = String(text || '').trim().slice(0, 1200)
  if (!cleanText) return ''

  const cacheKey = `${voiceName}::${cleanText}`
  if (ttsAudioCache.has(cacheKey)) {
    return ttsAudioCache.get(cacheKey)
  }

  const ttsModel = 'gemini-2.5-flash-preview-tts'
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${ttsModel}:generateContent?key=${encodeURIComponent(
    cleanKey
  )}`

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              text: `อ่านข้อความต่อไปนี้เป็นภาษาไทยแท้ด้วยสำเนียงคนไทยเจ้าของภาษา 100% (ห้ามใช้สำเนียงฝรั่ง) น้ำเสียงผู้ชายไทยที่สุภาพ เป็นมิตร ชัดถ้อยชัดคำ:\n${cleanText}`,
            },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    }),
  })

  if (!resp.ok) {
    const errBody = await resp.json().catch(() => ({}))
    throw new Error(errBody?.error?.message || `TTS HTTP ${resp.status}`)
  }

  const json = await resp.json()
  const part = json?.candidates?.[0]?.content?.parts?.find((p) => p?.inlineData?.data)
  if (!part?.inlineData?.data) {
    throw new Error('ไม่ได้รับไฟล์เสียงจาก Gemini TTS')
  }

  const mime = String(part.inlineData.mimeType || '')
  let resultUrl = ''
  if (mime.includes('wav') || mime.includes('mp3') || mime.includes('mpeg') || mime.includes('ogg')) {
    resultUrl = `data:${mime};base64,${part.inlineData.data}`
  } else {
    const rateMatch = mime.match(/rate=(\d+)/i)
    const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000
    resultUrl = pcmBase64ToWavUrl(part.inlineData.data, sampleRate)
  }

  if (resultUrl) {
    ttsAudioCache.set(cacheKey, resultUrl)
  }
  return resultUrl
}

export function preloadThaiSpeechWithGemini({ apiKey, text, voiceName = 'Puck' }) {
  if (!apiKey || !text) return
  synthesizeThaiSpeechWithGemini({ apiKey, text, voiceName }).catch(() => {})
}
