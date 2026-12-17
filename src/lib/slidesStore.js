import { supabase } from './supabase'

export function generateSlideShareCode() {
  return String(Math.floor(1000 + Math.random() * 9000))
}

function slidesKey(userId) {
  return `gyver_slides_${userId}`
}

export async function loadMySlideSubjectsAsync(userId) {
  if (!supabase || !userId) return []
  const { data, error } = await supabase
    .from('system_settings')
    .select('value')
    .eq('key', slidesKey(userId))
    .maybeSingle()
  if (error || !Array.isArray(data?.value)) return []
  return data.value.map((d) => ({
    ...d,
    ownerId: d.ownerId || userId,
    isPublic: Boolean(d.isPublic),
    shareCode: d.shareCode || generateSlideShareCode(),
    cloneCount: Number(d.cloneCount) || 0,
    slides: Array.isArray(d.slides) ? d.slides : [],
  }))
}

export async function saveMySlideSubjectsAsync(userId, subjects) {
  if (!supabase || !userId) throw new Error('กรุณาเข้าสู่ระบบก่อนบันทึกสไลด์')
  const clean = (Array.isArray(subjects) ? subjects : []).map((d) => ({
    ...d,
    ownerId: d.ownerId || userId,
    isPublic: Boolean(d.isPublic),
    shareCode: d.shareCode || generateSlideShareCode(),
    cloneCount: Number(d.cloneCount) || 0,
    slides: Array.isArray(d.slides) ? d.slides : [],
  }))
  const { error } = await supabase.from('system_settings').upsert({
    key: slidesKey(userId),
    value: clean,
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
  return clean
}

export async function fetchPublicSlideSubjectsAsync() {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('system_settings')
    .select('key, value')
    .like('key', 'gyver_slides_%')
  if (error || !Array.isArray(data)) return []

  const allPublic = []
  data.forEach((row) => {
    const uidFromKey = String(row.key || '').replace(/^gyver_slides_/, '')
    const list = Array.isArray(row.value) ? row.value : []
    list.forEach((item) => {
      if (item && item.isPublic) {
        const visibleSlides = (Array.isArray(item.slides) ? item.slides : []).filter(
          (s) => s && !s.hiddenFromShare
        )
        allPublic.push({
          ...item,
          ownerId: item.ownerId || uidFromKey,
          slides: visibleSlides,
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

export async function cloneSlideSubjectToMyBankAsync(source, { ownerId, authorName }) {
  if (!ownerId) throw new Error('กรุณาเข้าสู่ระบบก่อนบันทึกเข้าคลัง')
  const myList = await loadMySlideSubjectsAsync(ownerId)
  const cloned = {
    id: `deck-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ownerId,
    authorName: authorName || 'ผู้ใช้งาน',
    title: `${source.title} (คัดลอก)`,
    subjectCode: source.subjectCode || '',
    category: source.category || '',
    description: source.description || '',
    isPublic: false,
    shareCode: generateSlideShareCode(),
    cloneCount: 0,
    slides: (Array.isArray(source.slides) ? source.slides : []).filter((s) => s && !s.hiddenFromShare),
    updatedAt: new Date().toISOString(),
  }
  await saveMySlideSubjectsAsync(ownerId, [cloned, ...myList])

  // เพิ่มยอด cloneCount ให้เจ้าของต้นฉบับ (best-effort)
  if (source.ownerId) {
    try {
      const origList = await loadMySlideSubjectsAsync(source.ownerId)
      const updatedOrig = origList.map((d) =>
        d.id === source.id ? { ...d, cloneCount: (Number(d.cloneCount) || 0) + 1 } : d
      )
      await saveMySlideSubjectsAsync(source.ownerId, updatedOrig)
    } catch {
      // ignore
    }
  }
  return cloned
}

export async function cloneSingleSlideToMyBankAsync(
  slide,
  sourceSubject,
  { ownerId, authorName, creditUsername }
) {
  if (!ownerId) throw new Error('กรุณาเข้าสู่ระบบก่อนบันทึกเข้าคลัง')
  const myList = await loadMySlideSubjectsAsync(ownerId)
  const creditTag = creditUsername ? `เครดิตจาก @${creditUsername}` : ''
  const targetTitle = sourceSubject?.title
    ? `${sourceSubject.title} (${creditUsername ? `@${creditUsername}` : 'คัดลอก'})`
    : 'สไลด์ที่บันทึกไว้'

  const clonedSlide = {
    ...slide,
    id: `sl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    hiddenFromShare: false,
  }

  const existingIdx = myList.findIndex((d) => d.title === targetTitle)
  let nextList
  if (existingIdx >= 0) {
    nextList = myList.map((d, idx) =>
      idx === existingIdx
        ? {
            ...d,
            slides: [...(d.slides || []), clonedSlide],
            updatedAt: new Date().toISOString(),
          }
        : d
    )
  } else {
    const newSubject = {
      id: `deck-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ownerId,
      authorName: authorName || 'ผู้ใช้งาน',
      title: targetTitle,
      subjectCode: sourceSubject?.subjectCode || '',
      category: sourceSubject?.category || '',
      description: creditTag,
      isPublic: false,
      shareCode: generateSlideShareCode(),
      cloneCount: 0,
      slides: [clonedSlide],
      updatedAt: new Date().toISOString(),
    }
    nextList = [newSubject, ...myList]
  }

  await saveMySlideSubjectsAsync(ownerId, nextList)
  return clonedSlide
}
