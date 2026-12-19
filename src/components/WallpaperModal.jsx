import { useEffect, useRef, useState } from 'react'
import {
  Check,
  Cloud,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Maximize2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { convertImageToWebP } from '../lib/imageUtils'

export const WALLPAPER_FIT_OPTIONS = [
  { id: 'fill', short: 'เต็มจอ', label: 'เต็มหน้าจอ (Fill)', desc: 'ขยายเต็มพื้นที่โดยรักษาสัดส่วนภาพ' },
  { id: 'fit', short: 'พอดีจอ', label: 'พอดีจอ (Fit)', desc: 'แสดงภาพครบทั้งใบโดยไม่ตัดขอบ' },
  { id: 'stretch', short: 'ยืดเต็ม', label: 'ยืดเต็มจอ (Stretch)', desc: 'ยืดภาพให้เต็มความกว้างและสูงของจอ' },
  { id: 'tile', short: 'เรียงซ้ำ', label: 'เรียงต่อกัน (Tile)', desc: 'วางภาพซ้ำเรียงต่อกันเต็มหน้าจอ' },
  { id: 'center', short: 'กึ่งกลาง', label: 'กึ่งกลาง (Center)', desc: 'วางภาพขนาดจริงไว้ตรงกลางหน้าจอ' },
]

export function getWallpaperStyle(wallpaper, fit = 'fill') {
  if (!wallpaper?.url) {
    return { background: wallpaper?.gradient }
  }
  const base = { backgroundImage: `url("${wallpaper.url}")` }
  switch (fit) {
    case 'fit':
      return { ...base, backgroundSize: 'contain', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' }
    case 'stretch':
      return { ...base, backgroundSize: '100% 100%', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' }
    case 'tile':
      return { ...base, backgroundSize: 'auto', backgroundPosition: 'top left', backgroundRepeat: 'repeat' }
    case 'center':
      return { ...base, backgroundSize: 'auto', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' }
    case 'fill':
    default:
      return { ...base, backgroundSize: 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' }
  }
}

export const WALLPAPERS = [
  {
    id: 'misty-mountains',
    name: 'ขุนเขายามเช้า',
    url: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1920&q=80',
  },
  {
    id: 'pine-fog',
    name: 'ป่าสนสายหมอก',
    url: 'https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?auto=format&fit=crop&w=1920&q=80',
  },
  {
    id: 'aurora-night',
    name: 'แสงเหนือกลางคืน',
    url: 'https://images.unsplash.com/photo-1531366936337-7c912a4589a7?auto=format&fit=crop&w=1920&q=80',
  },
  {
    id: 'ocean-sunset',
    name: 'ทะเลพระอาทิตย์ตก',
    url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1920&q=80',
  },
  {
    id: 'forest-emerald',
    name: 'ป่าเขียวมรกต',
    gradient: 'linear-gradient(135deg, #0b1f17 0%, #1B4332 48%, #0f2922 100%)',
  },
  {
    id: 'dark-cyber',
    name: 'Dark Slate เรียบหรู',
    gradient: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #090d16 100%)',
  },
  {
    id: 'warm-dusk',
    name: 'ยามเย็นอบอุ่น',
    gradient: 'linear-gradient(135deg, #1c1917 0%, #7c2d12 52%, #b45309 100%)',
  },
  {
    id: 'pastel-sky',
    name: 'ท้องฟ้าพาสเทล',
    gradient: 'linear-gradient(135deg, #0ea5e9 0%, #6366f1 55%, #ec4899 100%)',
  },
]

function estimateDataUrlBytes(dataUrl) {
  const base64 = dataUrl.split(',')[1] || ''
  return Math.round((base64.length * 3) / 4)
}

export default function WallpaperModal({
  currentId,
  wallpaperFit = 'fill',
  customWallpapers = [],
  isLoggedIn = false,
  onSelect,
  onChangeFit,
  onUploadCustom,
  onDeleteCustom,
  onClose,
}) {
  const fileInputRef = useRef(null)
  const [activeTab, setActiveTab] = useState('gallery') // 'gallery' | 'custom'
  const [converting, setConverting] = useState(false)
  const [deletingId, setDeletingId] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const allWallpapers = [...customWallpapers, ...WALLPAPERS]
  const activeWallpaper = allWallpapers.find((w) => w.id === currentId) || WALLPAPERS[0]
  const activeFitObj = WALLPAPER_FIT_OPTIONS.find((o) => o.id === wallpaperFit) || WALLPAPER_FIT_OPTIONS[0]

  const processFile = async (file) => {
    if (!file) return
    if (!file.type || !file.type.startsWith('image/')) {
      setErrorMsg('กรุณาเลือกไฟล์รูปภาพเท่านั้น (JPG, PNG, WebP, GIF ฯลฯ)')
      return
    }

    setErrorMsg('')
    setConverting(true)
    try {
      let webpUrl = await convertImageToWebP(file, {
        maxSize: 1920,
        quality: 0.82,
        cropSquare: false,
      })

      if (estimateDataUrlBytes(webpUrl) > 800 * 1024) {
        webpUrl = await convertImageToWebP(file, {
          maxSize: 1600,
          quality: 0.72,
          cropSquare: false,
        })
      }

      if (!webpUrl.startsWith('data:image/webp')) {
        throw new Error('เบราว์เซอร์นี้ไม่รองรับการแปลงไฟล์เป็น WebP')
      }

      const sizeKb = Math.max(1, Math.round(estimateDataUrlBytes(webpUrl) / 1024))
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'ภาพพื้นหลังของฉัน'
      const newWallpaper = {
        id: `custom-${Date.now()}`,
        name: baseName,
        url: webpUrl,
        sizeKb,
        isCustom: true,
      }

      const ok = await onUploadCustom?.(newWallpaper)
      if (ok !== false) {
        setActiveTab('custom')
      } else {
        setErrorMsg('บันทึกภาพพื้นหลังลง Supabase ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง')
      }
    } catch (err) {
      setErrorMsg(err?.message || 'ไม่สามารถแปลงไฟล์รูปภาพเป็น WebP ได้')
    } finally {
      setConverting(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleFileChange = (e) => {
    processFile(e.target.files?.[0])
  }

  const handleDrop = (e) => {
    e.preventDefault()
    setIsDragging(false)
    processFile(e.dataTransfer.files?.[0])
  }

  const handleDelete = async (e, id) => {
    e.stopPropagation()
    if (!onDeleteCustom || deletingId) return
    setDeletingId(id)
    try {
      await onDeleteCustom(id)
    } finally {
      setDeletingId('')
    }
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-3 backdrop-blur-sm sm:p-4"
    >
      <style>{`
        @keyframes gyverModalIn {
          0%   { opacity: 0; transform: translateY(10px) scale(0.97); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>

      <div
        onClick={(e) => e.stopPropagation()}
        style={{ animation: 'gyverModalIn 220ms cubic-bezier(0.22, 1, 0.36, 1)' }}
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#0f172a]/95 text-white shadow-[0_24px_70px_rgba(0,0,0,0.65)] backdrop-blur-2xl"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#1B4332] to-emerald-500 text-white shadow-lg shadow-emerald-500/20">
              <ImageIcon className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-white">ตั้งค่าภาพพื้นหลัง (Wallpaper)</h3>
              <p className="text-[11px] text-slate-400">
                คลิกลองเปลี่ยนภาพและรูปแบบแสดงผลได้ทันทีแบบเรียลไทม์
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#1B4332] via-emerald-600 to-teal-500 px-3.5 py-1.5 text-xs font-extrabold text-[#FFFDF9] shadow transition hover:brightness-110 active:scale-95"
            >
              <Check className="h-3.5 w-3.5" />
              เสร็จสิ้น
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
              title="ปิดหน้าต่าง"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
          {/* Live Preview + Fit Mode Pills */}
          <div className="grid grid-cols-1 gap-3.5 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 sm:grid-cols-[190px_1fr]">
            {/* Mini Desktop Preview */}
            <div className="relative h-28 w-full overflow-hidden rounded-xl border border-white/15 bg-slate-950 shadow-inner">
              <div
                className="h-full w-full transition-all duration-300"
                style={getWallpaperStyle(activeWallpaper, wallpaperFit)}
              />
              {/* Fake mini topbar & dock */}
              <div className="pointer-events-none absolute inset-x-0 top-0 h-2.5 bg-slate-950/70" />
              <div className="pointer-events-none absolute bottom-1.5 left-1/2 h-2 w-16 -translate-x-1/2 rounded-full bg-white/35 backdrop-blur-xs" />
              <span className="absolute bottom-1.5 left-1.5 rounded bg-black/65 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                ตัวอย่างสด
              </span>
            </div>

            {/* Active Info & Fit Pills */}
            <div className="flex flex-col justify-between gap-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300">
                    <Sparkles className="h-3 w-3" /> กำลังใช้งานอยู่
                  </span>
                  <p className="text-sm font-extrabold text-white">{activeWallpaper?.name}</p>
                </div>
                {isLoggedIn && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                    <Cloud className="h-3 w-3" /> ซิงก์บัญชีแล้ว
                  </span>
                )}
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between text-[11px]">
                  <span className="inline-flex items-center gap-1 font-bold text-slate-300">
                    <Maximize2 className="h-3 w-3 text-emerald-300" /> การจัดวางภาพ:
                  </span>
                  <span className="text-[10px] text-slate-400">{activeFitObj.desc}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {WALLPAPER_FIT_OPTIONS.map((opt) => {
                    const active = wallpaperFit === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeFit?.(opt.id)}
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-extrabold transition ${
                          active
                            ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200 shadow-sm'
                            : 'border-white/12 bg-white/[0.04] text-slate-300 hover:border-white/25 hover:bg-white/10'
                        }`}
                      >
                        {opt.short}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Tabs: Gallery vs Custom Upload */}
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-full border border-white/12 bg-white/[0.04] p-1">
              <button
                type="button"
                onClick={() => setActiveTab('gallery')}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-extrabold transition ${
                  activeTab === 'gallery'
                    ? 'bg-emerald-500/25 text-emerald-200 shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                แกลเลอรีภาพ ({WALLPAPERS.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('custom')}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-extrabold transition ${
                  activeTab === 'custom'
                    ? 'bg-emerald-500/25 text-emerald-200 shadow-sm'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Upload className="h-3.5 w-3.5" />
                รูปของฉัน ({customWallpapers.length})
              </button>
            </div>

            <button
              type="button"
              disabled={converting}
              onClick={() => {
                setActiveTab('custom')
                fileInputRef.current?.click()
              }}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-extrabold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-50"
            >
              {converting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
              อัปโหลดรูปใหม่
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>

          {errorMsg && (
            <p className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200">
              {errorMsg}
            </p>
          )}

          {/* Tab 1: Gallery Grid */}
          {activeTab === 'gallery' && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {WALLPAPERS.map((wp) => {
                const active = wp.id === currentId
                return (
                  <button
                    key={wp.id}
                    type="button"
                    onClick={() => onSelect?.(wp.id)}
                    className={`group relative overflow-hidden rounded-2xl border-2 text-left transition-all duration-200 hover:-translate-y-0.5 ${
                      active
                        ? 'border-emerald-400 shadow-[0_0_20px_rgba(52,211,153,0.35)]'
                        : 'border-white/10 hover:border-white/30'
                    }`}
                  >
                    <div
                      className="relative h-24 w-full bg-cover bg-center"
                      style={wp.url ? { backgroundImage: `url("${wp.url}")` } : { background: wp.gradient }}
                    >
                      {active && (
                        <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-400 text-slate-950 shadow">
                          <Check className="h-3.5 w-3.5 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <div className="truncate bg-slate-900/95 px-2.5 py-1.5 text-[11px] font-bold text-slate-100">
                      {wp.name}
                    </div>
                  </button>
                )
              })}
            </div>
          )}

          {/* Tab 2: Custom Upload Zone + Uploaded Wallpapers */}
          {activeTab === 'custom' && (
            <div className="space-y-3">
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setIsDragging(true)
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => !converting && fileInputRef.current?.click()}
                className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-5 text-center transition ${
                  isDragging
                    ? 'border-emerald-400 bg-emerald-500/15'
                    : 'border-white/15 bg-white/[0.03] hover:border-emerald-400/60 hover:bg-white/[0.06]'
                }`}
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-300">
                  {converting ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <ImagePlus className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <p className="text-xs font-extrabold text-white">
                    {converting
                      ? 'กำลังแปลงไฟล์เป็น WebP และบันทึก...'
                      : 'ลากรูปภาพมาวางที่นี่ หรือคลิกเพื่อเลือกไฟล์'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    แปลงเป็น <span className="font-bold text-emerald-300">.webp</span> อัตโนมัติ •{' '}
                    {isLoggedIn ? 'บันทึกถาวรบน Supabase' : 'ล็อกอินเพื่อซิงก์ข้ามเครื่อง'}
                  </p>
                </div>
              </div>

              {customWallpapers.length > 0 && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {customWallpapers.map((wp) => {
                    const active = wp.id === currentId
                    return (
                      <div
                        key={wp.id}
                        onClick={() => onSelect?.(wp.id)}
                        className={`group relative cursor-pointer overflow-hidden rounded-2xl border-2 transition-all duration-200 hover:-translate-y-0.5 ${
                          active
                            ? 'border-emerald-400 shadow-[0_0_20px_rgba(52,211,153,0.35)]'
                            : 'border-white/10 hover:border-white/30'
                        }`}
                      >
                        <div
                          className="relative h-24 w-full bg-cover bg-center"
                          style={{ backgroundImage: `url("${wp.url}")` }}
                        >
                          <span className="absolute left-1.5 top-1.5 rounded bg-black/65 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-300">
                            WEBP{wp.sizeKb ? ` · ${wp.sizeKb}KB` : ''}
                          </span>
                          {active && (
                            <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-400 text-slate-950 shadow">
                              <Check className="h-3.5 w-3.5 stroke-[3]" />
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-1 bg-slate-900/95 px-2.5 py-1.5">
                          <span className="truncate text-[11px] font-bold text-slate-100">{wp.name}</span>
                          {onDeleteCustom && (
                            <button
                              type="button"
                              disabled={deletingId === wp.id}
                              onClick={(e) => handleDelete(e, wp.id)}
                              title="ลบภาพนี้"
                              className="shrink-0 rounded p-1 text-slate-400 transition hover:bg-rose-500/25 hover:text-rose-300 disabled:opacity-40"
                            >
                              {deletingId === wp.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Trash2 className="h-3 w-3" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
