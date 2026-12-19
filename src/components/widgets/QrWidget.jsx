import { useEffect, useState } from 'react'
import {
  Check,
  ClipboardPaste,
  Copy,
  Download,
  QrCode,
  Sparkles,
  Trash2,
} from 'lucide-react'

const QR_HISTORY_KEY = 'gyver_qr_recent_v1'

const QR_COLORS = [
  { id: 'black', label: 'ดำคลาสสิก', hex: '0f172a', dot: 'bg-slate-900' },
  { id: 'forest', label: 'เขียวป่า', hex: '1B4332', dot: 'bg-[#1B4332]' },
  { id: 'navy', label: 'น้ำเงินเข้ม', hex: '1e3a8a', dot: 'bg-blue-900' },
  { id: 'violet', label: 'ม่วงเข้ม', hex: '4c1d95', dot: 'bg-violet-900' },
]

export default function QrWidget() {
  const [url, setUrl] = useState('')
  const [caption, setCaption] = useState('')
  const [colorHex, setColorHex] = useState('0f172a')
  const [copied, setCopied] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [recent, setRecent] = useState(() => {
    try {
      const raw = localStorage.getItem(QR_HISTORY_KEY)
      const parsed = raw ? JSON.parse(raw) : []
      return Array.isArray(parsed) ? parsed.slice(0, 4) : []
    } catch {
      return []
    }
  })

  const cleanData = url.trim()
  const qrSrc = cleanData
    ? `https://api.qrserver.com/v1/create-qr-code/?size=360x360&margin=10&color=${colorHex}&bgcolor=ffffff&data=${encodeURIComponent(cleanData)}`
    : ''

  // บันทึกลิงก์ล่าสุดที่ใช้สร้าง QR ไว้กดเรียกซ้ำได้
  useEffect(() => {
    if (!cleanData || cleanData.length < 4) return
    const timer = setTimeout(() => {
      setRecent((prev) => {
        const next = [cleanData, ...prev.filter((item) => item !== cleanData)].slice(0, 4)
        try {
          localStorage.setItem(QR_HISTORY_KEY, JSON.stringify(next))
        } catch {
          // ignore
        }
        return next
      })
    }, 900)
    return () => clearTimeout(timer)
  }, [cleanData])

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText()
      if (text) setUrl(text.trim())
    } catch {
      // ignore clipboard permission denied
    }
  }

  const handleCopy = async () => {
    if (!cleanData) return
    try {
      await navigator.clipboard.writeText(cleanData)
      setCopied(true)
      setTimeout(() => setCopied(false), 1400)
    } catch {
      // ignore
    }
  }

  const handleDownload = async () => {
    if (!qrSrc || downloading) return
    setDownloading(true)
    try {
      const hiRes = `https://api.qrserver.com/v1/create-qr-code/?size=512x512&margin=16&color=${colorHex}&bgcolor=ffffff&data=${encodeURIComponent(cleanData)}`
      const res = await fetch(hiRes)
      const blob = await res.blob()
      const objectUrl = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = objectUrl
      a.download = `qr-${Date.now()}.png`
      a.click()
      setTimeout(() => URL.revokeObjectURL(objectUrl), 2000)
    } catch {
      window.open(qrSrc, '_blank', 'noreferrer')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="flex h-full w-full flex-col gap-2.5 overflow-hidden text-white">
      <style>{`
        @keyframes gyverQrPop {
          0%   { opacity: 0; transform: scale(0.92); }
          100% { opacity: 1; transform: scale(1); }
        }
      `}</style>

      {/* กล่องแสดง QR Code */}
      <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center rounded-2xl border border-emerald-400/25 bg-slate-950/60 p-3">
        {caption.trim() && (
          <div className="mb-2 max-w-full truncate rounded-full bg-emerald-500/20 px-3 py-0.5 text-xs font-extrabold text-emerald-200">
            {caption.trim()}
          </div>
        )}

        {qrSrc ? (
          <div
            key={`${cleanData}-${colorHex}`}
            style={{ animation: 'gyverQrPop 260ms cubic-bezier(0.22, 1, 0.36, 1)' }}
            className="flex aspect-square max-h-[195px] w-auto items-center justify-center rounded-2xl bg-white p-2.5 shadow-[0_12px_32px_rgba(16,185,129,0.22)] ring-4 ring-white/10"
          >
            <img
              src={qrSrc}
              alt="QR Code"
              className="h-full w-full object-contain"
            />
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-2 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-dashed border-emerald-400/35 bg-emerald-500/10 text-emerald-300">
              <QrCode className="h-7 w-7" />
            </div>
            <p className="text-xs font-bold text-slate-300">วางลิงก์หรือข้อความด้านล่าง</p>
            <p className="text-[11px] text-slate-500">สร้าง QR Code ให้นักเรียนสแกนได้ทันที</p>
          </div>
        )}
      </div>

      {/* ช่องกรอกลิงก์ + ปุ่มวางจากคลิปบอร์ด */}
      <div className="flex shrink-0 items-center gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
        <input
          type="text"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="วางลิงก์หรือข้อความสร้าง QR..."
          className="h-8 min-w-0 flex-1 rounded-xl border border-white/15 bg-slate-900/90 px-2.5 text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-400"
        />
        <button
          type="button"
          onClick={handlePaste}
          title="วางจากคลิปบอร์ด"
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-2.5 text-[11px] font-extrabold text-emerald-200 transition hover:bg-emerald-500/25 active:scale-95"
        >
          <ClipboardPaste className="h-3.5 w-3.5" />
          วาง
        </button>
      </div>

      {/* หัวข้อเสริม + เลือกสี QR + ปุ่มดาวน์โหลด/คัดลอก/ล้าง */}
      <div className="flex shrink-0 items-center justify-between gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
        <input
          type="text"
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="หัวข้อบน QR (เช่น สแกนส่งงาน)"
          className="h-7 min-w-0 flex-1 rounded-lg border border-white/10 bg-slate-900/75 px-2 text-[11px] text-slate-200 placeholder-slate-500 outline-none focus:border-emerald-400"
        />

        <div className="flex shrink-0 items-center gap-1">
          {QR_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setColorHex(c.hex)}
              title={`สี QR: ${c.label}`}
              className={`h-4 w-4 rounded-full border-2 ${c.dot} transition-transform ${
                colorHex === c.hex ? 'scale-120 border-white' : 'border-white/30 opacity-75 hover:opacity-100'
              }`}
            />
          ))}
        </div>
      </div>

      {/* แถบปุ่มจัดการ: ดาวน์โหลด | คัดลอก | ล้าง */}
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          disabled={!qrSrc || downloading}
          onClick={handleDownload}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#1B4332] via-emerald-600 to-teal-500 py-1.5 text-xs font-extrabold text-[#FFFDF9] shadow transition hover:brightness-110 active:scale-[0.98] disabled:opacity-40"
        >
          <Download className="h-3.5 w-3.5" />
          {downloading ? 'กำลังโหลด...' : 'ดาวน์โหลด PNG'}
        </button>

        <button
          type="button"
          disabled={!cleanData}
          onClick={handleCopy}
          title="คัดลอกลิงก์"
          className="inline-flex items-center justify-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1.5 text-xs font-bold text-slate-200 transition hover:bg-white/15 disabled:opacity-35"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          disabled={!cleanData && !caption}
          onClick={() => {
            setUrl('')
            setCaption('')
          }}
          title="ล้างข้อมูล"
          className="inline-flex items-center justify-center rounded-full border border-white/15 bg-white/[0.06] p-1.5 text-slate-300 transition hover:bg-rose-500/25 hover:text-rose-200 disabled:opacity-35"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* ลิงก์ล่าสุด (กดใช้ซ้ำได้ใน 1 คลิก) */}
      {recent.length > 0 && (
        <div className="flex shrink-0 items-center gap-1 overflow-x-auto pb-0.5">
          <Sparkles className="h-3 w-3 shrink-0 text-amber-300" />
          {recent.map((item) => {
            const label = item.replace(/^https?:\/\/(www\.)?/, '').slice(0, 22)
            return (
              <button
                key={item}
                type="button"
                onClick={() => setUrl(item)}
                title={item}
                className="shrink-0 rounded-full border border-white/12 bg-white/[0.05] px-2 py-0.5 text-[10px] font-semibold text-slate-300 transition hover:border-emerald-400/50 hover:text-white"
              >
                {label}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
