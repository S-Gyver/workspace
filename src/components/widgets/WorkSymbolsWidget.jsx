import { useState } from 'react'
import { FolderKanban, MessageCircleMore, Users, VolumeX } from 'lucide-react'

const SYMBOLS = [
  { id: 'silence', label: 'เงียบสนิท', icon: VolumeX, iconColor: 'text-slate-200', ring: 'border-sky-400 bg-sky-500/20 shadow-[0_0_20px_rgba(56,189,248,0.28)]' },
  { id: 'whisper', label: 'กระซิบ', icon: MessageCircleMore, iconColor: 'text-emerald-400', ring: 'border-emerald-400 bg-emerald-500/20 shadow-[0_0_20px_rgba(52,211,153,0.28)]' },
  { id: 'ask', label: 'ถามเพื่อน', icon: Users, iconColor: 'text-blue-400', ring: 'border-blue-400 bg-blue-500/20 shadow-[0_0_20px_rgba(59,130,246,0.28)]' },
  { id: 'group', label: 'ทำงานกลุ่ม', icon: FolderKanban, iconColor: 'text-amber-400', ring: 'border-amber-400 bg-amber-500/20 shadow-[0_0_20px_rgba(251,191,36,0.28)]' },
]

export default function WorkSymbolsWidget() {
  const [selected, setSelected] = useState('silence')

  return (
    <div className="grid h-full grid-cols-2 gap-2.5">
      {SYMBOLS.map((item) => {
        const Icon = item.icon
        const isSelected = selected === item.id
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => setSelected(item.id)}
            className={`flex flex-col items-center justify-center gap-2 rounded-xl border p-3 transition-all ${
              isSelected
                ? item.ring
                : 'border-white/10 bg-white/[0.04] hover:border-white/25 hover:bg-white/[0.08]'
            }`}
          >
            <Icon className={`h-7 w-7 ${item.iconColor}`} />
            <span className="text-xs font-bold text-white">{item.label}</span>
          </button>
        )
      })}
    </div>
  )
}
