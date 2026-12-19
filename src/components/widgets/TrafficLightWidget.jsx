import { useRef, useState } from 'react'
import { Volume2, VolumeX } from 'lucide-react'

const LIGHTS = [
  {
    id: 'red',
    label: 'หยุด / เงียบเสียง (Stop)',
    freq: 330,
    activeClass:
      'bg-gradient-to-br from-rose-400 via-rose-500 to-red-600 shadow-[0_0_30px_rgba(244,63,94,0.85)] border-rose-200 scale-105',
    ringColor: 'border-rose-400/70',
    idleClass: 'bg-rose-950/55 border-rose-500/25 hover:border-rose-400/60 hover:bg-rose-900/40',
    badgeClass: 'border-rose-400/40 bg-rose-500/15 text-rose-300',
  },
  {
    id: 'yellow',
    label: 'เตรียมตัว / เบาเสียง (Ready)',
    freq: 440,
    activeClass:
      'bg-gradient-to-br from-amber-200 via-amber-400 to-orange-500 shadow-[0_0_30px_rgba(251,191,36,0.85)] border-amber-100 scale-105',
    ringColor: 'border-amber-300/70',
    idleClass: 'bg-amber-950/45 border-amber-500/25 hover:border-amber-400/60 hover:bg-amber-900/35',
    badgeClass: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
  },
  {
    id: 'green',
    label: 'เริ่มทำงานได้! (Go)',
    freq: 587.33,
    activeClass:
      'bg-gradient-to-br from-emerald-300 via-emerald-400 to-teal-500 shadow-[0_0_30px_rgba(52,211,153,0.9)] border-emerald-100 scale-105',
    ringColor: 'border-emerald-300/75',
    idleClass: 'bg-emerald-950/45 border-emerald-500/25 hover:border-emerald-400/60 hover:bg-emerald-900/35',
    badgeClass: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300',
  },
]

function playSignalTone(audioCtxRef, freq) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx()
    const ctx = audioCtxRef.current
    if (ctx.state === 'suspended') ctx.resume()
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(freq, now)
    gain.gain.setValueAtTime(0.08, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.24)
  } catch {
    // ignore
  }
}

export default function TrafficLightWidget() {
  const [active, setActive] = useState('green')
  const [soundEnabled, setSoundEnabled] = useState(true)
  const audioCtxRef = useRef(null)
  const current = LIGHTS.find((l) => l.id === active)

  const handleSelect = (light) => {
    setActive(light.id)
    if (soundEnabled) playSignalTone(audioCtxRef, light.freq)
  }

  return (
    <div className="relative flex h-full w-full flex-col items-center justify-between gap-2 overflow-hidden py-0.5 select-none">
      <style>{`
        @keyframes gyverLightPulse {
          0%   { transform: scale(1); opacity: 0.7; }
          100% { transform: scale(1.38); opacity: 0; }
        }
        @keyframes gyverStatusSlide {
          0%   { opacity: 0; transform: translateY(4px) scale(0.95); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>

      {/* ปุ่มเปิด/ปิดเสียงมุมขวาบน */}
      <button
        type="button"
        onClick={() => setSoundEnabled((v) => !v)}
        title={soundEnabled ? 'ปิดเสียงสัญญาณ' : 'เปิดเสียงสัญญาณ'}
        className="absolute right-0 top-0 rounded-lg p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
      >
        {soundEnabled ? <Volume2 className="h-3.5 w-3.5 text-emerald-300" /> : <VolumeX className="h-3.5 w-3.5" />}
      </button>

      {/* ตัวโคมไฟจราจร */}
      <div className="flex flex-col items-center gap-2.5 rounded-[34px] border border-white/15 bg-gradient-to-b from-slate-900/95 to-black/80 px-3.5 py-3 shadow-[inset_0_2px_10px_rgba(255,255,255,0.08),0_12px_28px_rgba(0,0,0,0.45)]">
        {LIGHTS.map((light) => {
          const isOn = active === light.id
          return (
            <div key={light.id} className="relative flex items-center justify-center">
              {isOn && (
                <span
                  style={{ animation: 'gyverLightPulse 1.8s cubic-bezier(0.2, 0.8, 0.2, 1) infinite' }}
                  className={`pointer-events-none absolute inset-0 rounded-full border-2 ${light.ringColor}`}
                />
              )}
              <button
                type="button"
                onClick={() => handleSelect(light)}
                aria-label={light.label}
                className={`relative h-12 w-12 overflow-hidden rounded-full border-2 transition-all duration-300 active:scale-95 ${
                  isOn ? light.activeClass : light.idleClass
                }`}
              >
                {/* แสงสะท้อนกระจกด้านบน */}
                <span className="pointer-events-none absolute left-2.5 top-1.5 h-3 w-6 rounded-full bg-white/35 blur-[1px]" />
              </button>
            </div>
          )
        })}
      </div>

      {/* ป้ายสถานะด้านล่าง */}
      <div
        key={active}
        style={{ animation: 'gyverStatusSlide 240ms ease-out' }}
        className={`w-full rounded-full border px-2.5 py-1 text-center text-[11px] font-extrabold ${current?.badgeClass}`}
      >
        {current?.label}
      </div>
    </div>
  )
}
