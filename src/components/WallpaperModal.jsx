import { X } from 'lucide-react'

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

export default function WallpaperModal({ currentId, onSelect, onClose }) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-xl rounded-2xl border border-white/15 bg-[#111827]/95 p-5 text-white shadow-2xl">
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
                      ? { backgroundImage: `url(${wp.url})` }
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
