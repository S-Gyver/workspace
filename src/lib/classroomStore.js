import { supabase } from './supabase'

function ensureSupabase() {
  if (!supabase) {
    throw new Error('ยังไม่ได้ตั้งค่าการเชื่อมต่อฐานข้อมูล')
  }
  return supabase
}

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10)
}

export function getStudentDevices(student) {
  if (!student) return []
  if (Array.isArray(student.devices) && student.devices.length > 0) {
    return student.devices
  }
  if (student.deviceId || student.device_id) {
    return [
      {
        deviceId: student.deviceId || student.device_id,
        deviceLabel: student.deviceLabel || student.device_label || 'Device',
      },
    ]
  }
  return []
}

export function studentHasDevice(student, deviceId) {
  if (!student || !deviceId) return false
  return getStudentDevices(student).some((d) => d.deviceId === deviceId)
}

function mapStudentRow(row) {
  const devices = Array.isArray(row.devices) && row.devices.length > 0
    ? row.devices
    : row.device_id
    ? [{ deviceId: row.device_id, deviceLabel: row.device_label || 'Device' }]
    : []

  return {
    id: row.id,
    classroomId: row.classroom_id,
    no: row.student_no ?? 1,
    classLevel: row.class_level || '',
    nickname: row.nickname,
    fullName: row.full_name || row.nickname,
    avatar: row.avatar_url || '',
    deviceId: row.device_id || '',
    deviceLabel: row.device_label || '',
    devices,
    createdAt: row.created_at,
  }
}

function mapClassroomRow(row, students = [], attendanceRows = [], gradeItems = [], gradeScores = []) {
  const attendance = {}
  const attendanceMeta = {}
  attendanceRows.forEach((a) => {
    attendance[a.student_id] = a.status
    if (a.device_id) {
      attendanceMeta[a.student_id] = {
        deviceId: a.device_id,
        deviceLabel: a.device_label || 'Device',
        time: a.created_at,
      }
    }
  })

  const columns = gradeItems
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map((item) => ({
      id: item.id,
      title: item.title,
      max: Number(item.max_score) || 10,
      term: item.term || 'midterm',
    }))

  const scores = {}
  gradeScores.forEach((sc) => {
    if (!scores[sc.student_id]) scores[sc.student_id] = {}
    scores[sc.student_id][sc.item_id] = Number(sc.score)
  })

  return {
    id: row.id,
    teacherId: row.teacher_id || null,
    subjectCode: row.subject_code || '',
    name: row.name,
    gradeYear: row.grade_year || '',
    section: row.section || '',
    gradeLevel: row.grade_level || '',
    roomCode: row.room_code,
    term: `${row.semester || '1'}/${row.academic_year || '2569'}`,
    academicYear: row.academic_year || '2569',
    semester: row.semester || '1',
    students: students
      .map(mapStudentRow)
      .sort((a, b) => (a.no || 0) - (b.no || 0)),
    attendance,
    attendanceMeta,
    columns,
    scores,
    createdAt: row.created_at,
  }
}

export async function fetchClassroomsAsync(attendDate = todayIsoDate()) {
  const sb = ensureSupabase()
  const targetDate = attendDate || todayIsoDate()

  const [clsRes, stuRes, attRes, itemRes, scoreRes] = await Promise.all([
    sb.from('classrooms').select('*').order('created_at', { ascending: false }),
    sb.from('classroom_students').select('*').order('student_no', { ascending: true }),
    sb.from('attendance_records').select('*').eq('attend_date', targetDate),
    sb.from('gradebook_items').select('*').order('sort_order', { ascending: true }),
    sb.from('gradebook_scores').select('*'),
  ])

  if (clsRes.error) throw clsRes.error

  const classrooms = clsRes.data || []
  const allStudents = stuRes.data || []
  const allAtt = attRes.data || []
  const allItems = itemRes.data || []
  const allScores = scoreRes.data || []

  return classrooms.map((cls) => {
    const clsStudents = allStudents.filter((s) => s.classroom_id === cls.id)
    const clsAtt = allAtt.filter((a) => a.classroom_id === cls.id)
    const clsItems = allItems.filter((i) => i.classroom_id === cls.id)
    const itemIds = new Set(clsItems.map((i) => i.id))
    const clsScores = allScores.filter((sc) => itemIds.has(sc.item_id))
    return mapClassroomRow(cls, clsStudents, clsAtt, clsItems, clsScores)
  })
}

export async function createClassroomAsync({
  teacherId,
  subjectCode,
  name,
  gradeYear,
  section,
  gradeLevel,
  roomCode,
  academicYear,
  semester,
}) {
  const sb = ensureSupabase()
  const { data, error } = await sb
    .from('classrooms')
    .insert({
      teacher_id: teacherId || null,
      subject_code: subjectCode || '',
      name,
      grade_year: gradeYear || '',
      section: section || '',
      grade_level: gradeLevel || '',
      room_code: roomCode,
      academic_year: academicYear || '2569',
      semester: semester || '1',
    })
    .select()
    .single()

  if (error) throw error

  // สร้างช่องคะแนนเริ่มต้น 1 ช่อง
  const { data: defaultItem } = await sb
    .from('gradebook_items')
    .insert({
      classroom_id: data.id,
      title: 'เข้าเรียน',
      term: 'attendance',
      max_score: 10,
      sort_order: 1,
    })
    .select()
    .single()

  return mapClassroomRow(data, [], [], defaultItem ? [defaultItem] : [], [])
}

export async function deleteClassroomAsync(classroomId) {
  const sb = ensureSupabase()
  const { error } = await sb.from('classrooms').delete().eq('id', classroomId)
  if (error) throw error
}

export async function addStudentManualAsync(classroomId, { no, classLevel = '', nickname, fullName, avatar }) {
  const sb = ensureSupabase()
  const basePayload = {
    classroom_id: classroomId,
    student_no: Number(no) || 1,
    nickname: nickname.trim(),
    full_name: (fullName || nickname).trim(),
    avatar_url: avatar || '',
    devices: [],
  }

  let { data, error } = await sb
    .from('classroom_students')
    .insert({ ...basePayload, class_level: String(classLevel || '').trim() })
    .select()
    .single()

  // Fallback กรณียังไม่ได้เพิ่มคอลัมน์ class_level ในฐานข้อมูล
  if (error && String(error.message || '').toLowerCase().includes('class_level')) {
    const retry = await sb
      .from('classroom_students')
      .insert(basePayload)
      .select()
      .single()
    data = retry.data
    error = retry.error
  }

  if (error) throw error
  return mapStudentRow(data)
}

export async function deleteStudentAsync(studentId) {
  const sb = ensureSupabase()
  const { error } = await sb.from('classroom_students').delete().eq('id', studentId)
  if (error) throw error
}

export async function clearStudentDevicesAsync(studentId) {
  const sb = ensureSupabase()
  const { error } = await sb
    .from('classroom_students')
    .update({ device_id: '', device_label: '', devices: [] })
    .eq('id', studentId)
  if (error) throw error
}

export async function clearClassroomDevicesAsync(classroomId) {
  const sb = ensureSupabase()
  const { error } = await sb
    .from('classroom_students')
    .update({ device_id: '', device_label: '', devices: [] })
    .eq('classroom_id', classroomId)
  if (error) throw error
}

export async function setAttendanceAsync(classroomId, studentId, status, deviceInfo = null, attendDate = todayIsoDate()) {
  const sb = ensureSupabase()
  const payload = {
    classroom_id: classroomId,
    student_id: studentId,
    attend_date: attendDate || todayIsoDate(),
    status,
  }
  if (deviceInfo?.deviceId) {
    payload.device_id = deviceInfo.deviceId
    payload.device_label = deviceInfo.deviceLabel || 'Device'
  }
  const { error } = await sb
    .from('attendance_records')
    .upsert(payload, { onConflict: 'classroom_id,student_id,attend_date' })
  if (error) throw error
}

export async function markAllPresentAsync(classroomId, studentIds, attendDate = todayIsoDate()) {
  return markStudentsStatusAsync(classroomId, studentIds, 'present', attendDate)
}

export async function markStudentsStatusAsync(classroomId, studentIds, status, attendDate = todayIsoDate()) {
  if (!studentIds.length) return
  const sb = ensureSupabase()
  const targetDate = attendDate || todayIsoDate()
  const rows = studentIds.map((sid) => ({
    classroom_id: classroomId,
    student_id: sid,
    attend_date: targetDate,
    status,
  }))
  const { error } = await sb
    .from('attendance_records')
    .upsert(rows, { onConflict: 'classroom_id,student_id,attend_date' })
  if (error) throw error
}

export async function addGradebookColumnAsync(classroomId, title, maxScore, sortOrder = 0) {
  const sb = ensureSupabase()
  const { data, error } = await sb
    .from('gradebook_items')
    .insert({
      classroom_id: classroomId,
      title: title.trim(),
      term: 'midterm',
      max_score: Number(maxScore) || 10,
      sort_order: sortOrder,
    })
    .select()
    .single()
  if (error) throw error
  return { id: data.id, title: data.title, max: Number(data.max_score) || 10, term: data.term }
}

export async function updateGradebookColumnAsync(itemId, { title, maxScore }) {
  const sb = ensureSupabase()
  const { data, error } = await sb
    .from('gradebook_items')
    .update({
      title: String(title || '').trim() || 'ช่องคะแนน',
      max_score: Math.max(1, Number(maxScore) || 10),
    })
    .eq('id', itemId)
    .select()
    .single()
  if (error) throw error
  return { id: data.id, title: data.title, max: Number(data.max_score) || 10, term: data.term }
}

export async function deleteGradebookColumnAsync(itemId) {
  const sb = ensureSupabase()
  const { error } = await sb.from('gradebook_items').delete().eq('id', itemId)
  if (error) throw error
}

export async function saveGradebookScoreAsync(itemId, studentId, score) {
  const sb = ensureSupabase()
  if (score === '' || score === null || score === undefined) {
    await sb.from('gradebook_scores').delete().eq('item_id', itemId).eq('student_id', studentId)
    return
  }
  const { error } = await sb
    .from('gradebook_scores')
    .upsert(
      {
        item_id: itemId,
        student_id: studentId,
        score: Number(score),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'item_id,student_id' }
    )
  if (error) throw error
}

export async function addAttendancePointsToGradebookAsync({
  classroom,
  pointsByStatus = { present: 1, late: 0.5, leave: 0, absent: 0 },
  capAtMax = true,
}) {
  const sb = ensureSupabase()
  if (!classroom) throw new Error('ไม่พบห้องเรียน')

  // 1) หาช่อง "เข้าเรียน" (term === 'attendance' หรือชื่อมีคำว่า เข้าเรียน) ถ้ายังไม่มีให้สร้างใหม่
  let attCol = (classroom.columns || []).find(
    (c) => c.term === 'attendance' || String(c.title || '').includes('เข้าเรียน')
  )
  let createdCol = null
  if (!attCol) {
    const { data, error } = await sb
      .from('gradebook_items')
      .insert({
        classroom_id: classroom.id,
        title: 'เข้าเรียน',
        term: 'attendance',
        max_score: 10,
        sort_order: 0,
      })
      .select()
      .single()
    if (error) throw error
    attCol = { id: data.id, title: data.title, max: Number(data.max_score) || 10, term: 'attendance' }
    createdCol = attCol
  }

  // 2) คำนวณคะแนนสะสมใหม่ (+ บวกเพิ่มจากคะแนนเดิมในช่องเข้าเรียน)
  const nowIso = new Date().toISOString()
  const upsertRows = []
  const nextScoresByStudent = {}
  let affectedCount = 0

  ;(classroom.students || []).forEach((stu) => {
    const st = classroom.attendance?.[stu.id] || 'absent'
    const delta = Number(pointsByStatus[st]) || 0
    const prevScore = Number(classroom.scores?.[stu.id]?.[attCol.id]) || 0
    let nextScore = Math.round((prevScore + delta) * 100) / 100
    if (capAtMax && attCol.max > 0) {
      nextScore = Math.min(attCol.max, nextScore)
    }
    if (delta > 0) affectedCount += 1
    nextScoresByStudent[stu.id] = nextScore
    upsertRows.push({
      item_id: attCol.id,
      student_id: stu.id,
      score: nextScore,
      updated_at: nowIso,
    })
  })

  if (upsertRows.length > 0) {
    const { error } = await sb
      .from('gradebook_scores')
      .upsert(upsertRows, { onConflict: 'item_id,student_id' })
    if (error) throw error
  }

  return {
    column: attCol,
    createdCol,
    nextScoresByStudent,
    affectedCount,
  }
}

export async function importSessionScoresToColumnAsync({
  classroom,
  sessionId,
  sessionIds = null,
  mode = 'single', // 'single' | 'best' | 'average' | 'latest'
  itemId,
  targetMaxScore = 10,
}) {
  const sb = ensureSupabase()
  const targetIds = Array.isArray(sessionIds) && sessionIds.length > 0 ? sessionIds : [sessionId].filter(Boolean)
  if (!classroom || targetIds.length === 0 || !itemId) {
    throw new Error('ข้อมูลไม่ครบถ้วนสำหรับการนำเข้าคะแนน')
  }

  let query = sb
    .from('exam_attempts')
    .select('*')
    .eq('status', 'SUBMITTED')
    .order('submitted_at', { ascending: false })

  if (targetIds.length === 1) {
    query = query.eq('session_id', targetIds[0])
  } else {
    query = query.in('session_id', targetIds)
  }

  const { data: attempts, error } = await query
  if (error) throw error
  if (!attempts || attempts.length === 0) {
    return { importedCount: 0, nextScoresByStudent: {} }
  }

  const students = classroom.students || []
  const byId = new Map(students.map((s) => [s.id, s]))
  const byName = new Map()
  students.forEach((s) => {
    const n1 = String(s.nickname || '').trim().toLowerCase()
    const n2 = String(s.fullName || '').trim().toLowerCase()
    if (n1) byName.set(n1, s)
    if (n2) byName.set(n2, s)
  })

  const maxPts = Math.max(1, Number(targetMaxScore) || 10)
  const scoresListByStudent = new Map()

  attempts.forEach((att) => {
    const stu =
      (att.student_id && byId.get(att.student_id)) ||
      byName.get(String(att.student_name || '').trim().toLowerCase())
    if (!stu) return

    let scaled = 0
    const rawTotal = Number(att.raw_total) || 0
    const rawScore = Number(att.raw_score) || 0
    if (rawTotal > 0) {
      scaled = Math.round(((rawScore / rawTotal) * maxPts) * 100) / 100
    } else if (att.scaled_score !== null && att.scaled_score !== undefined) {
      scaled = Math.min(maxPts, Math.round(Number(att.scaled_score) * 100) / 100)
    }

    if (!scoresListByStudent.has(stu.id)) {
      scoresListByStudent.set(stu.id, [])
    }
    scoresListByStudent.get(stu.id).push(scaled)
  })

  const nowIso = new Date().toISOString()
  const upsertRows = []
  const nextScoresByStudent = {}

  scoresListByStudent.forEach((list, stuId) => {
    if (!list.length) return
    let finalScore = list[0] // 'latest' หรือ 'single' (เรียง submitted_at ล่าสุดไว้ตัวแรกแล้ว)
    if (mode === 'best') {
      finalScore = Math.max(...list)
    } else if (mode === 'average') {
      finalScore = Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 100) / 100
    }
    nextScoresByStudent[stuId] = finalScore
    upsertRows.push({
      item_id: itemId,
      student_id: stuId,
      score: finalScore,
      updated_at: nowIso,
    })
  })

  if (upsertRows.length > 0) {
    const { error: upErr } = await sb
      .from('gradebook_scores')
      .upsert(upsertRows, { onConflict: 'item_id,student_id' })
    if (upErr) throw upErr
  }

  return {
    importedCount: upsertRows.length,
    nextScoresByStudent,
  }
}

// ====================================================
// Student Scan & Multi-Device Binding (100% Supabase)
// ====================================================
export async function findClassroomByCodeAsync(code) {
  const clean = String(code || '').trim().toUpperCase()
  if (!clean || !supabase) return null

  const { data: cls, error } = await supabase
    .from('classrooms')
    .select('*')
    .eq('room_code', clean)
    .maybeSingle()

  if (error || !cls) return null

  const today = new Date().toISOString().slice(0, 10)
  const [{ data: students }, { data: attRows }] = await Promise.all([
    supabase
      .from('classroom_students')
      .select('*')
      .eq('classroom_id', cls.id)
      .order('student_no', { ascending: true }),
    supabase
      .from('attendance_records')
      .select('*')
      .eq('classroom_id', cls.id)
      .eq('attend_date', today),
  ])

  return mapClassroomRow(cls, students || [], attRows || [], [], [])
}

export async function registerStudentInClassroomAsync(roomCode, studentPayload) {
  const sb = ensureSupabase()
  const cls = await findClassroomByCodeAsync(roomCode)
  if (!cls) return { ok: false, error: 'ไม่พบห้องเรียนรหัสนี้' }

  const existingByDevice = cls.students.find((s) => studentHasDevice(s, studentPayload.deviceId))
  if (existingByDevice) {
    return {
      ok: false,
      error: `เครื่องนี้ (${studentPayload.deviceId}) ผูกไว้กับชื่อ "${existingByDevice.nickname}" แล้ว`,
      existingStudent: existingByDevice,
    }
  }

  const nowIso = new Date().toISOString()
  const devices = [
    {
      deviceId: studentPayload.deviceId,
      deviceLabel: studentPayload.deviceLabel,
      boundAt: nowIso,
    },
  ]

  const basePayload = {
    classroom_id: cls.id,
    student_no: Number(studentPayload.no) || cls.students.length + 1,
    nickname: studentPayload.nickname.trim(),
    full_name: (studentPayload.fullName || studentPayload.nickname).trim(),
    avatar_url: studentPayload.avatar || '',
    device_id: studentPayload.deviceId,
    device_label: studentPayload.deviceLabel,
    devices,
  }

  let { data: inserted, error } = await sb
    .from('classroom_students')
    .insert({
      ...basePayload,
      class_level: String(studentPayload.classLevel || '').trim(),
    })
    .select()
    .single()

  if (error && String(error.message || '').toLowerCase().includes('class_level')) {
    const retry = await sb
      .from('classroom_students')
      .insert(basePayload)
      .select()
      .single()
    inserted = retry.data
    error = retry.error
  }

  if (error) return { ok: false, error: error.message }

  await setAttendanceAsync(cls.id, inserted.id, 'present', {
    deviceId: studentPayload.deviceId,
    deviceLabel: studentPayload.deviceLabel,
  })

  const freshCls = await findClassroomByCodeAsync(roomCode)
  return { ok: true, student: mapStudentRow(inserted), classroom: freshCls }
}

export async function bindAdditionalDeviceToStudentAsync(roomCode, studentId, deviceId, deviceLabel) {
  const sb = ensureSupabase()
  const cls = await findClassroomByCodeAsync(roomCode)
  if (!cls) return { ok: false, error: 'ไม่พบห้องเรียนรหัสนี้' }

  const otherOwner = cls.students.find((s) => s.id !== studentId && studentHasDevice(s, deviceId))
  if (otherOwner) {
    return { ok: false, error: `เครื่องนี้ผูกไว้กับชื่อ "${otherOwner.nickname}" อยู่แล้ว` }
  }

  const target = cls.students.find((s) => s.id === studentId)
  if (!target) return { ok: false, error: 'ไม่พบรายชื่อนักเรียนที่เลือก' }

  const existingDevices = getStudentDevices(target)
  const nowIso = new Date().toISOString()
  const nextDevices = existingDevices.some((d) => d.deviceId === deviceId)
    ? existingDevices
    : [...existingDevices, { deviceId, deviceLabel, boundAt: nowIso }]

  const { data: updatedRow, error } = await sb
    .from('classroom_students')
    .update({
      device_id: target.deviceId || deviceId,
      device_label: target.deviceLabel || deviceLabel,
      devices: nextDevices,
    })
    .eq('id', studentId)
    .select()
    .single()

  if (error) return { ok: false, error: error.message }

  await setAttendanceAsync(cls.id, studentId, 'present', { deviceId, deviceLabel })

  const freshCls = await findClassroomByCodeAsync(roomCode)
  return { ok: true, student: mapStudentRow(updatedRow), classroom: freshCls }
}

export async function checkinStudentByDeviceAsync(roomCode, deviceId, deviceLabel, status = 'present') {
  const cls = await findClassroomByCodeAsync(roomCode)
  if (!cls) return { ok: false, error: 'ไม่พบห้องเรียนรหัสนี้' }

  const student = cls.students.find((s) => studentHasDevice(s, deviceId))
  if (!student) return { ok: false, error: 'ยังไม่พบข้อมูลเครื่องนี้ในห้องเรียน' }

  const finalStatus = status === 'late' ? 'late' : 'present'
  await setAttendanceAsync(cls.id, student.id, finalStatus, { deviceId, deviceLabel })
  const freshCls = await findClassroomByCodeAsync(roomCode)
  return { ok: true, student, classroom: freshCls, status: finalStatus }
}

// ====================================================
// Live Rotating QR Check-in Round (stored in system_settings)
// ====================================================
function makeRoundToken() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from({ length: 8 }, () => chars[Math.floor(Math.random() * chars.length)]).join('')
}

export async function startCheckinRoundAsync(classroomId, { lateAfterMinutes = 10 } = {}) {
  const sb = ensureSupabase()
  const round = {
    token: makeRoundToken(),
    openedAt: Date.now(),
    lateAfterMinutes: Math.max(1, Number(lateAfterMinutes) || 10),
    isOpen: true,
  }
  const { error } = await sb.from('system_settings').upsert({
    key: `checkin_round_${classroomId}`,
    value: round,
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
  return round
}

export async function closeCheckinRoundAsync(classroomId, currentRound = null) {
  const sb = ensureSupabase()
  const round = {
    ...(currentRound || {}),
    isOpen: false,
    closedAt: Date.now(),
  }
  const { error } = await sb.from('system_settings').upsert({
    key: `checkin_round_${classroomId}`,
    value: round,
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
  return round
}

export async function getCheckinRoundAsync(classroomId) {
  if (!supabase || !classroomId) return null
  const { data, error } = await supabase
    .from('system_settings')
    .select('value')
    .eq('key', `checkin_round_${classroomId}`)
    .maybeSingle()
  if (error || !data?.value) return null
  return data.value
}
