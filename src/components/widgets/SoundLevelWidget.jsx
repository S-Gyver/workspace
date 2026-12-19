import { useEffect, useRef, useState } from 'react'
import { Mic, MicOff, Volume2 } from 'lucide-react'

const BAR_COUNT = 16

export default function SoundLevelWidget() {
  const [micActive, setMicActive] = useState(false)
  const [micError, setMicError] = useState('')
  const [level, setLevel] = useState(32)
  const [bars, setBars] = useState(() => Array.from({ length: BAR_COUNT }, () => 18))

  const streamRef = useRef(null)
  const audioCtxRef = useRef(null)
  const rafRef = useRef(null)

  const stopMic = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    rafRef.current = null
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {})
      audioCtxRef.current = null
    }
    setMicActive(false)
  }

  const startMic = async () => {
    setMicError('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const AudioCtx = window.AudioContext || window.webkitAudioContext
      const ctx = new AudioCtx()
      const source = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 128
      analyser.smoothingTimeConstant = 0.78
      source.connect(analyser)

      streamRef.current = stream
      audioCtxRef.current = ctx
      setMicActive(true)

      const data = new Uint8Array(analyser.frequencyBinCount)

      const tick = () => {
        analyser.getByteFrequencyData(data)
        let sum = 0
        for (let i = 0; i < data.length; i++) sum += data[i]
        const avg = sum / data.length
        const db = Math.max(18, Math.min(99, Math.round(20 + avg * 0.72)))
        setLevel(db)

        const step = Math.max(1, Math.floor(data.length / BAR_COUNT))
        const nextBars = Array.from({ length: BAR_COUNT }, (_, idx) => {
          const val = data[idx * step] || 0
          return Math.max(10, Math.min(100, Math.round((val / 220) * 100)))
        })
        setBars(nextBars)
        rafRef.current = requestAnimationFrame(tick)
      }
      rafRef.current = requestAnimationFrame(tick)
    } catch {
      setMicError('ไม่สามารถเข้าถึงไมโครโฟนได้')
      stopMic()
    }
  }

  useEffect(() => {
    if (micActive) return undefined
    const id = setInterval(() => {
      setLevel((prev) => {
        const next = Math.max(20, Math.min(82, prev + Math.round((Math.random() - 0.5) * 18)))
        setBars(
          Array.from({ length: BAR_COUNT }, (_, idx) => {
            const centerWeight = 1 - Math.abs(idx - (BAR_COUNT - 1) / 2) / (BAR_COUNT / 2)
            return Math.max(12, Math.min(100, Math.round(next * (0.55 + centerWeight * 0.55) + (Math.random() * 18 - 9))))
          }),
        )
        return next
      })
    }, 320)
    return () => clearInterval(id)
  }, [micActive])

  useEffect(() => {
    return () => stopMic()
  }, [])

  const isLoud = level >= 72
  const isMid = !isLoud && level >= 48

  return (
    <div className="flex h-full w-full flex-col items-center justify-between gap-1.5 overflow-hidden px-1 py-0.5 text-white select-none">
      {/* แถบสถานะ + ปุ่มสลับไมค์จริง */}
      <div className="flex w-full items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-400">
          <Volume2 className="h-3 w-3 text-emerald-300" />
          {micActive ? 'วัดจากไมค์จริง' : 'โหมดจำลอง'}
        </span>
        <button
          type="button"
          onClick={() => (micActive ? stopMic() : startMic())}
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold transition ${
            micActive
              ? 'border-rose-400/50 bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
              : 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
          }`}
        >
          {micActive ? <MicOff className="h-3 w-3" /> : <Mic className="h-3 w-3" />}
          {micActive ? 'ปิดไมค์' : 'เปิดไมค์จริง'}
        </button>
      </div>

      {/* ตัวเลข dB + Equalizer 16 แท่ง */}
      <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-1.5">
        <div
          className={`font-mono text-2xl font-black leading-none tracking-tight tabular-nums transition-colors duration-200 ${
            isLoud
              ? 'animate-pulse text-rose-400 drop-shadow-[0_0_16px_rgba(244,63,94,0.6)]'
              : isMid
              ? 'text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.4)]'
              : 'text-emerald-300 drop-shadow-[0_0_12px_rgba(52,211,153,0.4)]'
          }`}
        >
          {level} <span className="text-base font-extrabold">dB</span>
        </div>

        {/* Equalizer Visualizer */}
        <div className="flex h-9 w-full items-end justify-center gap-1 px-1">
          {bars.map((h, idx) => (
            <div
              key={idx}
              style={{ height: `${h}%` }}
              className={`w-1.5 rounded-full transition-[height,background-color] duration-150 ${
                h > 72
                  ? 'bg-gradient-to-t from-rose-600 to-rose-300'
                  : h > 48
                  ? 'bg-gradient-to-t from-amber-500 to-yellow-300'
                  : 'bg-gradient-to-t from-[#1B4332] via-emerald-500 to-teal-300'
              }`}
            />
          ))}
        </div>

        {/* แถบมิเตอร์รวม */}
        <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
          <div
            style={{ width: `${level}%` }}
            className={`h-full rounded-full transition-all duration-200 ${
              isLoud
                ? 'bg-gradient-to-r from-amber-400 to-rose-500'
                : isMid
                ? 'bg-gradient-to-r from-emerald-400 to-amber-400'
                : 'bg-gradient-to-r from-[#1B4332] via-emerald-500 to-teal-300'
            }`}
          />
        </div>
      </div>

      {/* ข้อความสถานะ */}
      <div
        className={`w-full rounded-full border px-2.5 py-1 text-center text-[11px] font-extrabold transition-colors ${
          micError
            ? 'border-rose-400/40 bg-rose-500/15 text-rose-200'
            : isLoud
            ? 'border-rose-400/50 bg-rose-500/20 text-rose-200'
            : isMid
            ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
            : 'border-emerald-400/30 bg-emerald-500/12 text-emerald-200'
        }`}
      >
        {micError ||
          (isLoud
            ? 'ดังเกินไป! ลดเสียงลงหน่อยนะ'
            : isMid
            ? 'เสียงเริ่มดังแล้ว เบาลงนิดนึงนะ'
            : 'ระดับเสียงกำลังพอดี')}
      </div>
    </div>
  )
}
