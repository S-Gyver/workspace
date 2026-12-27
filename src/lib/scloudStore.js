import { supabase } from './supabase'

export const CLOUDINARY_CONFIG = {
  cloudName: 'xn7rvu6g',
  uploadPreset: 'gyver_live',
  baseFolder: 'workspace',
}

// แบ่งพาร์ทชิ้นละ 9 MB เพื่อให้ผ่านข้อจำกัด 10 MB/ไฟล์ ของ Cloudinary แผนฟรีได้อัตโนมัติ
export const CHUNK_SIZE_BYTES = 9 * 1024 * 1024

export function detectFileCategory(filename = '') {
  const lower = String(filename || '').toLowerCase()
  if (/\.(exe|msi|msix|dmg|pkg|apk|deb|rpm|appimage|iso)$/.test(lower)) return 'installer'
  if (/\.(zip|rar|7z|tar|gz|tgz|bz2|xz)$/.test(lower)) return 'archive'
  if (/\.(ps1|bat|cmd|sh|py|js|ts|vbs|reg|json|yaml|yml|sql)$/.test(lower)) return 'script'
  return 'document'
}

export function detectFileVersion(filename = '') {
  const match = String(filename || '').match(/(?:v|ver|version)?[\s._-]?(\d+\.\d+(?:\.\d+)?)/i)
  return match ? match[1] : ''
}

export function formatBytes(bytes = 0) {
  const b = Number(bytes) || 0
  if (b < 1024) return `${b} B`
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export function getUserFolderSlug(user) {
  const raw = user?.email
    ? user.email.includes('@')
      ? user.email.split('@')[0]
      : user.email
    : user?.name || user?.id || 'guest'
  return String(raw)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'user'
}

export function normalizeExternalDownloadUrl(rawUrl = '') {
  const url = String(rawUrl || '').trim()
  if (!url) return ''
  const gdMatch = url.match(/drive\.google\.com\/file\/d\/([^/?#]+)/i)
  if (gdMatch) {
    return `https://drive.google.com/uc?export=download&id=${gdMatch[1]}`
  }
  const gdOpenMatch = url.match(/drive\.google\.com\/open\?id=([^&#]+)/i)
  if (gdOpenMatch) {
    return `https://drive.google.com/uc?export=download&id=${gdOpenMatch[1]}`
  }
  return url
}

function userFilesKey(userId) {
  return `scloud_files_${userId}`
}

export const TRASH_RETENTION_DAYS = 3
export const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000

export async function loadUserCloudFilesAsync(userId) {
  if (!supabase || !userId) return []
  const { data, error } = await supabase
    .from('system_settings')
    .select('value')
    .eq('key', userFilesKey(userId))
    .maybeSingle()
  if (error || !Array.isArray(data?.value)) return []

  const now = Date.now()
  const list = data.value
  const kept = list.filter((f) => {
    if (!f?.deletedAt) return true
    const delMs = new Date(f.deletedAt).getTime()
    if (Number.isNaN(delMs)) return true
    return now - delMs < TRASH_RETENTION_MS
  })

  // ลบไฟล์ในถังขยะที่ครบกำหนด 3 วันออกจากฐานข้อมูลอัตโนมัติ
  if (kept.length !== list.length) {
    saveUserCloudFilesAsync(userId, kept).catch(() => {})
  }
  return kept
}

export async function findUserCloudFileAsync(userId, fileId) {
  const list = await loadUserCloudFilesAsync(userId)
  return list.find((f) => f.id === fileId) || null
}

const DRIVE_PINS_KEY = 'scloud_drive_pins'

async function loadDrivePinsMapAsync() {
  if (!supabase) return {}
  const { data, error } = await supabase
    .from('system_settings')
    .select('value')
    .eq('key', DRIVE_PINS_KEY)
    .maybeSingle()
  if (error || !data?.value || typeof data.value !== 'object') return {}
  return data.value // { "4829": "user-uuid", ... }
}

async function saveDrivePinsMapAsync(map) {
  if (!supabase) return
  await supabase.from('system_settings').upsert({
    key: DRIVE_PINS_KEY,
    value: map,
    updated_at: new Date().toISOString(),
  })
}

export async function getOrCreateDrivePinAsync(userId) {
  if (!supabase || !userId) return ''
  const map = await loadDrivePinsMapAsync()
  const existing = Object.entries(map).find(([, uid]) => uid === userId)
  if (existing) return existing[0]

  let pin = ''
  for (let i = 0; i < 30; i += 1) {
    const candidate = String(Math.floor(1000 + Math.random() * 9000))
    if (!map[candidate]) {
      pin = candidate
      break
    }
  }
  if (!pin) pin = String(Math.floor(1000 + Math.random() * 9000))
  const next = { ...map, [pin]: userId }
  await saveDrivePinsMapAsync(next)
  return pin
}

export async function regenerateDrivePinAsync(userId) {
  if (!supabase || !userId) return ''
  const map = await loadDrivePinsMapAsync()
  const cleaned = {}
  Object.entries(map).forEach(([k, uid]) => {
    if (uid !== userId) cleaned[k] = uid
  })
  let pin = ''
  for (let i = 0; i < 30; i += 1) {
    const candidate = String(Math.floor(1000 + Math.random() * 9000))
    if (!cleaned[candidate]) {
      pin = candidate
      break
    }
  }
  if (!pin) pin = String(Math.floor(1000 + Math.random() * 9000))
  cleaned[pin] = userId
  await saveDrivePinsMapAsync(cleaned)
  return pin
}

export async function resolveDrivePinAsync(pin) {
  const clean = String(pin || '').trim()
  if (!clean) return null
  const map = await loadDrivePinsMapAsync()
  return map[clean] || null
}

export async function loadPublicDriveAsync(userId) {
  if (!supabase || !userId) return { owner: null, files: [] }
  const [files, profileRes] = await Promise.all([
    loadUserCloudFilesAsync(userId),
    supabase
      .from('profiles')
      .select('id, email, display_name, avatar_url')
      .eq('id', userId)
      .maybeSingle(),
  ])
  const p = profileRes?.data || null
  const owner = p
    ? {
        id: p.id,
        name: p.display_name || p.email?.split('@')[0] || 'ผู้ใช้งาน',
        username: p.email?.includes('@') ? p.email.split('@')[0] : p.email || 'user',
        avatar: p.avatar_url || '',
      }
    : null
  // แสดงเฉพาะรายการที่เจ้าของเปิดให้แสดง (isPublic === true) และไม่อยู่ในถังขยะ
  const visibleFiles = files.filter((f) => f.isPublic === true && !f.deletedAt)
  return { owner, files: visibleFiles }
}

export async function saveUserCloudFilesAsync(userId, files) {
  if (!supabase || !userId) throw new Error('กรุณาเข้าสู่ระบบก่อนใช้งานพื้นที่เก็บไฟล์ส่วนตัว')
  const list = Array.isArray(files) ? files : []
  const { error } = await supabase.from('system_settings').upsert({
    key: userFilesKey(userId),
    value: list,
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
  return list
}

function uploadSingleBlobToCloudinary(blob, { filename, folder, resourceEndpoint = 'raw', onProgress }) {
  return new Promise((resolve, reject) => {
    const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(
      CLOUDINARY_CONFIG.cloudName
    )}/${resourceEndpoint}/upload`

    const formData = new FormData()
    formData.append('file', blob, filename)
    formData.append('upload_preset', CLOUDINARY_CONFIG.uploadPreset)
    if (folder) formData.append('folder', folder)

    const xhr = new XMLHttpRequest()
    xhr.open('POST', url, true)

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && typeof onProgress === 'function') {
        onProgress(ev.loaded, ev.total)
      }
    }

    xhr.onload = () => {
      try {
        const res = JSON.parse(xhr.responseText || '{}')
        if (xhr.status >= 200 && xhr.status < 300 && res.secure_url) {
          resolve({
            url: res.secure_url,
            publicId: res.public_id || '',
            bytes: Number(res.bytes) || blob.size || 0,
          })
        } else {
          const msg = res?.error?.message || `อัปโหลดไม่สำเร็จ (HTTP ${xhr.status})`
          reject(new Error(msg))
        }
      } catch {
        reject(new Error(`อัปโหลดไม่สำเร็จ (HTTP ${xhr.status})`))
      }
    }

    xhr.onerror = () => {
      reject(new Error('เชื่อมต่อเซิร์ฟเวอร์อัปโหลดไม่สำเร็จ'))
    }

    xhr.send(formData)
  })
}

const CLOUDINARY_BLOCKED_EXT =
  /\.(exe|msi|msix|bin|bat|cmd|com|scr|dll|vbs|ps1|sh|apk|dmg|pkg|iso|lnk|url|reg|inf|sys|jar|html?|php|js|py|zip|rar|7z|tar|gz|bz2|xz|pdf)$/i

/**
 * อัปโหลดไฟล์อัตโนมัติ:
 * - ไฟล์รูป/วิดีโอปกติ (<= 9 MB): อัปโหลดชิ้นเดียวตรงๆ (เพื่อเปิดดูพรีวิวได้ทันที)
 * - ไฟล์เอกสาร/บีบอัด/โปรแกรม (.zip, .rar, .7z, .pdf, .exe, .lnk, .bat ฯลฯ) หรือไฟล์ใหญ่กว่า 9 MB:
 *   ห่อ/แบ่งเป็นชิ้น .txt ชิ้นละ 9 MB อัตโนมัติ (ไม่ติดบล็อก HTTP 401 ของ .zip/.pdf) แล้วรวมกลับเป็นไฟล์ชื่อเดิมตอนดาวน์โหลด
 */
export async function uploadFileToCloudAsync(file, { folder = 's-cloud', onProgress, signal } = {}) {
  const totalBytes = file.size || 0
  const isImageOrVideo = /^(image|video)\//i.test(file.type || '')
  const needsSafeChunking =
    !isImageOrVideo || totalBytes > CHUNK_SIZE_BYTES || CLOUDINARY_BLOCKED_EXT.test(file.name || '')

  // Single-part direct upload (เฉพาะรูปภาพ/วิดีโอ <= 9 MB)
  if (!needsSafeChunking) {
    try {
      const res = await uploadSingleBlobToCloudinary(file, {
        filename: file.name,
        folder,
        resourceEndpoint: 'auto',
        onProgress: (loaded, total) => {
          const pct = total ? Math.min(99, Math.round((loaded / total) * 100)) : 50
          onProgress?.({ pct, currentPart: 1, totalParts: 1 })
        },
      })
      onProgress?.({ pct: 100, currentPart: 1, totalParts: 1 })
      return {
        isMultiPart: false,
        url: res.url,
        publicId: res.publicId,
        bytes: res.bytes || totalBytes,
        parts: [],
      }
    } catch (err) {
      if (!/not allowed|extension|unsupported/i.test(String(err?.message || ''))) {
        throw err
      }
    }
  }

  // Safe chunked upload (9 MB parts stored as .txt so Cloudinary raw/upload accepts any file type)
  const totalParts = Math.max(1, Math.ceil(totalBytes / CHUNK_SIZE_BYTES))
  const batchId = `mp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  const partFolder = `${folder}/${batchId}`
  const parts = new Array(totalParts)
  const loadedPerPart = new Array(totalParts).fill(0)
  let completedParts = 0

  const emitProgress = () => {
    const totalLoaded = loadedPerPart.reduce((sum, n) => sum + n, 0)
    const pct = Math.min(99, Math.round((totalLoaded / Math.max(1, totalBytes)) * 100))
    onProgress?.({
      pct,
      currentPart: Math.min(totalParts, completedParts + 1),
      totalParts,
    })
  }

  const uploadOnePart = async (partIndex) => {
    if (signal?.aborted) throw new Error('ยกเลิกการอัปโหลดแล้ว')
    const start = partIndex * CHUNK_SIZE_BYTES
    const end = Math.min(totalBytes, start + CHUNK_SIZE_BYTES)
    const slice = new Blob([file.slice(start, end)], { type: 'text/plain' })
    const partName = `part_${String(partIndex + 1).padStart(3, '0')}.txt`

    let lastErr = null
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (signal?.aborted) throw new Error('ยกเลิกการอัปโหลดแล้ว')
      try {
        const res = await uploadSingleBlobToCloudinary(slice, {
          filename: partName,
          folder: partFolder,
          resourceEndpoint: 'raw',
          onProgress: (loaded) => {
            loadedPerPart[partIndex] = Math.min(slice.size, loaded)
            emitProgress()
          },
        })
        loadedPerPart[partIndex] = slice.size
        completedParts += 1
        parts[partIndex] = {
          index: partIndex + 1,
          url: res.url,
          bytes: slice.size,
        }
        emitProgress()
        return
      } catch (err) {
        lastErr = err
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)))
      }
    }
    throw lastErr || new Error(`อัปโหลดพาร์ทที่ ${partIndex + 1} ไม่สำเร็จ`)
  }

  // อัปโหลดพร้อมกันทีละ 2 พาร์ท เพื่อให้เร็วและเสถียร
  let nextIdx = 0
  const concurrency = Math.min(2, totalParts)
  const workers = Array.from({ length: concurrency }, async () => {
    while (nextIdx < totalParts) {
      const idx = nextIdx
      nextIdx += 1
      await uploadOnePart(idx)
    }
  })

  await Promise.all(workers)
  onProgress?.({ pct: 100, currentPart: totalParts, totalParts })

  return {
    isMultiPart: true,
    url: parts[0]?.url || '',
    publicId: batchId,
    bytes: totalBytes,
    parts,
  }
}

/**
 * ดาวน์โหลดไฟล์แบบรวมพาร์ทอัตโนมัติในเบราว์เซอร์ แล้วเซฟเป็นไฟล์ต้นฉบับชื่อเดิมเป๊ะ
 */
export async function downloadAndReassembleFileAsync(fileItem, { onProgress } = {}) {
  if (!fileItem) throw new Error('ไม่พบข้อมูลไฟล์')

  if (!fileItem.isMultiPart || !Array.isArray(fileItem.parts) || fileItem.parts.length === 0) {
    if (fileItem.url) {
      window.open(fileItem.url, '_blank', 'noopener,noreferrer')
    }
    return
  }

  const orderedParts = [...fileItem.parts].sort((a, b) => (a.index || 0) - (b.index || 0))
  const totalParts = orderedParts.length
  const buffers = new Array(totalParts)
  let doneCount = 0

  onProgress?.({ pct: 1, currentPart: 1, totalParts })

  let nextIdx = 0
  const concurrency = Math.min(3, totalParts)
  const workers = Array.from({ length: concurrency }, async () => {
    while (nextIdx < totalParts) {
      const idx = nextIdx
      nextIdx += 1
      const part = orderedParts[idx]
      const resp = await fetch(part.url)
      if (!resp.ok) {
        throw new Error(`ดาวน์โหลดพาร์ทที่ ${idx + 1}/${totalParts} ไม่สำเร็จ (HTTP ${resp.status})`)
      }
      buffers[idx] = await resp.arrayBuffer()
      doneCount += 1
      onProgress?.({
        pct: Math.round((doneCount / totalParts) * 100),
        currentPart: doneCount,
        totalParts,
      })
    }
  })

  await Promise.all(workers)

  const mergedBlob = new Blob(buffers, { type: 'application/octet-stream' })
  const blobUrl = URL.createObjectURL(mergedBlob)
  const a = document.createElement('a')
  a.href = blobUrl
  a.download = fileItem.filename || `${fileItem.title || 'download'}`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(blobUrl), 15000)
}

// ====================================================
// S-Cloud Dropbox (ระบบรับงานจากเครื่องลูก — Atomic rows ใน system_settings)
// ====================================================

/**
 * บีบอัดรูปภาพ (ไฟล์หรือภาพแคปหน้าจอ) เป็น WebP คุณภาพชัดแต่ขนาดเล็กมาก (ประหยัดพื้นที่ 80-90%)
 */
export function compressImageToWebPBlobAsync(fileOrBlob, { maxWidth = 1440, quality = 0.78 } = {}) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const objUrl = URL.createObjectURL(fileOrBlob)
    img.onload = () => {
      try {
        let w = img.naturalWidth || img.width
        let h = img.naturalHeight || img.height
        if (w > maxWidth) {
          h = Math.round((h * maxWidth) / w)
          w = maxWidth
        }
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, w)
        canvas.height = Math.max(1, h)
        const ctx = canvas.getContext('2d')
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objUrl)
            if (blob) resolve(blob)
            else reject(new Error('แปลงรูปเป็น WebP ไม่สำเร็จ'))
          },
          'image/webp',
          quality
        )
      } catch (err) {
        URL.revokeObjectURL(objUrl)
        reject(err)
      }
    }
    img.onerror = () => {
      URL.revokeObjectURL(objUrl)
      reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพนี้ได้'))
    }
    img.src = objUrl
  })
}

/**
 * จับภาพหน้าจอเครื่องลูก 1 เฟรมแล้วแปลงเป็น WebP ประหยัดพื้นที่ทันที
 */
export async function captureScreenToWebPBlobAsync({ maxWidth = 1440, quality = 0.78 } = {}) {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    throw new Error('เบราว์เซอร์นี้ไม่รองรับการแคปหน้าจอตรง (ลองกด Win+Shift+S แล้วกด Ctrl+V วางรูปแทนได้เลย)')
  }
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { cursor: 'always' },
    audio: false,
  })
  try {
    const video = document.createElement('video')
    video.srcObject = stream
    video.muted = true
    await video.play()
    await new Promise((r) => setTimeout(r, 180))

    let w = video.videoWidth || 1280
    let h = video.videoHeight || 720
    if (w > maxWidth) {
      h = Math.round((h * maxWidth) / w)
      w = maxWidth
    }
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, w)
    canvas.height = Math.max(1, h)
    const ctx = canvas.getContext('2d')
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('สร้างภาพแคปหน้าจอไม่สำเร็จ'))),
        'image/webp',
        quality
      )
    })
    return blob
  } finally {
    stream.getTracks().forEach((t) => t.stop())
  }
}

/**
 * แปลงลิงก์ Cloudinary ให้ส่งไฟล์แบบประหยัดพื้นที่ (q_auto:eco, f_auto) สำหรับวิดีโอ/รูป
 */
export function buildOptimizedMediaUrl(url, kind = 'image') {
  if (!url || !url.includes('/upload/')) return url
  if (kind === 'video') {
    return url.replace('/upload/', '/upload/q_auto:eco,vc_auto,w_1280,c_limit/')
  }
  return url
}

export async function uploadDropboxSubmissionMediaAsync(
  fileOrBlob,
  { folder = 'workspace/dropbox', filename = 'work.webp', mediaKind = 'image', onProgress } = {}
) {
  // 1) รูปภาพ: บีบอัดเป็น WebP ประหยัดพื้นที่
  if (mediaKind === 'image') {
    const webpBlob = await compressImageToWebPBlobAsync(fileOrBlob, { maxWidth: 1440, quality: 0.78 })
    const finalName = `${filename.replace(/\.[^/.]+$/, '') || 'screenshot'}.webp`
    const res = await uploadSingleBlobToCloudinary(webpBlob, {
      filename: finalName,
      folder,
      resourceEndpoint: 'image',
      onProgress: (loaded, total) => {
        onProgress?.(total ? Math.min(99, Math.round((loaded / total) * 100)) : 50)
      },
    })
    onProgress?.(100)
    return {
      url: res.url,
      bytes: res.bytes || webpBlob.size || 0,
      filename: finalName,
      mediaType: 'image',
      isMultiPart: false,
      parts: [],
    }
  }

  // 2) วิดีโอ: อัปโหลดขึ้น video/upload พร้อมแปลงประหยัดพื้นที่ (q_auto:eco)
  if (mediaKind === 'video') {
    const res = await uploadSingleBlobToCloudinary(fileOrBlob, {
      filename,
      folder,
      resourceEndpoint: 'video',
      onProgress: (loaded, total) => {
        onProgress?.(total ? Math.min(99, Math.round((loaded / total) * 100)) : 50)
      },
    })
    onProgress?.(100)
    return {
      url: buildOptimizedMediaUrl(res.url, 'video'),
      bytes: res.bytes || fileOrBlob.size || 0,
      filename,
      mediaType: 'video',
      isMultiPart: false,
      parts: [],
    }
  }

  // 3) ไฟล์ทั่วไปทุกชนิด (PDF, Word, ZIP, โปรเจกต์ ฯลฯ): รองรับแยกพาร์ทอัตโนมัติถ้าไฟล์ใหญ่
  const uploaded = await uploadFileToCloudAsync(fileOrBlob, {
    folder,
    onProgress: ({ pct }) => onProgress?.(pct),
  })
  return {
    url: uploaded.url,
    bytes: uploaded.bytes || fileOrBlob.size || 0,
    filename,
    mediaType: 'file',
    isMultiPart: Boolean(uploaded.isMultiPart),
    parts: uploaded.parts || [],
  }
}

export async function submitDropboxWorkAsync(folderId, submission) {
  if (!supabase || !folderId) throw new Error('ยังไม่ได้เชื่อมต่อฐานข้อมูล')
  const subId = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  const payload = {
    id: subId,
    folderId,
    studentName: String(submission.studentName || '').trim(),
    classLevel: String(submission.classLevel || '').trim(),
    studentNo: String(submission.studentNo || '').trim(),
    note: String(submission.note || '').trim(),
    url: submission.url || '',
    filename: submission.filename || 'work.webp',
    mediaType: submission.mediaType || 'image', // 'image' | 'video' | 'file'
    isMultiPart: Boolean(submission.isMultiPart),
    parts: Array.isArray(submission.parts) ? submission.parts : [],
    bytes: Number(submission.bytes) || 0,
    createdAt: new Date().toISOString(),
  }
  const { error } = await supabase.from('system_settings').upsert({
    key: `scloud_sub_${folderId}_${subId}`,
    value: payload,
    updated_at: payload.createdAt,
  })
  if (error) throw error
  return payload
}

export async function fetchDropboxSubmissionsAsync(folderId) {
  if (!supabase || !folderId) return []
  const { data, error } = await supabase
    .from('system_settings')
    .select('value')
    .like('key', `scloud_sub_${folderId}_%`)
  if (error || !Array.isArray(data)) return []
  return data
    .map((r) => r.value)
    .filter(Boolean)
    .sort((a, b) => {
      const clsCmp = String(a.classLevel || '').localeCompare(String(b.classLevel || ''), 'th', { numeric: true })
      if (clsCmp !== 0) return clsCmp
      const noA = parseInt(a.studentNo, 10) || 9999
      const noB = parseInt(b.studentNo, 10) || 9999
      if (noA !== noB) return noA - noB
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    })
}

export async function deleteDropboxSubmissionAsync(folderId, subId) {
  if (!supabase || !folderId || !subId) return
  const { error } = await supabase
    .from('system_settings')
    .delete()
    .eq('key', `scloud_sub_${folderId}_${subId}`)
  if (error) throw error
}

