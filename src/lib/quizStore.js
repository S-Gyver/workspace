import { supabase } from './supabase'

function ensureSupabase() {
  if (!supabase) {
    throw new Error('ยังไม่ได้ตั้งค่าการเชื่อมต่อฐานข้อมูล')
  }
  return supabase
}

export function generateShareCode() {
  return String(Math.floor(1000 + Math.random() * 9000))
}

function mapQuizRow(row) {
  return {
    id: row.id,
    ownerId: row.teacher_id || null,
    title: row.title || 'ชุดคำถามไม่มีชื่อ',
    description: row.description || '',
    category: row.category || '',
    authorName: row.author_name || '',
    isPublic: Boolean(row.is_public),
    shareCode: row.share_code || '',
    sourceQuizId: row.source_quiz_id || null,
    cloneCount: Number(row.clone_count) || 0,
    questions: Array.isArray(row.questions) ? row.questions : [],
    defaultTimeMinutes: Number(row.default_time_minutes) || 15,
    passingPercent: Number(row.passing_percent) || 70,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export async function fetchMyQuizzesAsync(ownerId) {
  if (!supabase) return []
  let query = supabase.from('quizzes').select('*').order('updated_at', { ascending: false })
  if (ownerId) {
    query = query.eq('teacher_id', ownerId)
  }
  const { data, error } = await query
  if (error || !Array.isArray(data)) return []
  return data.map(mapQuizRow)
}

export async function fetchPublicQuizzesAsync() {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('quizzes')
    .select('*')
    .eq('is_public', true)
    .order('clone_count', { ascending: false })
    .order('updated_at', { ascending: false })
    .limit(100)
  if (error || !Array.isArray(data)) return []
  return data.map(mapQuizRow)
}

export async function findQuizByShareCodeAsync(code) {
  if (!supabase) return null
  const clean = String(code || '').trim().toUpperCase()
  if (!clean) return null
  const { data, error } = await supabase
    .from('quizzes')
    .select('*')
    .eq('share_code', clean)
    .maybeSingle()
  if (error || !data) return null
  return mapQuizRow(data)
}

export async function createQuizAsync({
  ownerId = null,
  authorName = '',
  title,
  description = '',
  category = '',
  isPublic = false,
  questions = [],
  defaultTimeMinutes = 15,
  passingPercent = 70,
  sourceQuizId = null,
}) {
  const sb = ensureSupabase()
  let lastError = null
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const { data, error } = await sb
      .from('quizzes')
      .insert({
        teacher_id: ownerId || null,
        author_name: String(authorName || '').trim(),
        title: String(title || '').trim() || 'ชุดคำถามใหม่',
        description: String(description || '').trim(),
        category: String(category || '').trim(),
        is_public: Boolean(isPublic),
        share_code: generateShareCode(),
        source_quiz_id: sourceQuizId || null,
        clone_count: 0,
        questions: Array.isArray(questions) ? questions : [],
        default_time_minutes: Number(defaultTimeMinutes) || 15,
        passing_percent: Number(passingPercent) || 70,
      })
      .select('*')
      .single()

    if (!error) return mapQuizRow(data)
    lastError = error
    if (error.code !== '23505') break
  }

  throw lastError
}

export async function updateQuizAsync(quizId, patch) {
  const sb = ensureSupabase()
  const payload = { updated_at: new Date().toISOString() }
  if (patch.title !== undefined) payload.title = String(patch.title || '').trim()
  if (patch.description !== undefined) payload.description = String(patch.description || '').trim()
  if (patch.category !== undefined) payload.category = String(patch.category || '').trim()
  if (patch.authorName !== undefined) payload.author_name = String(patch.authorName || '').trim()
  if (patch.isPublic !== undefined) payload.is_public = Boolean(patch.isPublic)
  if (patch.shareCode !== undefined && patch.shareCode) payload.share_code = String(patch.shareCode).trim().toUpperCase()
  if (patch.questions !== undefined) payload.questions = patch.questions
  if (patch.defaultTimeMinutes !== undefined) {
    payload.default_time_minutes = Number(patch.defaultTimeMinutes) || 15
  }
  if (patch.passingPercent !== undefined) {
    payload.passing_percent = Number(patch.passingPercent) || 70
  }

  const { data, error } = await sb
    .from('quizzes')
    .update(payload)
    .eq('id', quizId)
    .select('*')
    .single()

  if (error) throw error
  return mapQuizRow(data)
}

export async function cloneQuizToMyBankAsync(sourceQuiz, { ownerId, authorName }) {
  const sb = ensureSupabase()
  const cloned = await createQuizAsync({
    ownerId,
    authorName,
    title: `${sourceQuiz.title} (คัดลอก)`,
    description: sourceQuiz.description,
    category: sourceQuiz.category,
    isPublic: false,
    questions: sourceQuiz.questions || [],
    defaultTimeMinutes: sourceQuiz.defaultTimeMinutes,
    passingPercent: sourceQuiz.passingPercent,
    sourceQuizId: sourceQuiz.id,
  })

  // เพิ่มยอดนับ clone_count ของชุดต้นฉบับ
  await sb
    .from('quizzes')
    .update({ clone_count: (Number(sourceQuiz.cloneCount) || 0) + 1 })
    .eq('id', sourceQuiz.id)

  return cloned
}

export async function deleteQuizAsync(quizId) {
  const sb = ensureSupabase()
  const { error } = await sb.from('quizzes').delete().eq('id', quizId)
  if (error) throw error
}

// ====================================================
// Per-Classroom Scoring Sessions (exam_sessions)
// ====================================================
const AC_TAG_RE = /\s*\[\[ac:(off|lock|warn|strict3)\]\]\s*$/

export function decodeSessionTitle(rawTitle) {
  const str = String(rawTitle || '').trim()
  const m = str.match(AC_TAG_RE)
  if (!m) {
    return {
      title: str || 'ชุดเก็บคะแนน',
      antiCheatMode: 'off',
    }
  }
  return {
    title: str.replace(AC_TAG_RE, '').trim() || 'ชุดเก็บคะแนน',
    antiCheatMode: m[1],
  }
}

export function encodeSessionTitle(cleanTitle, antiCheatMode = 'off') {
  const base = String(cleanTitle || '').replace(AC_TAG_RE, '').trim() || 'ชุดเก็บคะแนน'
  if (antiCheatMode === 'lock' || antiCheatMode === 'warn' || antiCheatMode === 'strict3') {
    return `${base} [[ac:${antiCheatMode}]]`
  }
  return base
}

function extractFocusGuardFromAnswers(rawAnswers) {
  const list = Array.isArray(rawAnswers) ? rawAnswers : []
  let meta = null
  let realCount = 0
  for (const item of list) {
    if (item && item.__meta === 'focus_guard') {
      meta = item
    } else if (item) {
      realCount += 1
    }
  }
  return {
    answeredCount: realCount,
    tabSwitches: Number(meta?.switches) || 0,
    lastViolationReason: meta?.lastReason || '',
    locked: Boolean(meta?.locked),
    unlockCode: String(meta?.unlockCode || ''),
    autoSubmitted: Boolean(meta?.autoSubmitted),
  }
}

function mergeFocusGuardIntoAnswers(answersArray, focusGuard) {
  const clean = (Array.isArray(answersArray) ? answersArray : []).filter(
    (item) => !(item && item.__meta === 'focus_guard')
  )
  if (
    focusGuard &&
    (Number(focusGuard.switches) > 0 || focusGuard.locked || focusGuard.autoSubmitted)
  ) {
    clean.push({
      __meta: 'focus_guard',
      switches: Number(focusGuard.switches) || 0,
      lastReason: String(focusGuard.lastReason || ''),
      locked: Boolean(focusGuard.locked),
      unlockCode: String(focusGuard.unlockCode || ''),
      autoSubmitted: Boolean(focusGuard.autoSubmitted),
      updatedAt: new Date().toISOString(),
    })
  }
  return clean
}

function mapSessionRow(row) {
  const decoded = decodeSessionTitle(row.title)
  return {
    id: row.id,
    quizId: row.quiz_id,
    classroomId: row.classroom_id,
    pinCode: row.pin_code || '',
    title: decoded.title,
    antiCheatMode: decoded.antiCheatMode,
    status: row.status || 'WAITING',
    questionCount: Number(row.question_count) || 20,
    timeMinutes: Number(row.time_minutes) || 15,
    passingPercent: Number(row.passing_percent) || 70,
    maxScore: Number(row.max_score) || 10,
    createdAt: row.created_at,
  }
}

export async function fetchClassroomSessionsAsync(classroomId) {
  if (!supabase || !classroomId) return []
  const { data, error } = await supabase
    .from('exam_sessions')
    .select('*')
    .eq('classroom_id', classroomId)
    .order('created_at', { ascending: false })
  if (error || !Array.isArray(data)) return []
  return data.map(mapSessionRow)
}

export async function createClassroomSessionAsync({
  classroomId,
  quizId,
  title,
  questionCount = 20,
  timeMinutes = 15,
  passingPercent = 70,
  maxScore = 10,
  antiCheatMode = 'lock',
}) {
  const sb = ensureSupabase()
  let lastError = null
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const { data, error } = await sb
      .from('exam_sessions')
      .insert({
        classroom_id: classroomId,
        quiz_id: quizId,
        pin_code: generateShareCode(),
        title: encodeSessionTitle(title, antiCheatMode),
        status: 'WAITING',
        question_count: Math.max(1, Number(questionCount) || 10),
        time_minutes: Math.max(1, Number(timeMinutes) || 15),
        passing_percent: Math.min(100, Math.max(1, Number(passingPercent) || 70)),
        max_score: Math.max(1, Number(maxScore) || 10),
      })
      .select('*')
      .single()

    if (!error) return mapSessionRow(data)
    lastError = error
    if (error.code !== '23505') break
  }
  throw lastError
}

export async function updateClassroomSessionAsync(sessionId, patch) {
  const sb = ensureSupabase()
  const payload = {}
  if (patch.title !== undefined || patch.antiCheatMode !== undefined) {
    let baseTitle = patch.title
    let mode = patch.antiCheatMode
    if (baseTitle === undefined || mode === undefined) {
      const { data: current } = await sb
        .from('exam_sessions')
        .select('title')
        .eq('id', sessionId)
        .maybeSingle()
      const decoded = decodeSessionTitle(current?.title)
      if (baseTitle === undefined) baseTitle = decoded.title
      if (mode === undefined) mode = decoded.antiCheatMode
    }
    payload.title = encodeSessionTitle(baseTitle, mode)
  }
  if (patch.quizId !== undefined && patch.quizId) payload.quiz_id = patch.quizId
  if (patch.questionCount !== undefined) payload.question_count = Math.max(1, Number(patch.questionCount) || 10)
  if (patch.timeMinutes !== undefined) payload.time_minutes = Math.max(1, Number(patch.timeMinutes) || 15)
  if (patch.passingPercent !== undefined) {
    payload.passing_percent = Math.min(100, Math.max(1, Number(patch.passingPercent) || 70))
  }
  if (patch.maxScore !== undefined) payload.max_score = Math.max(1, Number(patch.maxScore) || 10)
  if (patch.status !== undefined) payload.status = patch.status
  if (patch.pinCode !== undefined && patch.pinCode) payload.pin_code = String(patch.pinCode).trim()

  const { data, error } = await sb
    .from('exam_sessions')
    .update(payload)
    .eq('id', sessionId)
    .select('*')
    .single()

  if (error) throw error
  return mapSessionRow(data)
}

export async function deleteClassroomSessionAsync(sessionId) {
  const sb = ensureSupabase()
  if (!sessionId) return
  // ลบข้อมูลผู้เข้าร่วม (รวมรูปโปรไฟล์) ของห้องนี้ก่อนเสมอเพื่อไม่ให้ค้างในฐานข้อมูล
  await sb.from('exam_attempts').delete().eq('session_id', sessionId)
  const { error } = await sb.from('exam_sessions').delete().eq('id', sessionId)
  if (error) throw error
}

/**
 * กวาดล้างห้องโหมดเล่นสด (classroom_id IS NULL) ที่ถูกปิดแท็บทิ้งไว้เกินกำหนด (ค่าเริ่มต้น 24 ชม.)
 */
export async function cleanupStaleQuickPlaySessionsAsync(maxAgeHours = 24) {
  if (!supabase) return 0
  try {
    const cutoffIso = new Date(Date.now() - Math.max(1, maxAgeHours) * 60 * 60 * 1000).toISOString()
    const { data: staleRows } = await supabase
      .from('exam_sessions')
      .select('id')
      .is('classroom_id', null)
      .lt('created_at', cutoffIso)
      .limit(50)

    const ids = (staleRows || []).map((r) => r.id).filter(Boolean)
    if (ids.length === 0) return 0

    await supabase.from('exam_attempts').delete().in('session_id', ids)
    await supabase.from('exam_sessions').delete().in('id', ids)
    return ids.length
  } catch {
    return 0
  }
}

// ====================================================
// Live Exam Session & Attempts (exam_sessions + exam_attempts)
// ====================================================
export async function getQuizByIdAsync(quizId) {
  if (!supabase || !quizId) return null
  const { data, error } = await supabase
    .from('quizzes')
    .select('*')
    .eq('id', quizId)
    .maybeSingle()
  if (error || !data) return null
  return mapQuizRow(data)
}

export async function findExamSessionByPinAsync(pinCode) {
  if (!supabase) return null
  const clean = String(pinCode || '').trim().toUpperCase()
  if (!clean) return null
  const { data, error } = await supabase
    .from('exam_sessions')
    .select('*')
    .eq('pin_code', clean)
    .maybeSingle()
  if (error || !data) return null
  return {
    ...mapSessionRow(data),
    startedAt: data.started_at || null,
    finishedAt: data.finished_at || null,
  }
}

export async function getExamSessionByIdAsync(sessionId) {
  if (!supabase || !sessionId) return null
  const { data, error } = await supabase
    .from('exam_sessions')
    .select('*')
    .eq('id', sessionId)
    .maybeSingle()
  if (error || !data) return null
  return {
    ...mapSessionRow(data),
    startedAt: data.started_at || null,
    finishedAt: data.finished_at || null,
  }
}

export async function setExamSessionStatusAsync(sessionId, status) {
  const sb = ensureSupabase()
  const payload = { status }
  if (status === 'RUNNING') {
    payload.started_at = new Date().toISOString()
    payload.finished_at = null
  } else if (status === 'FINISHED') {
    payload.finished_at = new Date().toISOString()
  } else if (status === 'WAITING') {
    payload.started_at = null
    payload.finished_at = null
  }
  const { data, error } = await sb
    .from('exam_sessions')
    .update(payload)
    .eq('id', sessionId)
    .select('*')
    .single()
  if (error) throw error
  return {
    ...mapSessionRow(data),
    startedAt: data.started_at || null,
    finishedAt: data.finished_at || null,
  }
}

export async function fetchSessionAttemptsAsync(sessionId) {
  if (!supabase || !sessionId) return []
  const { data, error } = await supabase
    .from('exam_attempts')
    .select('*')
    .eq('session_id', sessionId)
    .order('joined_at', { ascending: true })
  if (error || !Array.isArray(data)) return []
  return data.map((row) => {
    const fg = extractFocusGuardFromAnswers(row.answers)
    return {
      id: row.id,
      sessionId: row.session_id,
      studentId: row.student_id || null,
      studentName: row.student_name || '',
      studentAvatar: row.student_avatar || '',
      status: row.status || 'WAITING',
      rawScore: Number(row.raw_score) || 0,
      rawTotal: Number(row.raw_total) || 0,
      answeredCount: fg.answeredCount,
      tabSwitches: fg.tabSwitches,
      lastViolationReason: fg.lastViolationReason,
      locked: fg.locked,
      unlockCode: fg.unlockCode,
      autoSubmitted: fg.autoSubmitted,
      scaledScore: Number(row.scaled_score) || 0,
      percent: Number(row.percent) || 0,
      isPassed: Boolean(row.is_passed),
      joinedAt: row.joined_at,
      submittedAt: row.submitted_at,
    }
  })
}

export async function joinExamSessionAsync({ sessionId, studentId = null, studentName, studentAvatar = '' }) {
  const sb = ensureSupabase()
  // ถ้ามี studentId และเคยเข้าร่วมรอบนี้แล้ว ให้ดึง attempt เดิมมาใช้ต่อ
  if (studentId) {
    const { data: existing } = await sb
      .from('exam_attempts')
      .select('*')
      .eq('session_id', sessionId)
      .eq('student_id', studentId)
      .maybeSingle()
    if (existing) {
      const fg = extractFocusGuardFromAnswers(existing.answers)
      return {
        ok: true,
        attempt: {
          id: existing.id,
          sessionId: existing.session_id,
          studentId: existing.student_id,
          studentName: existing.student_name,
          studentAvatar: existing.student_avatar || '',
          status: existing.status,
          rawScore: Number(existing.raw_score) || 0,
          rawTotal: Number(existing.raw_total) || 0,
          scaledScore: Number(existing.scaled_score) || 0,
          percent: Number(existing.percent) || 0,
          isPassed: Boolean(existing.is_passed),
          tabSwitches: fg.tabSwitches,
          lastViolationReason: fg.lastViolationReason,
          locked: fg.locked,
          unlockCode: fg.unlockCode,
        },
      }
    }
  }

  const { data, error } = await sb
    .from('exam_attempts')
    .insert({
      session_id: sessionId,
      student_id: studentId || null,
      student_name: String(studentName || '').trim() || 'ผู้เข้าร่วม',
      student_avatar: studentAvatar || '',
      status: 'WAITING',
    })
    .select('*')
    .single()

  if (error) {
    if (error.code === '23505') {
      return { ok: false, error: 'ชื่อนี้มีคนเลือกเข้าห้องไปแล้ว กรุณาเลือกชื่อของตัวเอง' }
    }
    return { ok: false, error: error.message }
  }

  return {
    ok: true,
    attempt: {
      id: data.id,
      sessionId: data.session_id,
      studentId: data.student_id,
      studentName: data.student_name,
      studentAvatar: data.student_avatar || '',
      status: data.status,
      rawScore: 0,
      rawTotal: 0,
      scaledScore: 0,
      percent: 0,
      isPassed: false,
    },
  }
}

export async function updateExamAttemptProgressAsync(attemptId, { totalCount, answers, focusGuard = null }) {
  if (!supabase || !attemptId) return
  await supabase
    .from('exam_attempts')
    .update({
      status: 'RUNNING',
      raw_total: Number(totalCount) || 0,
      answers: mergeFocusGuardIntoAnswers(answers, focusGuard),
    })
    .eq('id', attemptId)
    .neq('status', 'SUBMITTED')
}

export async function submitExamAttemptAsync(
  attemptId,
  { rawScore, rawTotal, scaledScore, percent, isPassed, answers, focusGuard = null }
) {
  const sb = ensureSupabase()
  const { data, error } = await sb
    .from('exam_attempts')
    .update({
      status: 'SUBMITTED',
      raw_score: Number(rawScore) || 0,
      raw_total: Number(rawTotal) || 0,
      scaled_score: Number(scaledScore) || 0,
      percent: Number(percent) || 0,
      is_passed: Boolean(isPassed),
      answers: mergeFocusGuardIntoAnswers(answers, focusGuard),
      submitted_at: new Date().toISOString(),
    })
    .eq('id', attemptId)
    .select('*')
    .single()

  if (error) throw error
  return data
}

export async function retryExamAttemptAsync(attemptId, { totalCount, focusGuard = null }) {
  const sb = ensureSupabase()
  const { data, error } = await sb
    .from('exam_attempts')
    .update({
      status: 'RUNNING',
      raw_score: 0,
      raw_total: Number(totalCount) || 0,
      scaled_score: 0,
      percent: 0,
      is_passed: false,
      submitted_at: null,
      answers: mergeFocusGuardIntoAnswers([], focusGuard),
    })
    .eq('id', attemptId)
    .select('*')
    .single()

  if (error) throw error
  return data
}

export async function clearSessionAttemptsAsync(sessionId) {
  const sb = ensureSupabase()
  const { error } = await sb.from('exam_attempts').delete().eq('session_id', sessionId)
  if (error) throw error
}

export async function getExamAttemptFocusGuardAsync(attemptId) {
  if (!supabase || !attemptId) return null
  const { data, error } = await supabase
    .from('exam_attempts')
    .select('status, answers')
    .eq('id', attemptId)
    .maybeSingle()
  if (error || !data) return null
  return {
    status: data.status,
    ...extractFocusGuardFromAnswers(data.answers),
  }
}

export async function unlockExamAttemptAsync(attemptId) {
  const sb = ensureSupabase()
  const { data, error } = await sb
    .from('exam_attempts')
    .select('answers')
    .eq('id', attemptId)
    .maybeSingle()
  if (error) throw error
  const fg = extractFocusGuardFromAnswers(data?.answers)
  const nextAnswers = mergeFocusGuardIntoAnswers(data?.answers, {
    switches: fg.tabSwitches,
    lastReason: fg.lastViolationReason,
    locked: false,
    unlockCode: '',
    autoSubmitted: fg.autoSubmitted,
  })
  const { error: upErr } = await sb
    .from('exam_attempts')
    .update({ answers: nextAnswers })
    .eq('id', attemptId)
  if (upErr) throw upErr
}

/**
 * แปลงข้อความคำถาม 4 ตัวเลือกเป็นอาร์เรย์คำถาม
 * รองรับทั้ง:
 * 1) รูปแบบจาก Gemini/AI (ตัวเลือกเรียงบรรทัดเดียว A.a B.b C.c D.d + "คำตอบ C.c" หรือ "เฉลย C" ใต้แต่ละข้อ)
 * 2) รูปแบบ 2 ส่วน (ส่วนที่ 1: โจทย์และตัวเลือก + ส่วนที่ 2: เฉลยคำตอบ)
 * 3) ตัวเลือก A-D หรือ ก-ง ทั้งแบบบรรทัดเดียวและแยกบรรทัด (รองรับ **ตัวหนา** จาก Markdown)
 */
export function parseBulkQuizText(rawText) {
  const cleaned = String(rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\*\*/g, '')
    .trim()
  if (!cleaned) return []

  const letterToIdx = {
    A: 0, B: 1, C: 2, D: 3,
    ก: 0, ข: 1, ค: 2, ง: 3,
  }

  // เช็กว่ามีส่วนเฉลยแยกท้ายไฟล์ (ส่วนที่ 2 / เฉลยคำตอบ) หรือไม่
  const part2Match = cleaned.match(/(?:^|\n)[=\-\s]*(?:ส่วนที่\s*2|เฉลยคำตอบ)\b[^\n]*/i)
  const qPart = part2Match ? cleaned.slice(0, part2Match.index).trim() : cleaned
  const aPart = part2Match ? cleaned.slice(part2Match.index).trim() : ''

  const answerMap = {}
  if (aPart) {
    aPart.split('\n').forEach((line) => {
      const m = line.trim().match(/^(\d+)[.)\s]+([A-Da-dก-ง])(?:\s*[.)]?\s*(.*))?$/)
      if (m) {
        const num = Number(m[1])
        const idx = letterToIdx[m[2].toUpperCase()] ?? letterToIdx[m[2]]
        if (idx !== undefined) {
          answerMap[num] = {
            answerIndex: idx,
            explanation: (m[3] || '').trim(),
          }
        }
      }
    })
  }

  // แยกแต่ละข้อตาม "ข้อ 1.", "ข้อที่ 1", หรือ "1." ที่ขึ้นต้นบรรทัด
  const blocks = qPart
    .split(/(?:^|\n)(?=(?:ข้อที่|ข้อ)\s*\d+|\d+[.)]\s)/)
    .map((b) => b.trim())
    .filter(Boolean)

  const parsed = []
  blocks.forEach((block) => {
    const numMatch = block.match(/^(?:ข้อที่|ข้อ)?\s*(\d+)[.)]?\s*/)
    const qNum = numMatch ? Number(numMatch[1]) : parsed.length + 1
    const body = numMatch ? block.slice(numMatch[0].length).trim() : block

    // แตกบรรทัดที่มีตัวเลือกเรียงกัน เช่น "A.a B.b C.c D.d" ให้เป็นบรรทัดละตัวเลือก
    const rawLines = body.split('\n')
    const expandedLines = []
    rawLines.forEach((line) => {
      const trimmed = line.trim()
      if (/^[A-Da-dก-ง][.)]/.test(trimmed) && /\s+[B-Db-dข-ง][.)]/.test(trimmed)) {
        const parts = trimmed.split(/\s+(?=[A-Da-dก-ง][.)])/)
        parts.forEach((p) => expandedLines.push(p.trim()))
      } else {
        expandedLines.push(line)
      }
    })

    const qLines = []
    const choices = ['', '', '', '']
    let currentChoice = -1
    let inlineAnswerIdx = null
    let inlineExplanation = ''

    expandedLines.forEach((line) => {
      const trimmed = line.trim()
      if (!trimmed) return
      if (/^=+$/.test(trimmed) || /^ส่วนที่\s*1/i.test(trimmed)) return

      // ตรวจจับบรรทัดคำตอบใต้ข้อ เช่น "คำตอบ C.c", "คำตอบ: A", "เฉลย B (อธิบาย)", "Answer: D"
      const ansMatch = trimmed.match(
        /^(?:คำตอบที่ถูก(?:ต้อง)?|คำตอบ|เฉลยคำตอบ|เฉลย|answer)\s*[:：\-]?\s*([A-Da-dก-ง])(?:[.)]\s*(.*)|\s+(.*))?$/i
      )
      if (ansMatch) {
        const key = ansMatch[1]
        const idx = letterToIdx[key.toUpperCase()] ?? letterToIdx[key]
        if (idx !== undefined) {
          inlineAnswerIdx = idx
          const extra = (ansMatch[2] || ansMatch[3] || '').trim()
          if (extra) inlineExplanation = extra
        }
        currentChoice = -1
        return
      }

      // ตรวจจับบรรทัดคำอธิบายแยก เช่น "คำอธิบาย: ..."
      const expMatch = trimmed.match(/^(?:คำอธิบาย|เหตุผล|explanation)\s*[:：\-]?\s*(.+)$/i)
      if (expMatch) {
        inlineExplanation = expMatch[1].trim()
        currentChoice = -1
        return
      }

      // ตรวจจับตัวเลือก A. / B. / C. / D. (มีหรือไม่มีเว้นวรรคหลังจุดก็ได้ เช่น "A.a")
      const choiceMatch = trimmed.match(/^([A-Da-dก-ง])[.)]\s*(.*)$/)
      if (choiceMatch) {
        const key = choiceMatch[1]
        const idx = letterToIdx[key.toUpperCase()] ?? letterToIdx[key]
        if (idx !== undefined) {
          currentChoice = idx
          choices[idx] = choiceMatch[2].trim()
          return
        }
      }

      if (currentChoice >= 0) {
        choices[currentChoice] = `${choices[currentChoice]} ${trimmed}`.trim()
      } else {
        qLines.push(line)
      }
    })

    const prompt = qLines.join('\n').trim()
    if (prompt && choices.some((c) => c)) {
      const finalAnsIdx = inlineAnswerIdx ?? answerMap[qNum]?.answerIndex ?? 0
      // ถ้าข้อความหลัง "คำตอบ C.c" เหมือนตัวเลือก C เป๊ะ ไม่ต้องใส่ซ้ำเป็นคำอธิบาย
      const chosenText = (choices[finalAnsIdx] || '').trim()
      const cleanExplanation =
        inlineExplanation && inlineExplanation.toLowerCase() !== chosenText.toLowerCase()
          ? inlineExplanation
          : (answerMap[qNum]?.explanation || '')

      parsed.push({
        id: `q-${Date.now()}-${parsed.length}-${Math.random().toString(36).slice(2, 5)}`,
        prompt,
        choices,
        answerIndex: finalAnsIdx,
        explanation: cleanExplanation,
      })
    }
  })

  return parsed
}
