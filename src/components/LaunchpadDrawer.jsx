import { useEffect, useState } from 'react'
import {
  Eye,
  EyeOff,
  LayoutGrid,
  Lock,
  PlusCircle,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import {
  CLOUD_FEATURES,
  DEVOPS_FEATURES,
  HUB_FEATURES,
  MAIN_APP_FEATURES,
  QUICK_TOOL_FEATURES,
  canUserAccessFeature,
  canUserSeeFeature,
  getCustomAppFeatures,
  getLevelMeta,
  getResolvedFeatures,
} from '../lib/featurePermissions'
import workspaceLogo from '../assets/workspace-logo.png'

const QUICK_TOOLS = QUICK_TOOL_FEATURES.map((f) => ({ ...f, type: f.id }))
const CLASSROOM_APPS = MAIN_APP_FEATURES
const HUB_APPS = HUB_FEATURES
const CLOUD_APPS = CLOUD_FEATURES
const DEVOPS_APPS = DEVOPS_FEATURES

export default function LaunchpadDrawer({
  open,
  currentUser,
  systemSettings,
  countsByType,
  dockIds = [],
  onClose,
  onSpawnWidget,
  onOpenWallpaper,
  onSelectApp,
  onAddToDock,
  onRemoveFromDock,
}) {
  const [query, setQuery] = useState('')
  const [viewMode, setViewMode] = useState('grid') // 'grid' | 'hidden'
  const [contextMenu, setContextMenu] = useState(null) // { x, y, id, label }
  const [rendered, setRendered] = useState(open)
  const [visible, setVisible] = useState(false)

  const hiddenStorageKey = `gyver_launchpad_hidden_v1_${currentUser?.id || 'guest'}`
  const [hiddenIds, setHiddenIds] = useState(() => {
    try {
      const raw = localStorage.getItem(hiddenStorageKey)
      const parsed = raw ? JSON.parse(raw) : []
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  })

  useEffect(() => {
    try {
      const raw = localStorage.getItem(hiddenStorageKey)
      const parsed = raw ? JSON.parse(raw) : []
      setHiddenIds(Array.isArray(parsed) ? parsed : [])
    } catch {
      setHiddenIds([])
    }
  }, [hiddenStorageKey])

  const updateHiddenIds = (nextList) => {
    setHiddenIds(nextList)
    try {
      localStorage.setItem(hiddenStorageKey, JSON.stringify(nextList))
    } catch {
      // ignore
    }
  }

  const hideItem = (id) => {
    if (!id || hiddenIds.includes(id)) return
    updateHiddenIds([...hiddenIds, id])
  }

  const unhideItem = (id) => {
    updateHiddenIds(hiddenIds.filter((x) => x !== id))
  }

  useEffect(() => {
    if (open) {
      setRendered(true)
      let raf1 = 0
      let raf2 = 0
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setVisible(true))
      })
      return () => {
        cancelAnimationFrame(raf1)
        cancelAnimationFrame(raf2)
      }
    }
    setVisible(false)
    setContextMenu(null)
    const timer = setTimeout(() => setRendered(false), 320)
    return () => clearTimeout(timer)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e) => {
      if (e.key === 'Escape' && !contextMenu) onClose?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, contextMenu, onClose])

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

  if (!rendered) return null

  const openContextMenu = (e, id, label) => {
    e.preventDefault()
    e.stopPropagation()
    const menuWidth = 190
    const menuHeight = 86
    const x = Math.min(Math.max(8, e.clientX), window.innerWidth - menuWidth - 8)
    const y = Math.min(Math.max(8, e.clientY), window.innerHeight - menuHeight - 8)
    setContextMenu({ x, y, id, label })
  }

  const q = query.trim().toLowerCase()
  const hiddenSet = new Set(hiddenIds)

  const allResolvedTools = getResolvedFeatures(QUICK_TOOLS, systemSettings).filter((t) =>
    canUserSeeFeature(t.type, currentUser, systemSettings)
  )
  const allResolvedApps = getResolvedFeatures(CLASSROOM_APPS, systemSettings).filter((a) =>
    canUserSeeFeature(a.id, currentUser, systemSettings)
  )
  const allResolvedHubs = getResolvedFeatures(HUB_APPS, systemSettings).filter((h) =>
    canUserSeeFeature(h.id, currentUser, systemSettings)
  )
  const allResolvedCloud = getResolvedFeatures(CLOUD_APPS, systemSettings).filter((c) =>
    canUserSeeFeature(c.id, currentUser, systemSettings)
  )
  const allResolvedDevops = getResolvedFeatures(DEVOPS_APPS, systemSettings).filter((d) =>
    canUserSeeFeature(d.id, currentUser, systemSettings)
  )
  const allResolvedCustom = getCustomAppFeatures(systemSettings).filter((c) =>
    canUserSeeFeature(c.id, currentUser, systemSettings)
  )

  const filteredTools = allResolvedTools.filter(
    (t) => !hiddenSet.has(t.type) && t.label.toLowerCase().includes(q)
  )
  const filteredApps = allResolvedApps.filter(
    (a) => !hiddenSet.has(a.id) && (a.label.toLowerCase().includes(q) || a.desc.toLowerCase().includes(q))
  )
  const filteredHubs = allResolvedHubs.filter(
    (h) => !hiddenSet.has(h.id) && (h.label.toLowerCase().includes(q) || h.desc.toLowerCase().includes(q))
  )
  const filteredCloud = allResolvedCloud.filter(
    (c) => !hiddenSet.has(c.id) && (c.label.toLowerCase().includes(q) || c.desc.toLowerCase().includes(q))
  )
  const filteredDevops = allResolvedDevops.filter(
    (d) => !hiddenSet.has(d.id) && (d.label.toLowerCase().includes(q) || d.desc.toLowerCase().includes(q))
  )
  const filteredCustom = allResolvedCustom.filter(
    (c) => !hiddenSet.has(c.id) && (c.label.toLowerCase().includes(q) || c.desc.toLowerCase().includes(q))
  )

  const hiddenEntries = [
    ...allResolvedTools.map((t) => ({ ...t, _kind: 'tool', _key: t.type })),
    ...allResolvedApps.map((a) => ({ ...a, _kind: 'app', _key: a.id })),
    ...allResolvedHubs.map((h) => ({ ...h, _kind: 'app', _key: h.id })),
    ...allResolvedCloud.map((c) => ({ ...c, _kind: 'app', _key: c.id })),
    ...allResolvedDevops.map((d) => ({ ...d, _kind: 'app', _key: d.id })),
    ...allResolvedCustom.map((c) => ({ ...c, _kind: 'app', _key: c.id })),
  ].filter(
    (item) =>
      hiddenSet.has(item._key) &&
      (!q || item.label.toLowerCase().includes(q) || (item.desc || '').toLowerCase().includes(q))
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
    <div
      className={`fixed inset-0 z-[100] flex ${
        visible ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        className={`fixed inset-0 bg-black/55 backdrop-blur-xs transition-opacity duration-300 ease-out ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Left Slide-out Drawer */}
      <aside
        className={`relative z-10 flex h-full w-full max-w-[390px] flex-col border-r border-white/10 bg-[#0b1020]/96 text-white shadow-[20px_0_60px_rgba(0,0,0,0.65)] backdrop-blur-2xl will-change-transform transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          visible ? 'translate-x-0 opacity-100' : '-translate-x-full opacity-80'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3.5">
          <div className="flex items-center gap-3">
            <img
              src={workspaceLogo}
              alt="Gyver Launchpad"
              className="h-10 w-10 rounded-xl object-cover shadow-[0_6px_18px_rgba(56,189,248,0.4)] ring-1 ring-white/20"
            />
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
                title="แอปทั้งหมด"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('hidden')}
                className={`relative rounded-full p-1.5 transition ${
                  viewMode === 'hidden' ? 'bg-violet-500 text-white shadow' : 'text-slate-400 hover:text-white'
                }`}
                title="แอปที่ซ่อนไว้"
              >
                <EyeOff className="h-3.5 w-3.5" />
                {hiddenIds.length > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-400 px-1 text-[9px] font-black text-slate-950 shadow">
                    {hiddenIds.length}
                  </span>
                )}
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
        <div className="scrollbar-dark flex-1 space-y-6 overflow-y-auto px-4 pb-6">
          {viewMode === 'hidden' ? (
            <section className="space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-violet-300">
                  <EyeOff className="h-3.5 w-3.5" />
                  แอปที่ซ่อนไว้ ({hiddenEntries.length})
                </span>
                {hiddenIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => updateHiddenIds([])}
                    className="rounded-lg bg-white/10 px-2.5 py-1 text-[10px] font-bold text-sky-300 transition hover:bg-white/15"
                  >
                    แสดงทั้งหมดกลับคืน
                  </button>
                )}
              </div>

              {hiddenEntries.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-10 text-center">
                  <EyeOff className="h-8 w-8 text-slate-500" />
                  <p className="text-xs font-bold text-slate-300">ยังไม่มีแอปที่ซ่อนไว้</p>
                  <p className="text-[11px] leading-relaxed text-slate-400">
                    คลิกขวาที่ไอคอนแอปที่ไม่ได้ใช้ในหน้าหลัก แล้วเลือก &quot;ซ่อนแอปนี้&quot; เพื่อเก็บไว้ที่นี่ได้เลยครับ
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-x-3 gap-y-4">
                  {hiddenEntries.map((item) => {
                    const Icon = item.icon
                    return (
                      <div key={item._key} className="group relative flex flex-col items-center gap-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => unhideItem(item._key)}
                          title="เลิกซ่อน (แสดงกลับหน้าหลัก)"
                          className="absolute right-0.5 top-0 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-slate-950 shadow-md transition hover:scale-110 hover:bg-emerald-400"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (item._kind === 'tool') {
                              handleToolClick(item.type)
                            } else {
                              onClose()
                              onSelectApp(item.label, item.id)
                            }
                          }}
                          onContextMenu={(e) => openContextMenu(e, item._key, item.label)}
                          className="flex flex-col items-center gap-1.5"
                          title={`เปิด ${item.label} (หรือคลิกขวาเพื่อเลิกซ่อน)`}
                        >
                          {item.imageIcon ? (
                            <img
                              src={item.imageIcon}
                              alt={item.label}
                              className="h-16 w-16 rounded-2xl object-cover opacity-75 shadow-[0_8px_18px_rgba(0,0,0,0.45)] transition group-hover:opacity-100"
                            />
                          ) : (
                            <div
                              className={`flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br ${item.bg} opacity-75 shadow-[inset_0_2px_4px_rgba(255,255,255,0.35),0_8px_18px_rgba(0,0,0,0.45)] transition group-hover:opacity-100`}
                            >
                              {item.textIcon ? (
                                <span className="font-mono text-xl font-black text-white drop-shadow">{item.textIcon}</span>
                              ) : (
                                <Icon className="h-7 w-7 text-white drop-shadow" />
                              )}
                            </div>
                          )}
                          <span className="text-[11px] font-semibold leading-tight text-slate-300 group-hover:text-white">
                            {item.label}
                          </span>
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          ) : (
          <>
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
                        onContextMenu={(e) => openContextMenu(e, tool.type, tool.label)}
                        title={access.allowed ? `${tool.label} (คลิกขวาเพื่อเพิ่ม/ลบจาก Dock)` : access.reason}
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
                        onContextMenu={(e) => openContextMenu(e, tool.type, tool.label)}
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
                        title={access.allowed ? `${app.desc} (คลิกขวาเพื่อเพิ่ม/ลบจาก Dock)` : access.reason}
                        onClick={() => {
                          onClose()
                          onSelectApp(app.label, app.id)
                        }}
                        onContextMenu={(e) => openContextMenu(e, app.id, app.label)}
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
                          onSelectApp(app.label, app.id)
                        }}
                        onContextMenu={(e) => openContextMenu(e, app.id, app.label)}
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
                        title={access.allowed ? `${hub.desc} (คลิกขวาเพื่อเพิ่ม/ลบจาก Dock)` : access.reason}
                        onClick={() => {
                          onClose()
                          onSelectApp(hub.label, hub.id)
                        }}
                        onContextMenu={(e) => openContextMenu(e, hub.id, hub.label)}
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
                        onContextMenu={(e) => openContextMenu(e, hub.id, hub.label)}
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
          {/* Section 4: Gyver Cloud / S-Cloud */}
          {filteredCloud.length > 0 && (
            <section>
              <div className="mb-3 border-b border-white/10 pb-2 text-[11px] font-extrabold tracking-wide text-teal-300">
                ☁️ 4. คลังไฟล์ &amp; ซอฟต์แวร์ (GYVER CLOUD / S-CLOUD)
              </div>

              {viewMode === 'grid' ? (
                <div className="grid grid-cols-3 gap-x-3 gap-y-4">
                  {filteredCloud.map((item) => {
                    const Icon = item.icon
                    const access = canUserAccessFeature(item.id, currentUser, systemSettings)
                    const lvMeta = getLevelMeta(access.requiredLevel)
                    return (
                      <button
                        key={item.id}
                        type="button"
                        title={access.allowed ? `${item.desc} (คลิกขวาเพื่อเพิ่ม/ลบจาก Dock)` : access.reason}
                        onClick={() => {
                          onClose()
                          onSelectApp(item.label, item.id)
                        }}
                        onContextMenu={(e) => openContextMenu(e, item.id, item.label)}
                        className="group relative flex flex-col items-center gap-2 text-center"
                      >
                        {!access.allowed && (
                          <span className="absolute right-1 -top-1 z-10 inline-flex items-center gap-0.5 rounded-full bg-slate-900/95 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-300 shadow ring-1 ring-amber-400/50">
                            <Lock className="h-2.5 w-2.5" />
                            {access.disabled ? 'ปิด' : lvMeta.code}
                          </span>
                        )}
                        {item.imageIcon ? (
                          <img
                            src={item.imageIcon}
                            alt={item.label}
                            className={`h-16 w-16 rounded-2xl object-cover shadow-[0_8px_18px_rgba(0,0,0,0.45)] transition-transform duration-150 group-hover:-translate-y-1 group-hover:scale-105 ${
                              !access.allowed ? 'opacity-45 grayscale' : ''
                            }`}
                          />
                        ) : (
                          <div
                            className={`flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br ${item.bg} shadow-[inset_0_2px_4px_rgba(255,255,255,0.35),0_8px_18px_rgba(0,0,0,0.45)] transition-transform duration-150 group-hover:-translate-y-1 group-hover:scale-105 ${
                              !access.allowed ? 'opacity-45 grayscale' : ''
                            }`}
                          >
                            <Icon className="h-7 w-7 text-white drop-shadow" />
                          </div>
                        )}
                        <span className="text-[11px] font-semibold leading-tight text-slate-200 group-hover:text-white">
                          {item.label}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {filteredCloud.map((item) => {
                    const Icon = item.icon
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onClose()
                          onSelectApp(item.label, item.id)
                        }}
                        onContextMenu={(e) => openContextMenu(e, item.id, item.label)}
                        className="flex w-full items-center gap-3 rounded-xl border border-white/5 bg-white/[0.03] px-3 py-2 text-left transition hover:bg-white/10"
                      >
                        {item.imageIcon ? (
                          <img
                            src={item.imageIcon}
                            alt={item.label}
                            className="h-9 w-9 shrink-0 rounded-xl object-cover shadow"
                          />
                        ) : (
                          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${item.bg}`}>
                            <Icon className="h-4 w-4 text-white" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-100">{item.label}</div>
                          <div className="truncate text-[10px] text-slate-400">{item.desc}</div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </section>
          )}

          {/* Section 5: System & DevOps (Cloud & Git Manager) */}
          {filteredDevops.length > 0 && (
            <section>
              <div className="mb-3 border-b border-white/10 pb-2 text-[11px] font-extrabold tracking-wide text-fuchsia-300">
                🛠️ 5. จัดการระบบ &amp; นักพัฒนา (SYSTEM &amp; DEVOPS)
              </div>

              {viewMode === 'grid' ? (
                <div className="grid grid-cols-3 gap-x-3 gap-y-4">
                  {filteredDevops.map((item) => {
                    const Icon = item.icon
                    const access = canUserAccessFeature(item.id, currentUser, systemSettings)
                    const lvMeta = getLevelMeta(access.requiredLevel)
                    return (
                      <button
                        key={item.id}
                        type="button"
                        title={access.allowed ? `${item.desc} (คลิกขวาเพื่อเพิ่ม/ลบจาก Dock)` : access.reason}
                        onClick={() => {
                          onClose()
                          onSelectApp(item.label, item.id)
                        }}
                        onContextMenu={(e) => openContextMenu(e, item.id, item.label)}
                        className="group relative flex flex-col items-center gap-2 text-center"
                      >
                        {!access.allowed && (
                          <span className="absolute right-1 -top-1 z-10 inline-flex items-center gap-0.5 rounded-full bg-slate-900/95 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-300 shadow ring-1 ring-amber-400/50">
                            <Lock className="h-2.5 w-2.5" />
                            {access.disabled ? 'ปิด' : lvMeta.code}
                          </span>
                        )}
                        {item.imageIcon ? (
                          <img
                            src={item.imageIcon}
                            alt={item.label}
                            className={`h-16 w-16 rounded-2xl object-cover shadow-[0_8px_18px_rgba(0,0,0,0.45)] transition-transform duration-150 group-hover:-translate-y-1 group-hover:scale-105 ${
                              !access.allowed ? 'opacity-45 grayscale' : ''
                            }`}
                          />
                        ) : (
                          <div
                            className={`flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br ${item.bg} shadow-[inset_0_2px_4px_rgba(255,255,255,0.35),0_8px_18px_rgba(0,0,0,0.45)] transition-transform duration-150 group-hover:-translate-y-1 group-hover:scale-105 ${
                              !access.allowed ? 'opacity-45 grayscale' : ''
                            }`}
                          >
                            <Icon className="h-7 w-7 text-white drop-shadow" />
                          </div>
                        )}
                        <span className="text-[11px] font-semibold leading-tight text-slate-200 group-hover:text-white">
                          {item.label}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {filteredDevops.map((item) => {
                    const Icon = item.icon
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onClose()
                          onSelectApp(item.label, item.id)
                        }}
                        onContextMenu={(e) => openContextMenu(e, item.id, item.label)}
                        className="flex w-full items-center gap-3 rounded-xl border border-white/5 bg-white/[0.03] px-3 py-2 text-left transition hover:bg-white/10"
                      >
                        {item.imageIcon ? (
                          <img
                            src={item.imageIcon}
                            alt={item.label}
                            className="h-9 w-9 shrink-0 rounded-xl object-cover shadow"
                          />
                        ) : (
                          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${item.bg}`}>
                            <Icon className="h-4 w-4 text-white" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-100">{item.label}</div>
                          <div className="truncate text-[10px] text-slate-400">{item.desc}</div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </section>
          )}

          {/* Section 6: Dynamic Custom Web Apps (Added via Admin) */}
          {filteredCustom.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2 border-b border-white/10 pb-1.5">
                <span className="text-xs font-extrabold uppercase tracking-wider text-sky-300">
                  🧩 6. แอปเพิ่มเติม (Custom Apps)
                </span>
              </div>

              {viewMode === 'grid' ? (
                <div className="grid grid-cols-3 gap-x-3 gap-y-4">
                  {filteredCustom.map((item) => {
                    const Icon = item.icon
                    const access = canUserAccessFeature(item.id, currentUser, systemSettings)
                    const lvMeta = getLevelMeta(access.requiredLevel)
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onClose()
                          onSelectApp(item.label, item.id)
                        }}
                        onContextMenu={(e) => openContextMenu(e, item.id, item.label)}
                        className="group relative flex flex-col items-center gap-1.5 text-center"
                        title={
                          !access.allowed
                            ? access.reason
                            : `${item.desc} (คลิกขวาเพื่อเพิ่ม/ลบจาก Dock)`
                        }
                      >
                        {!access.allowed && (
                          <span className="absolute right-1 top-0 z-10 inline-flex items-center gap-0.5 rounded-full bg-slate-900/90 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-300 ring-1 ring-amber-400/50">
                            <Lock className="h-2.5 w-2.5" />
                            {access.disabled ? 'ปิด' : lvMeta.code}
                          </span>
                        )}
                        {item.imageIcon ? (
                          <img
                            src={item.imageIcon}
                            alt={item.label}
                            className={`h-16 w-16 rounded-2xl object-cover shadow-[0_8px_18px_rgba(0,0,0,0.45)] transition-transform duration-150 group-hover:-translate-y-1 group-hover:scale-105 ${
                              !access.allowed ? 'opacity-45 grayscale' : ''
                            }`}
                          />
                        ) : (
                          <div
                            className={`flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br ${item.bg} shadow-[inset_0_2px_4px_rgba(255,255,255,0.35),0_8px_18px_rgba(0,0,0,0.45)] transition-transform duration-150 group-hover:-translate-y-1 group-hover:scale-105 ${
                              !access.allowed ? 'opacity-45 grayscale' : ''
                            }`}
                          >
                            <Icon className="h-7 w-7 text-white drop-shadow" />
                          </div>
                        )}
                        <span className="text-[11px] font-semibold leading-tight text-slate-200 group-hover:text-white">
                          {item.label}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {filteredCustom.map((item) => {
                    const Icon = item.icon
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onClose()
                          onSelectApp(item.label, item.id)
                        }}
                        onContextMenu={(e) => openContextMenu(e, item.id, item.label)}
                        className="flex w-full items-center gap-3 rounded-xl border border-white/5 bg-white/[0.03] px-3 py-2 text-left transition hover:bg-white/10"
                      >
                        {item.imageIcon ? (
                          <img
                            src={item.imageIcon}
                            alt={item.label}
                            className="h-9 w-9 shrink-0 rounded-xl object-cover shadow"
                          />
                        ) : (
                          <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${item.bg}`}>
                            <Icon className="h-4 w-4 text-white" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-100">{item.label}</div>
                          <div className="truncate text-[10px] text-slate-400">{item.desc}</div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </section>
          )}
          </>
          )}
        </div>
      </aside>

      {/* Right-click Context Menu for Launchpad Items */}
      {contextMenu && (() => {
        const inDock = dockIds.includes(contextMenu.id)
        const isHidden = hiddenSet.has(contextMenu.id)
        return (
          <div
            style={{ left: contextMenu.x, top: contextMenu.y }}
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed z-[130] w-[196px] overflow-hidden rounded-xl border border-white/20 bg-slate-900/95 p-1.5 text-white shadow-2xl backdrop-blur-xl"
          >
            <div className="truncate border-b border-white/10 px-2.5 py-1.5 text-[11px] font-bold text-slate-300">
              {contextMenu.label}
            </div>
            {inDock ? (
              <button
                type="button"
                onClick={() => {
                  onRemoveFromDock?.(contextMenu.id, contextMenu.label)
                  setContextMenu(null)
                }}
                className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20 hover:text-rose-200"
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0" />
                ลบออกจาก Dock
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onAddToDock?.(contextMenu.id, contextMenu.label)
                  setContextMenu(null)
                }}
                className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-sky-300 transition hover:bg-sky-500/20 hover:text-sky-200"
              >
                <PlusCircle className="h-3.5 w-3.5 shrink-0" />
                เพิ่มเข้า Dock
              </button>
            )}
            {isHidden ? (
              <button
                type="button"
                onClick={() => {
                  unhideItem(contextMenu.id)
                  setContextMenu(null)
                }}
                className="mt-0.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20 hover:text-emerald-200"
              >
                <Eye className="h-3.5 w-3.5 shrink-0" />
                เลิกซ่อน (แสดงกลับ)
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  hideItem(contextMenu.id)
                  setContextMenu(null)
                }}
                className="mt-0.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-amber-300 transition hover:bg-amber-500/20 hover:text-amber-200"
              >
                <EyeOff className="h-3.5 w-3.5 shrink-0" />
                ซ่อนแอปนี้
              </button>
            )}
          </div>
        )
      })()}
    </div>
  )
}
