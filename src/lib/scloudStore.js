import { supabase } from './supabase'

export const CLOUDINARY_CONFIG = {
  cloudName: 'xn7rvu6g',
  uploadPreset: 'gyver_live',
  baseFolder: 's-cloud',
}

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

function userFilesKey(userId) {
  return `scloud_files_${userId}`
}

export async function loadUserCloudFilesAsync(userId) {
  if (!supabase || !userId) return []
  const { data, error } = await supabase
    .from('system_settings')
    .select('value')
    .eq('key', userFilesKey(userId))
    .maybeSingle()
  if (error || !Array.isArray(data?.value)) return []
  return data.value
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

export function uploadFileToCloudAsync(file, { folder = 's-cloud', onProgress } = {}) {
  return new Promise((resolve, reject) => {
    const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(CLOUDINARY_CONFIG.cloudName)}/auto/upload`
    const formData = new FormData()
    formData.append('file', file)
    formData.append('upload_preset', CLOUDINARY_CONFIG.uploadPreset)
    if (folder) formData.append('folder', folder)

    const xhr = new XMLHttpRequest()
    xhr.open('POST', url, true)

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && typeof onProgress === 'function') {
        const pct = Math.min(99, Math.round((ev.loaded / ev.total) * 100))
        onProgress(pct)
      }
    }

    xhr.onload = () => {
      try {
        const res = JSON.parse(xhr.responseText || '{}')
        if (xhr.status >= 200 && xhr.status < 300 && res.secure_url) {
          onProgress?.(100)
          resolve({
            url: res.secure_url,
            publicId: res.public_id || '',
            resourceType: res.resource_type || 'raw',
            bytes: Number(res.bytes) || file.size || 0,
            format: res.format || '',
            originalFilename: res.original_filename || file.name,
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
      reject(new Error('อัปโหลดไฟล์ไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ต'))
    }

    xhr.send(formData)
  })
}
