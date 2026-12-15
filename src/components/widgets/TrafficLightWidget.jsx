import { useState } from 'react'

const LIGHTS = [
  {
    id: 'red',
    label: 'หยุด / เงียบเสียง (Stop)',
    activeClass: 'bg-rose-500 shadow-[0_0_28px_rgba(244,63,94,0.85)] border-rose-300',
    idleClass: 'bg-rose-950/50 border-rose-500/30 hover:border-rose-400/60',
    textClass: 'text-rose-400',
  },
  {
    id: 'yellow',
    label: 'เตรียมตัว / เบาเสียง (Ready)',
    activeClass: 'bg-amber-400 shadow-[0_0_28px_rgba(251,191,36,0.85)] border-amber-200',
    idleClass: 'bg-amber-950/40 border-amber-500/30 hover:border-amber-400/60',
    textClass: 'text-amber-300',
  },
  {
    id: 'green',
    label: 'เริ่มทำงานได้! (Go)',
    activeClass: 'bg-emerald-400 shadow-[0_0_28px_rgba(52,211,153,0.9)] border-emerald-200',
    idleClass: 'bg-emerald-950/40 border-emerald-500/30 hover:border-emerald-400/60',
    textClass: 'text-emerald-400',
  },
]

export default function TrafficLightWidget() {
  const [active, setActive] = useState('green')
  const current = LIGHTS.find((l) => l.id === active)

  return (
    <div className="flex h-full flex-col items-center justify-between gap-2">
      <div className="flex flex-col items-center gap-3 rounded-full border border-white/10 bg-black/40 px-4 py-4">
        {LIGHTS.map((light) => (
          <button
            key={light.id}
            type="button"
            onClick={() => setActive(light.id)}
            aria-label={light.label}
            className={`h-14 w-14 rounded-full border-2 transition-all duration-200 ${
              active === light.id ? light.activeClass : light.idleClass
            }`}
          />
        ))}
      </div>
      <div className={`text-center text-xs font-bold ${current?.textClass}`}>
        {current?.label}
      </div>
    </div>
  )
}
