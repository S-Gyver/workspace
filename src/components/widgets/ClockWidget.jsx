import { useEffect, useState } from 'react'
import { Calendar } from 'lucide-react'

const THAI_DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์']
const THAI_MONTHS = [
  'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม',
]

export default function ClockWidget() {
  const [now, setNow] = useState(() => new Date())
  const [is12h, setIs12h] = useState(false)

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 250)
    return () => clearInterval(id)
  }, [])

  const pad = (n) => String(n).padStart(2, '0')
  const rawHours = now.getHours()
  const ampm = rawHours >= 12 ? 'PM' : 'AM'
  const displayHours = is12h ? (rawHours % 12 || 12) : rawHours
  const hh = pad(displayHours)
  const mm = pad(now.getMinutes())
  const ss = pad(now.getSeconds())
  const secProgress = ((now.getSeconds() + now.getMilliseconds() / 1000) / 60) * 100
  const colonBright = now.getMilliseconds() < 550

  const dateStr = `วัน${THAI_DAYS[now.getDay()]}ที่ ${now.getDate()} ${THAI_MONTHS[now.getMonth()]} ${now.getFullYear() + 543}`

  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center gap-2.5 px-2 text-center select-none">
      <style>{`
        @keyframes gyverSecTick {
          0%   { transform: translateY(-3px) scale(1.06); opacity: 0.7; }
          100% { transform: translateY(0) scale(1); opacity: 1; }
        }
      `}</style>

      {/* ปุ่มสลับ 24 ชม. / 12 ชม. มุมขวาบน */}
      <button
        type="button"
        onClick={() => setIs12h((v) => !v)}
        title="สลับรูปแบบ 24 ชั่วโมง / 12 ชั่วโมง"
        className="absolute right-1 top-0 rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-extrabold text-emerald-300 transition hover:border-emerald-400/60 hover:bg-emerald-500/15"
      >
        {is12h ? '12H' : '24H'}
      </button>

      {/* ตัวเลขเวลาใหญ่ */}
      <div className="flex items-baseline justify-center font-mono text-5xl font-black tracking-tight text-white tabular-nums drop-shadow-[0_0_22px_rgba(16,185,129,0.35)]">
        <span>{hh}</span>
        <span
          className={`mx-0.5 text-emerald-400 transition-opacity duration-200 ${
            colonBright ? 'opacity-100' : 'opacity-35'
          }`}
        >
          :
        </span>
        <span>{mm}</span>
        <span
          className={`mx-0.5 text-emerald-400 transition-opacity duration-200 ${
            colonBright ? 'opacity-100' : 'opacity-35'
          }`}
        >
          :
        </span>
        <span
          key={ss}
          style={{ animation: 'gyverSecTick 240ms ease-out' }}
          className="inline-block text-emerald-300"
        >
          {ss}
        </span>
        {is12h && (
          <span className="ml-1.5 text-xs font-extrabold text-amber-300">{ampm}</span>
        )}
      </div>

      {/* แถบเดินวินาทีแบบลื่นๆ */}
      <div className="h-1 w-4/5 overflow-hidden rounded-full bg-white/10">
        <div
          style={{ width: `${secProgress}%` }}
          className="h-full rounded-full bg-gradient-to-r from-[#1B4332] via-emerald-400 to-teal-300 transition-[width] duration-200 ease-linear"
        />
      </div>

      {/* วันที่ภาษาไทย */}
      <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-200">
        <Calendar className="h-3.5 w-3.5 text-emerald-300" />
        <span>{dateStr}</span>
      </div>
    </div>
  )
}
