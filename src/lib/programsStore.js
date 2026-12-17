import { supabase } from './supabase'

export function generateProgramShareCode() {
  return String(Math.floor(1000 + Math.random() * 9000))
}

function programsKey(userId) {
  return `gyver_programs_${userId}`
}

export async function loadMyProgramsAsync(userId) {
  if (!supabase || !userId) return []
  const { data, error } = await supabase
    .from('system_settings')
    .select('value')
    .eq('key', programsKey(userId))
    .maybeSingle()
  if (error || !Array.isArray(data?.value)) return []
  return data.value.map((p) => ({
    ...p,
    ownerId: p.ownerId || userId,
    isPublic: Boolean(p.isPublic),
    shareCode: p.shareCode || generateProgramShareCode(),
    cloneCount: Number(p.cloneCount) || 0,
  }))
}

export async function saveMyProgramsAsync(userId, programs) {
  if (!supabase || !userId) throw new Error('กรุณาเข้าสู่ระบบก่อนบันทึกโปรแกรม')
  const clean = (Array.isArray(programs) ? programs : []).map((p) => ({
    ...p,
    ownerId: p.ownerId || userId,
    isPublic: Boolean(p.isPublic),
    shareCode: p.shareCode || generateProgramShareCode(),
    cloneCount: Number(p.cloneCount) || 0,
  }))
  const { error } = await supabase.from('system_settings').upsert({
    key: programsKey(userId),
    value: clean,
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
  return clean
}

export async function fetchPublicProgramsAsync() {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('system_settings')
    .select('key, value')
    .like('key', 'gyver_programs_%')
  if (error || !Array.isArray(data)) return []

  const allPublic = []
  data.forEach((row) => {
    const uidFromKey = String(row.key || '').replace(/^gyver_programs_/, '')
    const list = Array.isArray(row.value) ? row.value : []
    list.forEach((item) => {
      if (item && item.isPublic) {
        allPublic.push({
          ...item,
          ownerId: item.ownerId || uidFromKey,
          cloneCount: Number(item.cloneCount) || 0,
        })
      }
    })
  })

  return allPublic.sort((a, b) => {
    if ((b.cloneCount || 0) !== (a.cloneCount || 0)) return (b.cloneCount || 0) - (a.cloneCount || 0)
    return new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()
  })
}

export async function cloneProgramToMyBankAsync(source, { ownerId, authorName }) {
  if (!ownerId) throw new Error('กรุณาเข้าสู่ระบบก่อนบันทึกเข้าคลัง')
  const myList = await loadMyProgramsAsync(ownerId)
  const cloned = {
    ...source,
    id: `prog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ownerId,
    authorName: authorName || 'ผู้ใช้งาน',
    title: `${source.title} (คัดลอก)`,
    isPublic: false,
    shareCode: generateProgramShareCode(),
    cloneCount: 0,
    updatedAt: new Date().toISOString(),
  }
  await saveMyProgramsAsync(ownerId, [cloned, ...myList])

  if (source.ownerId) {
    try {
      const origList = await loadMyProgramsAsync(source.ownerId)
      const updatedOrig = origList.map((p) =>
        p.id === source.id ? { ...p, cloneCount: (Number(p.cloneCount) || 0) + 1 } : p
      )
      await saveMyProgramsAsync(source.ownerId, updatedOrig)
    } catch {
      // ignore
    }
  }
  return cloned
}
