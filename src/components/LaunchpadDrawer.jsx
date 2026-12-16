import { useState } from 'react'
import {
  LayoutGrid,
  List,
  Lock,
  Search,
  X,
} from 'lucide-react'
import {
  HUB_FEATURES,
  MAIN_APP_FEATURES,
  QUICK_TOOL_FEATURES,
  canUserAccessFeature,
  canUserSeeFeature,
  getLevelMeta,
} from '../lib/featurePermissions'

const QUICK_TOOLS = QUICK_TOOL_FEATURES.map((f) => ({ ...f, type: f.id }))
const CLASSROOM_APPS = MAIN_APP_FEATURES
const HUB_APPS = HUB_FEATURES

export default function LaunchpadDrawer({
  open,
  currentUser,
  systemSettings,
  countsByType,
  onClose,
  onSpawnWidget,
  onOpenWallpaper,
  onSelectApp,
}) {
  const [query, setQuery] = useState('')
  const [viewMode, setViewMode] = useState('grid') // 'grid' | 'list'

  if (!open) return null

  const q = query.trim().toLowerCase()
  const filteredTools = QUICK_TOOLS.filter(
    (t) =>
      canUserSeeFeature(t.type, currentUser, systemSettings) &&
      t.label.toLowerCase().includes(q)
  )
  const filteredApps = CLASSROOM_APPS.filter(
    (a) =>
      canUserSeeFeature(a.id, currentUser, systemSettings) &&
      (a.label.toLowerCase().includes(q) || a.desc.toLowerCase().includes(q))
  )
  const filteredHubs = HUB_APPS.filter(
    (h) =>
      canUserSeeFeature(h.id, currentUser, systemSettings) &&
      (h.label.toLowerCase().includes(q) || h.desc.toLowerCase().includes(q))
  )

  const handleToolClick = (type) => {
    if (type === 'wallpaper') {
      onClose()
      onOpenWallpaper()
    } else {
      onSpawnWidget(type)
      onClose()
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex">
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/55 backdrop-blur-xs"
      />

      {/* Left Slide-out Drawer */}
      <aside className="relative z-10 flex h-full w-full max-w-[390px] flex-col border-r border-white/10 bg-[#0b1020]/96 text-white shadow-[20px_0_60px_rgba(0,0,0,0.65)] backdrop-blur-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 shadow-[0_6px_18px_rgba(99,102,241,0.45)]">
              <LayoutGrid className="h-5 w-5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-extrabold leading-tight tracking-tight">Gyver Launchpad</h2>
              <p className="text-[11px] text-slate-400">เมนูเครื่องมือและการสอนทั้งหมด</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="flex rounded-full border border-white/10 bg-white/[0.06] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`rounded-full p-1.5 transition ${
                  viewMode === 'grid' ? 'bg-indigo-500 text-white shadow' : 'text-slate-400 hover:text-white'
                }`}
                title="มุมมองตาราง"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`rounded-full p-1.5 transition ${
                  viewMode === 'list' ? 'bg-indigo-500 text-white shadow' : 'text-slate-400 hover:text-white'
                }`}
                title="มุมมองรายการ"
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
              title="ปิด"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="px-4 py-3">
          <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 focus-within:border-indigo-400">
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ค้นหาแอป & เครื่องมือ..."
              className="w-full bg-transparent text-xs text-white placeholder-slate-400 outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-6 overflow-y-auto px-4 pb-6">
          {/* Section 1: Quick Tools */}
          {filteredTools.length > 0 && (
            <section>
              <div className="mb-3 border-b border-white/10 pb-2 text-[11px] font-extrabold tracking-wide text-indigo-300">
                ⚡ 1. เครื่องมือด่วน, สื่อ &amp; กระดานห้องเรียน (QUICK TOOLS &amp; CANVAS)
              </div>

              {viewMode === 'grid' ? (
                <div className="grid grid-cols-3 gap-x-3 gap-y-4">
                  {filteredTools.map((tool) => {
                    const Icon = tool.icon
                    const count = countsByType[tool.type] || 0
                    const access = canUserAccessFeature(tool.type, currentUser, systemSettings)
                    const lvMeta = getLevelMeta(access.requiredLevel)
                    return (
                      <button
                        key={tool.type}
                        type="button"
                        onClick={() => handleToolClick(tool.type)}
                        title={access.allowed ? tool.label : access.reason}
                        className="group relative flex flex-col items-center gap-2 text-center"
                      >
                        {!access.allowed ? (
                          <span className="absolute right-1 -top-1 z-10 inline-flex items-center gap-0.5 rounded-full bg-slate-900/95 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-300 shadow ring-1 ring-amber-400/50">
                            <Lock className="h-2.5 w-2.5" />
                            {access.disabled ? 'ปิด' : lvMeta.code}
                          </span>
                        ) : count > 0 ? (
                          <span className="absolute right-2 -top-1 z-10 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-indigo-500 px-1 text-[10px] font-extrabold text-white shadow ring-2 ring-[#0b1020]">
                            {count}
                          </span>
                        ) : null}
                        <div
                          className={`flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br ${tool.bg} shadow-[inset_0_2px_4px_rgba(255,255,255,0.35),0_8px_18px_rgba(0,0,0,0.45)] transition-transform duration-150 group-hover:-translate-y-1 group-hover:scale-105 ${
                            !access.allowed ? 'opacity-45 grayscale' : ''
                          }`}
                        >
                          {tool.textIcon ? (
                            <span className="font-mono text-xl font-black text-white">{tool.textIcon}</span>
                          ) : (
                            <Icon className="h-7 w-7 text-white drop-shadow" />
                          )}
                        </div>
                        <span className="text-[11px] font-semibold leading-tight text-slate-200 group-hover:text-white">
                          {tool.label}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {filteredTools.map((tool) => {
                    const Icon = tool.icon
                    const count = countsByType[tool.type] || 0
                    return (
                      <button
                        key={tool.type}
                        type="button"
                        onClick={() => handleToolClick(tool.type)}
                        className="flex w-full items-center gap-3 rounded-xl border border-white/5 bg-white/[0.03] px-3 py-2 text-left transition hover:bg-white/10"
                      >
                        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${tool.bg}`}>
                          {tool.textIcon ? (
                            <span className="font-mono text-xs font-black text-white">{tool.textIcon}</span>
                          ) : (
                            <Icon className="h-4 w-4 text-white" />
                          )}
                        </div>
                        <span className="flex-1 text-xs font-bold text-slate-100">{tool.label}</span>
                        {count > 0 && (
                          <span className="rounded-full bg-indigo-500 px-2 py-0.5 text-[10px] font-extrabold text-white">
                            {count}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              )}
            </section>
          )}

          {/* Section 2: Classroom & Education */}
          {filteredApps.length > 0 && (
            <section>
              <div className="mb-3 border-b border-white/10 pb-2 text-[11px] font-extrabold tracking-wide text-emerald-300">
                🎓 2. ระบบการสอน &amp; ห้องเรียน (EDUCATION &amp; CLASSROOM)
              </div>

              {viewMode === 'grid' ? (
                <div className="grid grid-cols-3 gap-x-3 gap-y-4">
                  {filteredApps.map((app) => {
                    const Icon = app.icon
                    const access = canUserAccessFeature(app.id, currentUser, systemSettings)
                    const lvMeta = getLevelMeta(access.requiredLevel)
                    return (
                      <button
                        key={app.id}
                        type="button"
                        title={access.allowed ? app.desc : access.reason}
                        onClick={() => {
                          onClose()
                          onSelectApp(app.label, app.id)
                        }}
                        className="group relative flex flex-col items-center gap-2 text-center"
                      >
                        {!access.allowed && (
                          <span className="absolute right-1 -top-1 z-10 inline-flex items-center gap-0.5 rounded-full bg-slate-900/95 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-300 shadow ring-1 ring-amber-400/50">
                            <Lock className="h-2.5 w-2.5" />
                            {access.disabled ? 'ปิด' : lvMeta.code}
                          </span>
                        )}
                        <div
                          className={`flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br ${app.bg} shadow-[inset_0_2px_4px_rgba(255,255,255,0.35),0_8px_18px_rgba(0,0,0,0.45)] transition-transform duration-150 group-hover:-translate-y-1 group-hover:scale-105 ${
                            !access.allowed ? 'opacity-45 grayscale' : ''
                          }`}
                        >
                          <Icon className="h-7 w-7 text-white drop-shadow" />
                        </div>
                        <span className="text-[11px] font-semibold leading-tight text-slate-200 group-hover:text-white">
                          {app.label}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {filteredApps.map((app) => {
                    const Icon = app.icon
                    return (
                      <button
                        key={app.id}
                        type="button"
                        onClick={() => {
                          onClose()
                          onSelectApp(app.label)
                        }}
                        className="flex w-full items-center gap-3 rounded-xl border border-white/5 bg-white/[0.03] px-3 py-2 text-left transition hover:bg-white/10"
                      >
                        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${app.bg}`}>
                          <Icon className="h-4 w-4 text-white" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-100">{app.label}</div>
                          <div className="truncate text-[10px] text-slate-400">{app.desc}</div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </section>
          )}

          {/* Section 3: Gyver Market / Hub */}
          {filteredHubs.length > 0 && (
            <section>
              <div className="mb-3 border-b border-white/10 pb-2 text-[11px] font-extrabold tracking-wide text-amber-300">
                ✨ 3. ศูนย์รวมแบ่งปัน (GYVER MARKET / HUB)
              </div>

              {viewMode === 'grid' ? (
                <div className="grid grid-cols-3 gap-x-3 gap-y-4">
                  {filteredHubs.map((hub) => {
                    const Icon = hub.icon
                    const access = canUserAccessFeature(hub.id, currentUser, systemSettings)
                    const lvMeta = getLevelMeta(access.requiredLevel)
                    return (
                      <button
                        key={hub.id}
                        type="button"
                        title={access.allowed ? hub.desc : access.reason}
                        onClick={() => {
                          onClose()
                          onSelectApp(hub.label, hub.id)
                        }}
                        className="group relative flex flex-col items-center gap-2 text-center"
                      >
                        {!access.allowed && (
                          <span className="absolute right-1 -top-1 z-10 inline-flex items-center gap-0.5 rounded-full bg-slate-900/95 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-300 shadow ring-1 ring-amber-400/50">
                            <Lock className="h-2.5 w-2.5" />
                            {access.disabled ? 'ปิด' : lvMeta.code}
                          </span>
                        )}
                        <div
                          className={`flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br ${hub.bg} shadow-[inset_0_2px_4px_rgba(255,255,255,0.35),0_8px_18px_rgba(0,0,0,0.45)] transition-transform duration-150 group-hover:-translate-y-1 group-hover:scale-105 ${
                            !access.allowed ? 'opacity-45 grayscale' : ''
                          }`}
                        >
                          <Icon className="h-7 w-7 text-white drop-shadow" />
                        </div>
                        <span className="text-[11px] font-semibold leading-tight text-slate-200 group-hover:text-white">
                          {hub.label}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {filteredHubs.map((hub) => {
                    const Icon = hub.icon
                    return (
                      <button
                        key={hub.id}
                        type="button"
                        onClick={() => {
                          onClose()
                          onSelectApp(hub.label, hub.id)
                        }}
                        className="flex w-full items-center gap-3 rounded-xl border border-white/5 bg-white/[0.03] px-3 py-2 text-left transition hover:bg-white/10"
                      >
                        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${hub.bg}`}>
                          <Icon className="h-4 w-4 text-white" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-100">{hub.label}</div>
                          <div className="truncate text-[10px] text-slate-400">{hub.desc}</div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      </aside>
    </div>
  )
}
