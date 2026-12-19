import { supabase } from './supabase'

export const DEFAULT_WALLPAPER_CONFIG = {
  wallpaperId: 'misty-mountains',
  wallpaperFit: 'fill',
  customWallpapers: [],
  dockIds: null,
  widgets: null,
}

function getWallpaperKey(userId) {
  return `user_wallpaper:${userId}`
}

export async function loadUserWallpaperConfigAsync(userId) {
  if (!supabase || !userId) return { ...DEFAULT_WALLPAPER_CONFIG }
  try {
    const { data, error } = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', getWallpaperKey(userId))
      .maybeSingle()

    if (error || !data?.value || typeof data.value !== 'object') {
      return { ...DEFAULT_WALLPAPER_CONFIG }
    }

    const v = data.value
    return {
      wallpaperId: typeof v.wallpaperId === 'string' && v.wallpaperId ? v.wallpaperId : DEFAULT_WALLPAPER_CONFIG.wallpaperId,
      wallpaperFit: typeof v.wallpaperFit === 'string' && v.wallpaperFit ? v.wallpaperFit : DEFAULT_WALLPAPER_CONFIG.wallpaperFit,
      customWallpapers: Array.isArray(v.customWallpapers) ? v.customWallpapers : [],
      dockIds: Array.isArray(v.dockIds) ? v.dockIds : null,
      widgets: Array.isArray(v.widgets) ? v.widgets : null,
    }
  } catch {
    return { ...DEFAULT_WALLPAPER_CONFIG }
  }
}

export async function saveUserWallpaperConfigAsync(userId, config) {
  if (!supabase) {
    throw new Error('ยังไม่ได้เชื่อมต่อฐานข้อมูล Supabase')
  }
  if (!userId) {
    return false
  }

  const payload = {
    wallpaperId: config.wallpaperId || DEFAULT_WALLPAPER_CONFIG.wallpaperId,
    wallpaperFit: config.wallpaperFit || DEFAULT_WALLPAPER_CONFIG.wallpaperFit,
    customWallpapers: Array.isArray(config.customWallpapers) ? config.customWallpapers : [],
    dockIds: Array.isArray(config.dockIds) ? config.dockIds : null,
    widgets: Array.isArray(config.widgets) ? config.widgets : null,
  }

  const { error } = await supabase.from('system_settings').upsert({
    key: getWallpaperKey(userId),
    value: payload,
    updated_at: new Date().toISOString(),
  })

  if (error) {
    throw new Error(error.message || 'บันทึกภาพพื้นหลังลง Supabase ไม่สำเร็จ')
  }
  return true
}
