import { useRef, useState } from 'react'
import { ImagePlus, Loader2, Maximize2, Trash2, Upload, X } from 'lucide-react'
import { convertImageToWebP } from '../lib/imageUtils'

export const WALLPAPER_FIT_OPTIONS = [
  { id: 'fill', label: 'เต็มหน้าจอ (Fill)', desc: 'ขยายเต็มพื้นที่โดยรักษาสัดส่วนภาพ' },
  { id: 'fit', label: 'พอดีจอ (Fit)', desc: 'แสดงภาพครบทั้งใบโดยไม่ตัดขอบ' },
  { id: 'stretch', label: 'ยืดเต็มจอ (Stretch)', desc: 'ยืดภาพให้เต็มความกว้างและสูงของจอ' },
  { id: 'tile', label: 'เรียงต่อกัน (Tile)', desc: 'วางภาพซ้ำเรียงต่อกันเต็มหน้าจอ' },
  { id: 'center', label: 'กึ่งกลาง (Center)', desc: 'วางภาพขนาดจริงไว้ตรงกลางหน้าจอ' },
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
    name: 'ขุนเขายามเช้า (ค่าเริ่มต้น)',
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
    id: 'dark-cyber',
    name: 'Dark Slate เรียบหรู',
    gradient: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #090d16 100%)',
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
  const [converting, setConverting] = useState(false)
  const [deletingId, setDeletingId] = useState('')
  const [isDragging, setIsDragging] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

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

      // หากไฟล์ WebP ยังใหญ่เกิน ~800KB ให้บีบอัดเพิ่มเพื่อให้บันทึกและโหลดจาก Supabase ได้เร็ว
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
        onClose()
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
    const file = e.target.files?.[0]
    processFile(file)
  }

  const handleDrop = (e) => {
    e.preventDefault()
    setIsDragging(false)
    const file = e.dataTransfer.files?.[0]
    processFile(file)
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-white/15 bg-[#111827]/95 p-5 text-white shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-extrabold">เลือกภาพพื้นหลัง (Wallpaper)</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Upload Custom Image (Auto-convert to WebP) */}
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setIsDragging(true)
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`mb-4 rounded-xl border-2 border-dashed p-3.5 transition ${
            isDragging
              ? 'border-sky-400 bg-sky-500/15'
              : 'border-white/15 bg-white/5 hover:border-sky-400/60 hover:bg-white/[0.07]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300">
                {converting ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <ImagePlus className="h-5 w-5" />
                )}
              </div>
              <div>
                <p className="text-xs font-bold text-white">
                  {converting
                    ? isLoggedIn
                      ? 'กำลังแปลงเป็น WebP และบันทึกลง Supabase...'
                      : 'กำลังแปลงไฟล์เป็น WebP...'
                    : 'อัปโหลดรูปภาพจากเครื่อง'}
                </p>
                <p className="text-[11px] text-slate-400">
                  แปลงเป็น <span className="font-semibold text-sky-300">.webp</span> อัตโนมัติ •{' '}
                  {isLoggedIn
                    ? 'เก็บบน Supabase ผูกกับบัญชีของคุณ'
                    : 'เข้าสู่ระบบเพื่อบันทึกถาวรบน Supabase'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={converting}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Upload className="h-3.5 w-3.5" />
              เลือกรูปภาพ
            </button>
          </div>
          {errorMsg && (
            <p className="mt-2 rounded-lg bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-medium text-rose-300">
              {errorMsg}
            </p>
          )}
        </div>

        {/* Fit Mode Selector (Choose a fit for your desktop image) */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-slate-200">
              <Maximize2 className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-white">รูปแบบการแสดงภาพพื้นหลัง</p>
              <p className="text-[11px] text-slate-400">
                {WALLPAPER_FIT_OPTIONS.find((opt) => opt.id === wallpaperFit)?.desc ||
                  'เลือกวิธีจัดวางภาพพื้นหลังบนหน้าจอ'}
              </p>
            </div>
          </div>
          <select
            value={wallpaperFit}
            onChange={(e) => onChangeFit?.(e.target.value)}
            aria-label="รูปแบบการแสดงภาพพื้นหลัง"
            className="min-w-[165px] cursor-pointer rounded-lg border border-white/15 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white outline-none transition hover:border-sky-400/60 focus:border-sky-400"
          >
            {WALLPAPER_FIT_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id} className="bg-slate-900 text-white">
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Custom Uploaded Wallpapers */}
        {customWallpapers.length > 0 && (
          <div className="mb-4">
            <p className="mb-2 text-xs font-bold text-slate-300">
              ภาพพื้นหลังที่อัปโหลด ({customWallpapers.length})
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {customWallpapers.map((wp) => {
                const active = wp.id === currentId
                return (
                  <div
                    key={wp.id}
                    className={`group relative overflow-hidden rounded-xl border-2 transition ${
                      active
                        ? 'border-sky-400 shadow-[0_0_20px_rgba(56,189,248,0.4)]'
                        : 'border-white/10 hover:border-white/30'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(wp.id)
                        onClose()
                      }}
                      className="block w-full text-left"
                    >
                      <div
                        className="relative h-24 w-full bg-cover bg-center"
                        style={{ backgroundImage: `url("${wp.url}")` }}
                      >
                        <span className="absolute left-1.5 top-1.5 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-bold text-sky-300 backdrop-blur-xs">
                          WEBP{wp.sizeKb ? ` · ${wp.sizeKb}KB` : ''}
                        </span>
                      </div>
                      <div className="truncate bg-slate-900/90 px-2.5 py-1.5 text-xs font-semibold text-slate-200">
                        {wp.name}
                      </div>
                    </button>
                    {onDeleteCustom && (
                      <button
                        type="button"
                        disabled={deletingId === wp.id}
                        title="ลบภาพพื้นหลังนี้"
                        onClick={async (e) => {
                          e.stopPropagation()
                          setDeletingId(wp.id)
                          try {
                            await onDeleteCustom(wp.id)
                          } finally {
                            setDeletingId('')
                          }
                        }}
                        className="absolute right-1.5 top-1.5 rounded-md bg-black/70 p-1 text-slate-300 opacity-0 transition hover:bg-rose-600 hover:text-white group-hover:opacity-100 disabled:opacity-60"
                      >
                        {deletingId === wp.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Preset Wallpapers */}
        {customWallpapers.length > 0 && (
          <p className="mb-2 text-xs font-bold text-slate-300">ภาพพื้นหลังเริ่มต้น</p>
        )}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {WALLPAPERS.map((wp) => {
            const active = wp.id === currentId
            return (
              <button
                key={wp.id}
                type="button"
                onClick={() => {
                  onSelect(wp.id)
                  onClose()
                }}
                className={`group overflow-hidden rounded-xl border-2 text-left transition ${
                  active ? 'border-sky-400 shadow-[0_0_20px_rgba(56,189,248,0.4)]' : 'border-white/10 hover:border-white/30'
                }`}
              >
                <div
                  className="h-24 w-full bg-cover bg-center"
                  style={
                    wp.url
                      ? { backgroundImage: `url("${wp.url}")` }
                      : { background: wp.gradient }
                  }
                />
                <div className="bg-slate-900/90 px-2.5 py-1.5 text-xs font-semibold text-slate-200">
                  {wp.name}
                </div>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
