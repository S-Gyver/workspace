import { supabase } from './supabase'

const SESSION_UID_KEY = 'gyver_session_uid'

function ensureSupabase() {
  if (!supabase) {
    throw new Error('ยังไม่ได้ตั้งค่าการเชื่อมต่อฐานข้อมูล')
  }
  return supabase
}

function generateUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

async function hashPassword(rawPassword) {
  const text = `gyver_v2::${String(rawPassword || '')}`
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(text)
    const digest = await crypto.subtle.digest('SHA-256', data)
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  }
  // Fallback deterministic hash for non-HTTPS LAN environments
  let h = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return `fnv_${(h >>> 0).toString(16)}`
}

function saveSessionUid(uid) {
  try {
    if (uid) localStorage.setItem(SESSION_UID_KEY, uid)
    else localStorage.removeItem(SESSION_UID_KEY)
  } catch {
    // ignore storage errors
  }
}

function readSessionUid() {
  try {
    return localStorage.getItem(SESSION_UID_KEY) || ''
  } catch {
    return ''
  }
}

function mapProfileRow(row) {
  if (!row) return null
  return {
    id: row.id,
    email: row.email || '',
    name: row.display_name || (row.email || '').split('@')[0] || 'ผู้ใช้งาน',
    avatar: row.avatar_url || '',
    role: row.role || 'teacher',
    status: row.status || 'active',
  }
}

function formatSchemaError(err) {
  const msg = String(err?.message || err || '')
  if (msg.toLowerCase().includes('password_hash')) {
    return 'โครงสร้างฐานข้อมูลยังไม่พร้อม กรุณาติดต่อผู้ดูแลระบบ'
  }
  return msg || 'เกิดข้อผิดพลาดในการเชื่อมต่อฐานข้อมูล'
}

const USER_TIERS_KEY = 'user_tiers_map'
const VALID_ROLES = ['member', 'standard', 'pro', 'teacher', 'premium', 'super', 'admin']

function normalizeTierRole(role) {
  if (role === 'teacher') return 'pro'
  return VALID_ROLES.includes(role) ? role : 'member'
}

async function loadUserTiersMapAsync() {
  if (!supabase) return {}
  try {
    const { data, error } = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', USER_TIERS_KEY)
      .maybeSingle()
    if (error || !data?.value || typeof data.value !== 'object') return {}
    return data.value
  } catch {
    return {}
  }
}

async function saveUserTierOverrideAsync(userId, role) {
  if (!supabase || !userId) return
  try {
    const map = await loadUserTiersMapAsync()
    const next = { ...map, [userId]: normalizeTierRole(role) }
    await supabase.from('system_settings').upsert({
      key: USER_TIERS_KEY,
      value: next,
      updated_at: new Date().toISOString(),
    })
  } catch {
    // ignore
  }
}

async function persistProfileRoleAsync(sb, userId, targetRole) {
  const normalized = normalizeTierRole(targetRole)
  const dbRole = normalized === 'pro' ? 'teacher' : normalized
  const { error } = await sb
    .from('profiles')
    .update({ role: dbRole, updated_at: new Date().toISOString() })
    .eq('id', userId)

  if (error && (error.code === '23514' || String(error.message || '').includes('profiles_role_check'))) {
    const fallbackDbRole = normalized === 'admin' ? 'admin' : normalized === 'member' ? 'member' : 'teacher'
    const retry = await sb
      .from('profiles')
      .update({ role: fallbackDbRole, updated_at: new Date().toISOString() })
      .eq('id', userId)
    if (retry.error) {
      await saveUserTierOverrideAsync(userId, normalized)
      return retry.error
    }
  } else if (error) {
    await saveUserTierOverrideAsync(userId, normalized)
    return error
  }

  await saveUserTierOverrideAsync(userId, normalized)
  return null
}

export async function getCurrentUser() {
  if (!supabase) return null
  const uid = readSessionUid()
  if (!uid) return null

  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, display_name, avatar_url, role, status, created_at')
    .eq('id', uid)
    .maybeSingle()

  if (error || !data) {
    saveSessionUid('')
    return null
  }
  if (data.status === 'suspended') {
    saveSessionUid('')
    return null
  }
  const user = mapProfileRow(data)
  const tiersMap = await loadUserTiersMapAsync()
  const resolvedRole = tiersMap[user.id] ? normalizeTierRole(tiersMap[user.id]) : normalizeTierRole(user.role)
  return { ...user, role: resolvedRole }
}

export async function signUpTeacher({ name, email, password }) {
  const sb = ensureSupabase()
  const cleanIdentifier = String(email || '').trim().toLowerCase()
  const cleanName = String(name || '').trim() || cleanIdentifier.split('@')[0]

  if (!cleanIdentifier || !password) {
    return { ok: false, error: 'กรุณากรอกชื่อผู้ใช้ (หรืออีเมล) และรหัสผ่านให้ครบถ้วน' }
  }
  if (password.length < 4) {
    return { ok: false, error: 'รหัสผ่านต้องมีอย่างน้อย 4 ตัวอักษร' }
  }

  // เช็กว่าชื่อผู้ใช้/อีเมลนี้ซ้ำหรือไม่
  const { data: existing } = await sb
    .from('profiles')
    .select('id')
    .eq('email', cleanIdentifier)
    .maybeSingle()

  if (existing) {
    return { ok: false, error: 'ชื่อผู้ใช้หรืออีเมลนี้มีอยู่ในระบบแล้ว กรุณาเข้าสู่ระบบแทน' }
  }

  // คนแรกที่สมัครในระบบจะได้สิทธิ์ Admin อัตโนมัติ ส่วนผู้ใช้ใหม่ที่สมัครครั้งแรกจะได้สิทธิ์ Standard (Lv.1)
  const { count } = await sb.from('profiles').select('id', { count: 'exact', head: true })
  const isFirstAdmin = (count || 0) === 0
  const dbRole = isFirstAdmin ? 'admin' : 'member'
  const resolvedTier = isFirstAdmin ? 'admin' : 'standard'
  const pwHash = await hashPassword(password)
  const newId = generateUuid()

  const { data, error } = await sb
    .from('profiles')
    .insert({
      id: newId,
      email: cleanIdentifier,
      password_hash: pwHash,
      display_name: cleanName,
      avatar_url: '',
      role: dbRole,
      status: 'active',
    })
    .select('id, email, display_name, avatar_url, role, status')
    .single()

  if (error) {
    return { ok: false, error: formatSchemaError(error) }
  }

  await saveUserTierOverrideAsync(data.id, resolvedTier)
  saveSessionUid(data.id)
  return { ok: true, user: { ...mapProfileRow(data), role: resolvedTier } }
}

export async function signUpMemberFromJoinAsync({ username, email, password, avatar = '' }) {
  const sb = ensureSupabase()
  const cleanUsername = String(username || '').trim()
  const cleanEmail = String(email || cleanUsername).trim().toLowerCase()

  if (!cleanUsername || !cleanEmail || !password) {
    return { ok: false, error: 'กรุณากรอก Username, Email และรหัสผ่านให้ครบถ้วน' }
  }
  if (password.length < 4) {
    return { ok: false, error: 'รหัสผ่านต้องมีอย่างน้อย 4 ตัวอักษร' }
  }

  const { data: existing } = await sb
    .from('profiles')
    .select('id')
    .eq('email', cleanEmail)
    .maybeSingle()

  if (existing) {
    return { ok: false, error: 'อีเมลหรือ Username นี้มีบัญชีอยู่แล้ว กรุณากด "เคยสมัครสมาชิกแล้ว? เข้าสู่ระบบ" ด้านบนแทน' }
  }

  const pwHash = await hashPassword(password)
  const newId = generateUuid()

  const { data, error } = await sb
    .from('profiles')
    .insert({
      id: newId,
      email: cleanEmail,
      password_hash: pwHash,
      display_name: cleanUsername,
      avatar_url: avatar || '',
      role: 'member',
      status: 'active',
    })
    .select('id, email, display_name, avatar_url, role, status')
    .single()

  if (error) {
    return { ok: false, error: formatSchemaError(error) }
  }

  await saveUserTierOverrideAsync(data.id, 'standard')
  saveSessionUid(data.id)
  return { ok: true, user: { ...mapProfileRow(data), role: 'standard' } }
}

export async function signInTeacher({ email, password }) {
  const sb = ensureSupabase()
  const rawInput = String(email || '').trim()
  const cleanIdentifier = rawInput.toLowerCase()
  if (!cleanIdentifier || !password) {
    return { ok: false, error: 'กรุณากรอกชื่อผู้ใช้ (หรืออีเมล) และรหัสผ่าน' }
  }

  const selectCols = 'id, email, password_hash, display_name, avatar_url, role, status'
  let candidates = []

  // 1) ค้นหาจาก email ตรงตัวก่อน
  const byEmail = await sb
    .from('profiles')
    .select(selectCols)
    .eq('email', cleanIdentifier)
  if (byEmail.error) return { ok: false, error: formatSchemaError(byEmail.error) }
  if (byEmail.data?.length) {
    candidates = byEmail.data
  }

  // 2) ถ้าไม่เจอ ค้นหาจากชื่อผู้ใช้ (display_name) แบบไม่สนตัวพิมพ์เล็ก-ใหญ่
  if (!candidates.length) {
    const byName = await sb
      .from('profiles')
      .select(selectCols)
      .ilike('display_name', rawInput)
    if (byName.error) return { ok: false, error: formatSchemaError(byName.error) }
    if (byName.data?.length) {
      candidates = byName.data
    }
  }

  // 3) ถ้ายังไม่เจอและไม่ได้พิมพ์ @ ลองค้นหาชื่อหน้า @ ของอีเมล (เช่น พิมพ์ admin -> admin@gmail.com)
  if (!candidates.length && !cleanIdentifier.includes('@')) {
    const byPrefix = await sb
      .from('profiles')
      .select(selectCols)
      .ilike('email', `${cleanIdentifier}@%`)
    if (byPrefix.error) return { ok: false, error: formatSchemaError(byPrefix.error) }
    if (byPrefix.data?.length) {
      candidates = byPrefix.data
    }
  }

  if (!candidates.length) {
    return { ok: false, error: 'ไม่พบบัญชีผู้ใช้นี้ กรุณาตรวจสอบชื่อผู้ใช้หรือสมัครสมาชิกใหม่' }
  }

  const pwHash = await hashPassword(password)
  const matched = candidates.find((row) => row.password_hash && row.password_hash === pwHash)
  if (!matched) {
    return { ok: false, error: 'รหัสผ่านไม่ถูกต้อง' }
  }

  if (matched.status === 'suspended') {
    return { ok: false, error: 'บัญชีนี้ถูกระงับการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบ' }
  }

  saveSessionUid(matched.id)
  const user = mapProfileRow(matched)
  const tiersMap = await loadUserTiersMapAsync()
  const resolvedRole = tiersMap[user.id] ? normalizeTierRole(tiersMap[user.id]) : normalizeTierRole(user.role)
  return { ok: true, user: { ...user, role: resolvedRole } }
}

export async function signOutTeacher() {
  saveSessionUid('')
}

export async function updateTeacherProfile({ name, avatar }) {
  const sb = ensureSupabase()
  const current = await getCurrentUser()
  if (!current) return { ok: false, error: 'กรุณาเข้าสู่ระบบก่อน' }

  const nextName = String(name || '').trim() || current.name
  const nextAvatar = avatar !== undefined ? avatar : (current.avatar || '')

  const { error } = await sb
    .from('profiles')
    .update({
      display_name: nextName,
      avatar_url: nextAvatar,
      updated_at: new Date().toISOString(),
    })
    .eq('id', current.id)

  if (error) return { ok: false, error: error.message }
  return { ok: true, user: { ...current, name: nextName, avatar: nextAvatar } }
}

export async function changeTeacherPassword({ newPassword }) {
  const sb = ensureSupabase()
  const current = await getCurrentUser()
  if (!current) return { ok: false, error: 'กรุณาเข้าสู่ระบบก่อน' }
  if (!newPassword || newPassword.length < 4) {
    return { ok: false, error: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 4 ตัวอักษร' }
  }

  const pwHash = await hashPassword(newPassword)
  const { error } = await sb
    .from('profiles')
    .update({
      password_hash: pwHash,
      updated_at: new Date().toISOString(),
    })
    .eq('id', current.id)

  if (error) return { ok: false, error: formatSchemaError(error) }
  return { ok: true }
}

const UPGRADE_CODES = {
  'GYVER-STANDARD': 'standard',
  'GYVER-TEACHER': 'pro',
  'GYVER-PRO': 'pro',
  'GYVER-PREMIUM': 'premium',
  'GYVER-SUPER': 'super',
  'GYVER-ADMIN': 'admin',
}

const UPGRADE_CODES_STORE_KEY = 'upgrade_codes'

function randomCodePart(len = 4) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let out = ''
  for (let i = 0; i < len; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)]
  }
  return out
}

export async function listUpgradeCodesAsync() {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('system_settings')
    .select('value')
    .eq('key', UPGRADE_CODES_STORE_KEY)
    .maybeSingle()
  if (error || !Array.isArray(data?.value)) return []
  return data.value
}

async function saveUpgradeCodesAsync(list) {
  if (!supabase) throw new Error('ยังไม่ได้เชื่อมต่อฐานข้อมูล')
  const { error } = await supabase.from('system_settings').upsert({
    key: UPGRADE_CODES_STORE_KEY,
    value: Array.isArray(list) ? list : [],
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
  return list
}

export async function generateUpgradeCodesAsync({
  targetRole = 'pro',
  maxUses = 1,
  count = 1,
  customCode = '',
  note = '',
}) {
  const existing = await listUpgradeCodesAsync()
  const existingSet = new Set(existing.map((c) => String(c.code || '').toUpperCase()))
  const cleanRole = normalizeTierRole(targetRole)
  const cleanMaxUses = Math.max(1, Number(maxUses) || 1)
  const cleanNote = String(note || '').trim()
  const prefix =
    cleanRole === 'standard'
      ? 'STD'
      : cleanRole === 'pro'
      ? 'PRO'
      : cleanRole === 'premium'
      ? 'PRM'
      : cleanRole === 'super'
      ? 'SUP'
      : 'GYV'

  const created = []
  const customClean = String(customCode || '').trim().toUpperCase().replace(/\s+/g, '-')

  if (customClean) {
    if (existingSet.has(customClean)) {
      throw new Error(`โค้ด "${customClean}" มีอยู่ในระบบแล้ว`)
    }
    created.push({
      id: `uc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      code: customClean,
      targetRole: cleanRole,
      maxUses: cleanMaxUses,
      usedCount: 0,
      usedBy: [],
      note: cleanNote,
      createdAt: new Date().toISOString(),
    })
  } else {
    const qty = Math.min(30, Math.max(1, Number(count) || 1))
    for (let i = 0; i < qty; i += 1) {
      let code = ''
      for (let tries = 0; tries < 20; tries += 1) {
        const candidate = `GYV-${prefix}-${randomCodePart(4)}`
        if (!existingSet.has(candidate)) {
          code = candidate
          existingSet.add(candidate)
          break
        }
      }
      if (!code) continue
      created.push({
        id: `uc_${Date.now() + i}_${Math.random().toString(36).slice(2, 6)}`,
        code,
        targetRole: cleanRole,
        maxUses: cleanMaxUses,
        usedCount: 0,
        usedBy: [],
        note: cleanNote,
        createdAt: new Date().toISOString(),
      })
    }
  }

  const next = [...created, ...existing]
  await saveUpgradeCodesAsync(next)
  return { created, all: next }
}

export async function deleteUpgradeCodeAsync(codeId) {
  const existing = await listUpgradeCodesAsync()
  const next = existing.filter((c) => c.id !== codeId)
  await saveUpgradeCodesAsync(next)
  return next
}

export async function upgradeCurrentUserRoleAsync({ targetRole, code = '' }) {
  const sb = ensureSupabase()
  const current = await getCurrentUser()
  if (!current) return { ok: false, error: 'กรุณาเข้าสู่ระบบก่อน' }

  let resolvedRole = normalizeTierRole(targetRole || '')
  const cleanCode = String(code || '').trim().toUpperCase()
  let matchedGeneratedCode = null
  let allGeneratedCodes = null

  if (cleanCode) {
    allGeneratedCodes = await listUpgradeCodesAsync()
    matchedGeneratedCode = allGeneratedCodes.find(
      (c) => String(c.code || '').trim().toUpperCase() === cleanCode
    )

    if (matchedGeneratedCode) {
      const usedCount = Number(matchedGeneratedCode.usedCount) || 0
      const maxUses = Math.max(1, Number(matchedGeneratedCode.maxUses) || 1)
      const usedBy = Array.isArray(matchedGeneratedCode.usedBy) ? matchedGeneratedCode.usedBy : []
      if (usedCount >= maxUses) {
        return { ok: false, error: 'โค้ดนี้ถูกใช้งานครบจำนวนสิทธิ์แล้ว' }
      }
      if (usedBy.some((u) => u.userId === current.id)) {
        return { ok: false, error: 'บัญชีของคุณใช้โค้ดนี้ไปแล้ว' }
      }
      resolvedRole = normalizeTierRole(matchedGeneratedCode.targetRole)
    } else {
      const matched = UPGRADE_CODES[cleanCode]
      if (!matched) {
        return { ok: false, error: 'โค้ดเลื่อนยศไม่ถูกต้อง กรุณาตรวจสอบโค้ดอีกครั้ง' }
      }
      resolvedRole = matched
    }
  }

  if (!VALID_ROLES.includes(resolvedRole)) {
    return { ok: false, error: 'ระดับสิทธิ์ไม่ถูกต้อง' }
  }

  if (resolvedRole === 'admin' && current.role !== 'admin' && UPGRADE_CODES[cleanCode] !== 'admin') {
    return { ok: false, error: 'การเลื่อนยศเป็น Admin ต้องใช้โค้ดผู้ดูแลระบบ หรือให้ Admin อนุมัติในหน้าจัดการระบบ' }
  }

  const err = await persistProfileRoleAsync(sb, current.id, resolvedRole)
  if (err) return { ok: false, error: err.message }

  // บันทึกประวัติการใช้โค้ดที่แอดมินเจนไว้
  if (matchedGeneratedCode && Array.isArray(allGeneratedCodes)) {
    const nextCodes = allGeneratedCodes.map((c) =>
      c.id === matchedGeneratedCode.id
        ? {
            ...c,
            usedCount: (Number(c.usedCount) || 0) + 1,
            usedBy: [
              ...(Array.isArray(c.usedBy) ? c.usedBy : []),
              {
                userId: current.id,
                userName: current.name || current.email || 'สมาชิก',
                usedAt: new Date().toISOString(),
              },
            ],
          }
        : c
    )
    await saveUpgradeCodesAsync(nextCodes).catch(() => {})
  }

  return { ok: true, user: { ...current, role: resolvedRole } }
}

// ====================================================
// Admin Management (100% Supabase)
// ====================================================
export async function listAllUsersAsync() {
  if (!supabase) return []
  const [{ data, error }, tiersMap] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, email, display_name, avatar_url, role, status, created_at')
      .order('created_at', { ascending: false })
      .limit(200),
    loadUserTiersMapAsync(),
  ])
  if (error || !Array.isArray(data)) return []
  return data.map((p) => ({
    id: p.id,
    email: p.email,
    name: p.display_name || p.email?.split('@')[0] || 'ผู้ใช้',
    avatar: p.avatar_url || '',
    role: tiersMap[p.id] ? normalizeTierRole(tiersMap[p.id]) : normalizeTierRole(p.role || 'member'),
    status: p.status || 'active',
    createdAt: p.created_at,
  }))
}

export async function createUserByAdminAsync({ name, email, password, role = 'member' }) {
  const sb = ensureSupabase()
  const cleanIdentifier = String(email || '').trim().toLowerCase()
  const cleanName = String(name || '').trim() || cleanIdentifier.split('@')[0]
  if (!cleanIdentifier || !password || password.length < 4) {
    return { ok: false, error: 'กรุณากรอกชื่อผู้ใช้ (หรืออีเมล) และรหัสผ่านอย่างน้อย 4 ตัวอักษร' }
  }

  const { data: existing } = await sb
    .from('profiles')
    .select('id')
    .eq('email', cleanIdentifier)
    .maybeSingle()
  if (existing) {
    return { ok: false, error: 'ชื่อผู้ใช้หรืออีเมลนี้มีอยู่ในระบบแล้ว' }
  }

  const pwHash = await hashPassword(password)
  const newId = generateUuid()
  const normalizedRole = normalizeTierRole(role)
  const safeDbRole = normalizedRole === 'admin' ? 'admin' : normalizedRole === 'member' ? 'member' : 'teacher'

  const { data, error } = await sb
    .from('profiles')
    .insert({
      id: newId,
      email: cleanIdentifier,
      password_hash: pwHash,
      display_name: cleanName,
      avatar_url: '',
      role: safeDbRole,
      status: 'active',
    })
    .select('id, email, display_name, role')
    .single()

  if (error) return { ok: false, error: formatSchemaError(error) }
  await saveUserTierOverrideAsync(data.id, normalizedRole)
  return { ok: true, user: { id: data.id, name: data.display_name, email: data.email, role: normalizedRole } }
}

export async function updateUserRoleByAdminAsync(userId, nextRole) {
  const sb = ensureSupabase()
  await persistProfileRoleAsync(sb, userId, nextRole)
  return listAllUsersAsync()
}

export async function toggleUserStatusByAdminAsync(userId, currentStatus) {
  const sb = ensureSupabase()
  const nextStatus = currentStatus === 'suspended' ? 'active' : 'suspended'
  await sb
    .from('profiles')
    .update({ status: nextStatus, updated_at: new Date().toISOString() })
    .eq('id', userId)
  return listAllUsersAsync()
}

export async function deleteUserByAdminAsync(userId) {
  const sb = ensureSupabase()
  await sb.from('profiles').delete().eq('id', userId)
  return listAllUsersAsync()
}

export const DEFAULT_SYSTEM_SETTINGS = {
  allowRegistration: true,
  showWelcomeGate: true,
  announcement: '',
}

export async function loadSystemSettingsAsync() {
  if (!supabase) return DEFAULT_SYSTEM_SETTINGS
  const { data, error } = await supabase
    .from('system_settings')
    .select('value')
    .eq('key', 'global')
    .maybeSingle()
  if (error || !data?.value) return DEFAULT_SYSTEM_SETTINGS
  return { ...DEFAULT_SYSTEM_SETTINGS, ...data.value }
}

export async function saveSystemSettingsAsync(next) {
  const sb = ensureSupabase()
  await sb.from('system_settings').upsert({
    key: 'global',
    value: next,
    updated_at: new Date().toISOString(),
  })
  return next
}
