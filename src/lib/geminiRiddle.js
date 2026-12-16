import { supabase } from './supabase'

const API_KEY_STORAGE = 'gyver_gemini_api_key'
const MODEL_STORAGE = 'gyver_gemini_model'

export const GEMINI_MODELS = [
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (แนะนำ • เร็วและฉลาด)' },
  { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite (เร็วมาก • ประหยัดโควต้า)' },
  { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
]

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
    return localStorage.getItem(MODEL_STORAGE) || 'gemini-2.5-flash'
  } catch {
    return 'gemini-2.5-flash'
  }
}

export function saveGeminiModel(model) {
  try {
    localStorage.setItem(MODEL_STORAGE, model || 'gemini-2.5-flash')
  } catch {
    // ignore
  }
}

export async function loadRiddlesAsync() {
  if (!supabase) return STARTER_RIDDLES
  const { data, error } = await supabase
    .from('system_settings')
    .select('value')
    .eq('key', 'gyver_riddles_bank')
    .maybeSingle()
  if (error || !Array.isArray(data?.value) || data.value.length === 0) {
    return STARTER_RIDDLES
  }
  return data.value
}

export async function saveRiddlesAsync(riddles) {
  if (!supabase) return riddles
  const { error } = await supabase.from('system_settings').upsert({
    key: 'gyver_riddles_bank',
    value: riddles,
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
  return riddles
}

function localFallbackJudge(riddle, userAnswer) {
  const normUser = String(userAnswer || '').trim().toLowerCase().replace(/\s+/g, '')
  const normAns = String(riddle.answer || '').trim().toLowerCase().replace(/\s+/g, '')
  const keywords = Array.isArray(riddle.keywords) ? riddle.keywords : []

  const hitAnswer = normAns && (normUser.includes(normAns) || normAns.includes(normUser))
  const hitKeyword = keywords.some((kw) => {
    const cleanKw = String(kw || '').trim().toLowerCase().replace(/\s+/g, '')
    return cleanKw && normUser.includes(cleanKw)
  })

  if (hitAnswer || hitKeyword) {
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

/**
 * ใช้ Google AI Studio (Gemini API) ตรวจคำตอบแบบเข้าใจความหมาย (Semantic)
 * เช่น เฉลย "เป็นแผล" แต่ผู้เล่นตอบ "แผล", "น่าจะเป็นแผล", "คิดว่าเป็นแผล" -> ให้ถูกหมด!
 */
export async function judgeRiddleWithGemini({ riddle, userAnswer, apiKey, model = 'gemini-2.5-flash' }) {
  const cleanKey = String(apiKey || '').trim()
  if (!cleanKey) {
    return localFallbackJudge(riddle, userAnswer)
  }

  const prompt = `คุณคือพิธีกรเกม "คำถามกวนๆ" สไตล์สนุกสนาน เป็นกันเอง สุภาพเหมาะกับทุกวัย
หน้าที่ของคุณคือตรวจคำตอบของผู้เล่นแบบ "ดูความหมายและเจตนา" ไม่ยึดติดคำเป๊ะๆ

คำถาม: ${riddle.question}
เฉลยหลัก: ${riddle.answer}
คำสำคัญที่ยอมรับได้: ${(riddle.keywords || []).join(', ') || '-'}
คำตอบของผู้เล่น: ${userAnswer}

กติกาการตรวจ:
- ถ้าคำตอบของผู้เล่นมีความหมายตรงกับเฉลยหลัก หรือสื่อถึงใจความเดียวกัน (เช่น เฉลย "เป็นแผล" แต่ผู้เล่นตอบ "แผล", "น่าจะเป็นแผล", "คิดว่าเป็นแผล", "มีแผล", "หางเป็นแผล") ให้ถือว่า "correct": true
- ถ้าไม่ตรง ให้ถือว่า "correct": false และให้คำแซว/คำใบ้สั้นๆ ที่สนุก (ห้ามเฉลยคำตอบตรงๆ)

ตอบกลับเป็น JSON เท่านั้น ตามรูปแบบนี้:
{"correct": true หรือ false, "reaction": "ข้อความตอบกลับสั้นๆ 1-2 ประโยค สนุกและเป็นกันเอง"}`

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(cleanKey)}`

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
    const msg = errBody?.error?.message || `HTTP ${resp.status}`
    throw new Error(`เรียก Google AI Studio ไม่สำเร็จ: ${msg}`)
  }

  const json = await resp.json()
  const text = json?.candidates?.[0]?.content?.parts?.[0]?.text || ''
  const parsed = parseJsonFromGemini(text)

  return {
    correct: Boolean(parsed.correct),
    mode: 'gemini',
    reaction: String(parsed.reaction || (parsed.correct ? 'ถูกต้องครับ!' : 'ยังไม่ใช่น้า ลองใหม่อีกที!')),
  }
}

/**
 * ให้ Google AI Studio คิดคำถามกวนๆ ใหม่ 1 ข้อแบบสุภาพ สนุก เล่นได้ทุกวัย
 */
export async function generateRiddleWithGemini({ apiKey, model = 'gemini-2.5-flash', existingQuestions = [] }) {
  const cleanKey = String(apiKey || '').trim()
  if (!cleanKey) {
    throw new Error('กรุณาใส่ API Key ของ Google AI Studio ก่อนเพื่อให้ AI คิดโจทย์ใหม่')
  }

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
    model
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
    throw new Error(`สร้างโจทย์จาก AI ไม่สำเร็จ: ${msg}`)
  }

  const json = await resp.json()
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
