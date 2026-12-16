import {
  Clock,
  Dices,
  FileText,
  Image as ImageIcon,
  LayoutGrid,
  Mic,
  Pencil,
  QrCode,
  Shuffle,
  Timer,
  TrafficCone,
  Users,
  Video,
  VolumeX,
} from 'lucide-react'
import { canUserSeeFeature } from '../lib/featurePermissions'

const DOCK_ITEMS = [
  { type: 'wallpaper', label: 'พื้นหลัง', icon: ImageIcon, color: 'text-sky-400' },
  { type: 'dice', label: 'ลูกเต๋า', icon: Dices, color: 'text-rose-400' },
  { type: 'random', label: 'สุ่มชื่อ', icon: Shuffle, color: 'text-amber-400' },
  { type: 'sound', label: 'ระดับเสียง', icon: Mic, color: 'text-emerald-400' },
  { type: 'traffic', label: 'ไฟจราจร', icon: TrafficCone, color: 'text-orange-400' },
  { type: 'timer', label: 'จับเวลา', icon: Timer, color: 'text-indigo-400' },
  { type: 'clock', label: 'นาฬิกา', icon: Clock, color: 'text-sky-300' },
  { type: 'symbols', label: 'กติกา', icon: VolumeX, color: 'text-fuchsia-400' },
  { type: 'note', label: 'โน้ตสั่งงาน', icon: FileText, color: 'text-rose-300' },
  { type: 'draw', label: 'วาดเขียน', icon: Pencil, color: 'text-cyan-300' },
  { type: 'qr', label: 'QR Code', icon: QrCode, color: 'text-pink-400' },
  { type: 'groups', label: 'จัดกลุ่ม', icon: Users, color: 'text-emerald-300' },
  { type: 'video', label: 'ลิงก์/วิดีโอ', icon: Video, color: 'text-red-400' },
]

export default function BottomDock({
  currentUser,
  systemSettings,
  countsByType,
  onSpawnWidget,
  onOpenWallpaper,
  onOpenLaunchpad,
}) {
  const visibleItems = DOCK_ITEMS.filter((item) =>
    canUserSeeFeature(item.type, currentUser, systemSettings)
  )
  return (
    <nav className="fixed inset-x-0 bottom-3.5 z-50 flex justify-center px-3 pointer-events-none">
      <div className="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-2xl border border-white/15 bg-[#0f172a]/80 px-2.5 py-2 shadow-[0_18px_45px_rgba(0,0,0,0.55)] backdrop-blur-xl">
        {visibleItems.map((item) => {
          const Icon = item.icon
          const count = countsByType[item.type] || 0
          return (
            <button
              key={item.type}
              type="button"
              onClick={() =>
                item.type === 'wallpaper' ? onOpenWallpaper() : onSpawnWidget(item.type)
              }
              className="group relative flex min-w-[54px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-slate-200 transition hover:-translate-y-1 hover:bg-white/10"
              title={item.label}
            >
              {count > 0 && (
                <span className="absolute right-1.5 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-indigo-500 px-1 text-[10px] font-extrabold text-white shadow">
                  {count}
                </span>
              )}
              <Icon className={`h-5 w-5 transition-transform group-hover:scale-110 ${item.color}`} />
              <span className="whitespace-nowrap text-[10px] font-semibold text-slate-300 group-hover:text-white">
                {item.label}
              </span>
            </button>
          )
        })}

        <div className="mx-1 h-9 w-px shrink-0 bg-white/15" />

        <button
          type="button"
          onClick={onOpenLaunchpad}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300 transition hover:scale-105 hover:bg-sky-500/35"
          title="ศูนย์รวมแอป (Launchpad)"
        >
          <LayoutGrid className="h-5 w-5" />
        </button>
      </div>
    </nav>
  )
}
