import { supabase } from './supabase'

const CLOUDINARY_CFG_KEY = 'scloud_cloudinary_cfg'
const LOCAL_CFG_KEY = 'gyver_scloud_cloudinary_cfg'

export const DEFAULT_CLOUDINARY_CONFIG = {
  cloudName: 'xn7rvu6g',
  uploadPreset: 'gyver_live',
  baseFolder: 's-cloud',
}

export function getLocalCloudinaryConfig() {
  try {
    const raw = localStorage.getItem(LOCAL_CFG_KEY)
    if (!raw) return DEFAULT_CLOUDINARY_CONFIG
    const parsed = JSON.parse(raw)
    return {
      cloudName: String(parsed?.cloudName || '').trim() || DEFAULT_CLOUDINARY_CONFIG.cloudName,
      uploadPreset: String(parsed?.uploadPreset || '').trim() || DEFAULT_CLOUDINARY_CONFIG.uploadPreset,
      baseFolder: String(parsed?.baseFolder || '').trim() || DEFAULT_CLOUDINARY_CONFIG.baseFolder,
    }
  } catch {
    return DEFAULT_CLOUDINARY_CONFIG
  }
}

export async function loadCloudinaryConfigAsync() {
  const local = getLocalCloudinaryConfig()
  if (!supabase) return local
  try {
    const { data, error } = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', CLOUDINARY_CFG_KEY)
      .maybeSingle()
    if (error || !data?.value) return local
    const cfg = {
      cloudName: String(data.value.cloudName || '').trim() || DEFAULT_CLOUDINARY_CONFIG.cloudName,
      uploadPreset: String(data.value.uploadPreset || '').trim() || DEFAULT_CLOUDINARY_CONFIG.uploadPreset,
      baseFolder: String(data.value.baseFolder || '').trim() || DEFAULT_CLOUDINARY_CONFIG.baseFolder,
    }
    try {
      localStorage.setItem(LOCAL_CFG_KEY, JSON.stringify(cfg))
    } catch {
      // ignore
    }
    return cfg
  } catch {
    return local
  }
}

export async function saveCloudinaryConfigAsync({ cloudName = '', uploadPreset = '', baseFolder = 's-cloud' }) {
  const cfg = {
    cloudName: String(cloudName || '').trim(),
    uploadPreset: String(uploadPreset || '').trim(),
    baseFolder: String(baseFolder || 's-cloud').trim() || 's-cloud',
  }
  try {
    localStorage.setItem(LOCAL_CFG_KEY, JSON.stringify(cfg))
  } catch {
    // ignore
  }
  if (supabase) {
    const { error } = await supabase.from('system_settings').upsert({
      key: CLOUDINARY_CFG_KEY,
      value: cfg,
      updated_at: new Date().toISOString(),
    })
    if (error) throw error
  }
  return cfg
}

export function detectFileCategory(filename = '') {
  const lower = String(filename || '').toLowerCase()
  if (/\.(exe|msi|dmg|pkg|apk|deb|rpm|appimage)$/.test(lower)) return 'installer'
  if (/\.(zip|rar|7z|tar|gz|bz2|xz)$/.test(lower)) return 'archive'
  if (/\.(ps1|bat|cmd|sh|py|js|ts|vbs|reg|json|yaml|yml)$/.test(lower)) return 'script'
  return 'document'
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

export function uploadFileToCloudinaryAsync(
  file,
  { cloudName, uploadPreset, folder = 's-cloud', onProgress } = {}
) {
  return new Promise((resolve, reject) => {
    const cleanCloud = String(cloudName || '').trim()
    const cleanPreset = String(uploadPreset || '').trim()
    if (!cleanCloud || !cleanPreset) {
      reject(new Error('กรุณาตั้งค่า Cloudinary (Cloud Name และ Upload Preset) ก่อนอัปโหลดไฟล์'))
      return
    }

    const url = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cleanCloud)}/auto/upload`
    const formData = new FormData()
    formData.append('file', file)
    formData.append('upload_preset', cleanPreset)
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
      reject(new Error('เชื่อมต่อ Cloudinary ไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตหรือ Cloud Name'))
    }

    xhr.send(formData)
  })
}
