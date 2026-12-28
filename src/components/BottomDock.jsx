import { useEffect, useState } from 'react'
import {
  BookOpen,
  Clock,
  Cloud,
  Code2,
  Dices,
  Disc,
  FileText,
  Gauge,
  Globe,
  Image as ImageIcon,
  Mic,
  Pencil,
  Presentation,
  QrCode,
  Shuffle,
  Smile,
  Sparkles,
  Timer,
  TrafficCone,
  Trash2,
  Users,
  Video,
  VolumeX,
} from 'lucide-react'
import { ALL_FEATURES, applyFeatureOverrides, canUserSeeFeature, getCustomAppFeatures } from '../lib/featurePermissions'

export const DEFAULT_DOCK_IDS = [
  'wallpaper',
  'dice',
  'random',
  'sound',
  'traffic',
  'timer',
  'clock',
  'symbols',
  'note',
  'draw',
  'qr',
  'groups',
  'video',
]

const DOCK_ITEM_OVERRIDES = {
  wallpaper: { label: 'พื้นหลัง', icon: ImageIcon, color: 'text-sky-400' },
  quota: { label: 'โควตาระบบ', icon: Gauge, color: 'text-emerald-300' },
  dice: { label: 'ลูกเต๋า', icon: Dices, color: 'text-rose-400' },
  random: { label: 'สุ่มชื่อ', icon: Shuffle, color: 'text-amber-400' },
  sound: { label: 'ระดับเสียง', icon: Mic, color: 'text-emerald-400' },
  traffic: { label: 'ไฟจราจร', icon: TrafficCone, color: 'text-orange-400' },
  timer: { label: 'จับเวลา', icon: Timer, color: 'text-indigo-400' },
  clock: { label: 'นาฬิกา', icon: Clock, color: 'text-sky-300' },
  symbols: { label: 'กติกา', icon: VolumeX, color: 'text-fuchsia-400' },
  note: { label: 'โน้ตสั่งงาน', icon: FileText, color: 'text-rose-300' },
  draw: { label: 'วาดเขียน', icon: Pencil, color: 'text-cyan-300' },
  qr: { label: 'QR Code', icon: QrCode, color: 'text-pink-400' },
  groups: { label: 'จัดกลุ่ม', icon: Users, color: 'text-emerald-300' },
  video: { label: 'ลิงก์/วิดีโอ', icon: Video, color: 'text-red-400' },
  wheel: { label: 'วงล้อสุ่ม', icon: Disc, color: 'text-rose-400' },
  numguess: { label: 'ทายเลขลับ', textIcon: '123', color: 'text-violet-300' },
  classroom: { label: 'ห้องเรียน', icon: Users, color: 'text-blue-400' },
  quiz: { label: 'Gyver Quiz', icon: BookOpen, color: 'text-pink-400' },
  riddle: { label: 'คำถาม AI', icon: Smile, color: 'text-amber-300' },
  slides: { label: 'สไลด์ของฉัน', icon: Presentation, color: 'text-cyan-300' },
  programs: { label: 'โปรแกรม', icon: Code2, color: 'text-indigo-300' },
  'hub-quiz': { label: 'คลัง Quiz', icon: Globe, color: 'text-teal-300' },
  'hub-riddle': { label: 'คลังกวนๆ', icon: Sparkles, color: 'text-fuchsia-300' },
  'hub-slides': { label: 'คลังสไลด์', icon: Presentation, color: 'text-sky-300' },
  'hub-programs': { label: 'คลังโปรแกรม', icon: Code2, color: 'text-purple-300' },
  's-cloud': { label: 'S-Cloud', icon: Cloud, color: 'text-emerald-300' },
  'sahai-cloud': { label: 'Sahai Cloud', icon: Cloud, color: 'text-sky-300' },
  'cloud-git-manager': { label: 'Cloud & Git', icon: Code2, color: 'text-fuchsia-300' },
}

function resolveDockItem(id, systemSettings) {
  const rawFeature =
    ALL_FEATURES.find((f) => f.id === id) ||
    getCustomAppFeatures(systemSettings).find((f) => f.id === id)
  const feature = rawFeature ? applyFeatureOverrides(rawFeature, systemSettings) : null
  const override = DOCK_ITEM_OVERRIDES[id]
  if (!feature && !override) return null
  return {
    type: id,
    category: feature?.category || 'tool',
    label: feature?.hasOverride ? feature.label : (override?.label || feature?.label || id),
    fullLabel: feature?.label || override?.label || id,
    icon: override?.icon || feature?.icon,
    imageIcon: feature?.imageIcon || '',
    textIcon: override?.textIcon || feature?.textIcon,
    color: override?.color || 'text-sky-300',
  }
}

export default function BottomDock({
  currentUser,
  systemSettings,
  countsByType,
  dockIds = DEFAULT_DOCK_IDS,
  onSpawnWidget,
  onOpenWallpaper,
  onSelectApp,
  onRemoveFromDock,
}) {
  const [contextMenu, setContextMenu] = useState(null) // { x, y, item }

  useEffect(() => {
    if (!contextMenu) return
    const close = () => setContextMenu(null)
    const onKeyDown = (e) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('click', close)
    window.addEventListener('scroll', close, true)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [contextMenu])

  const visibleItems = (Array.isArray(dockIds) ? dockIds : DEFAULT_DOCK_IDS)
    .map((id) => resolveDockItem(id, systemSettings))
    .filter((item) => item && canUserSeeFeature(item.type, currentUser, systemSettings))

  const handleItemClick = (item) => {
    if (item.type === 'wallpaper') {
      onOpenWallpaper()
    } else if (
      item.category === 'app' ||
      item.category === 'hub' ||
      item.category === 'cloud' ||
      item.category === 'devops' ||
      item.category === 'custom'
    ) {
      onSelectApp?.(item.fullLabel, item.type)
    } else {
      onSpawnWidget(item.type)
    }
  }

  const handleContextMenu = (e, item) => {
    e.preventDefault()
    e.stopPropagation()
    const menuWidth = 185
    const menuHeight = 82
    const x = Math.min(Math.max(8, e.clientX), window.innerWidth - menuWidth - 8)
    const y = Math.max(8, e.clientY - menuHeight - 8)
    setContextMenu({ x, y, item })
  }

  if (visibleItems.length === 0) return null

  return (
    <>
      <nav className="pointer-events-none fixed inset-x-0 bottom-2.5 z-50 flex justify-center px-2 pb-[env(safe-area-inset-bottom)] sm:bottom-3.5 sm:px-3">
        <div className="pointer-events-auto flex max-w-full snap-x items-center gap-0.5 overflow-x-auto rounded-2xl border border-white/25 bg-slate-950/35 px-2 py-1.5 shadow-[0_12px_36px_rgba(0,0,0,0.35)] ring-1 ring-inset ring-white/10 backdrop-blur-md sm:gap-1 sm:px-2.5 sm:py-2">
          {visibleItems.map((item) => {
            const Icon = item.icon
            const count = countsByType[item.type] || 0
            return (
              <button
                key={item.type}
                type="button"
                onClick={() => handleItemClick(item)}
                onContextMenu={(e) => handleContextMenu(e, item)}
                className="group relative flex min-w-[54px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-slate-200 transition hover:-translate-y-1 hover:bg-white/10"
                title={`${item.fullLabel} (คลิกขวาเพื่อลบออกจาก Dock)`}
              >
                {count > 0 && (
                  <span className="absolute right-1.5 top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-indigo-500 px-1 text-[10px] font-extrabold text-white shadow">
                    {count}
                  </span>
                )}
                {item.imageIcon ? (
                  <img
                    src={item.imageIcon}
                    alt={item.label}
                    className="h-6 w-6 rounded-md object-cover shadow transition-transform group-hover:scale-110"
                  />
                ) : item.textIcon ? (
                  <span className={`flex h-5 items-center font-mono text-xs font-black drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)] transition-transform group-hover:scale-110 ${item.color}`}>
                    {item.textIcon}
                  </span>
                ) : (
                  <Icon className={`h-5 w-5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)] transition-transform group-hover:scale-110 ${item.color}`} />
                )}
                <span className="whitespace-nowrap text-[10px] font-semibold text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] group-hover:text-white">
                  {item.label}
                </span>
              </button>
            )
          })}
        </div>
      </nav>

      {/* Right-click Context Menu for Dock Items */}
      {contextMenu && (
        <div
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
          onContextMenu={(e) => e.preventDefault()}
          className="fixed z-[130] w-[185px] overflow-hidden rounded-xl border border-white/20 bg-slate-900/95 p-1.5 text-white shadow-2xl backdrop-blur-xl"
        >
          <div className="truncate border-b border-white/10 px-2.5 py-1.5 text-[11px] font-bold text-slate-300">
            {contextMenu.item.fullLabel}
          </div>
          <button
            type="button"
            onClick={() => {
              onRemoveFromDock?.(contextMenu.item.type, contextMenu.item.fullLabel)
              setContextMenu(null)
            }}
            className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 hover:text-rose-200"
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" />
            ลบออกจาก Dock
          </button>
        </div>
      )}
    </>
  )
}
