import { useRef, useState } from 'react'
import { FolderKanban, MessageCircleMore, Users, VolumeX } from 'lucide-react'

const SYMBOLS = [
  {
    id: 'silence',
    label: 'เงียบสนิท',
    sub: 'ตั้งใจทำงานเงียบๆ',
    icon: VolumeX,
    freq: 392,
    iconColor: 'text-sky-300',
    ring: 'border-sky-400 bg-sky-500/20 shadow-[0_0_24px_rgba(56,189,248,0.32)]',
    dot: 'bg-sky-400',
  },
  {
    id: 'whisper',
    label: 'กระซิบ',
    sub: 'คุยเบาๆ กับคนข้างๆ',
    icon: MessageCircleMore,
    freq: 493.88,
    iconColor: 'text-emerald-300',
    ring: 'border-emerald-400 bg-emerald-500/20 shadow-[0_0_24px_rgba(52,211,153,0.32)]',
    dot: 'bg-emerald-400',
  },
  {
    id: 'ask',
    label: 'ถามเพื่อน',
    sub: 'ปรึกษาเพื่อนได้',
    icon: Users,
    freq: 587.33,
    iconColor: 'text-cyan-300',
    ring: 'border-cyan-400 bg-cyan-500/20 shadow-[0_0_24px_rgba(34,211,238,0.32)]',
    dot: 'bg-cyan-400',
  },
  {
    id: 'group',
    label: 'ทำงานกลุ่ม',
    sub: 'ระดมสมองร่วมกัน',
    icon: FolderKanban,
    freq: 659.25,
    iconColor: 'text-amber-300',
    ring: 'border-amber-400 bg-amber-500/20 shadow-[0_0_24px_rgba(251,191,36,0.32)]',
    dot: 'bg-amber-400',
  },
]

function playSoftClick(audioCtxRef, freq) {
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
    gain.gain.setValueAtTime(0.06, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.15)
  } catch {
    // ignore
  }
}

export default function WorkSymbolsWidget() {
  const [selected, setSelected] = useState('silence')
  const audioCtxRef = useRef(null)

  const handleSelect = (item) => {
    setSelected(item.id)
    playSoftClick(audioCtxRef, item.freq)
  }

  return (
    <div className="grid h-full w-full grid-cols-2 gap-2.5 select-none">
      <style>{`
        @keyframes gyverSymbolFloat {
          0%, 100% { transform: translateY(0) scale(1.06); }
          50%      { transform: translateY(-3px) scale(1.12); }
        }
      `}</style>
      {SYMBOLS.map((item) => {
        const Icon = item.icon
        const isSelected = selected === item.id
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => handleSelect(item)}
            className={`relative flex flex-col items-center justify-center gap-1.5 overflow-hidden rounded-xl border p-2.5 transition-all duration-300 active:scale-95 ${
              isSelected
                ? item.ring
                : 'border-white/10 bg-white/[0.04] opacity-75 hover:border-white/25 hover:bg-white/[0.08] hover:opacity-100'
            }`}
          >
            {isSelected && (
              <span className="absolute right-2 top-2 flex h-2 w-2">
                <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${item.dot}`} />
                <span className={`relative inline-flex h-2 w-2 rounded-full ${item.dot}`} />
              </span>
            )}
            <Icon
              style={
                isSelected
                  ? { animation: 'gyverSymbolFloat 1.9s ease-in-out infinite' }
                  : undefined
              }
              className={`h-7 w-7 transition-transform ${item.iconColor}`}
            />
            <span className="text-xs font-extrabold text-white">{item.label}</span>
            <span className="text-[10px] font-medium text-slate-300/85">{item.sub}</span>
          </button>
        )
      })}
    </div>
  )
}
