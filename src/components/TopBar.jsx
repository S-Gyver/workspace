import { useEffect, useRef, useState } from 'react'
import {
  ArrowUpCircle,
  Bell,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  LogIn,
  LogOut,
  Maximize,
  Menu,
  MonitorDown,
  PenLine,
  Radio,
  School,
  Shield,
  Trash2,
  UserCog,
  X,
} from 'lucide-react'
import { canUserSeeFeature } from '../lib/featurePermissions'
import workspaceLogo from '../assets/workspace-logo.png'

const SHORT_DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์', 'เสาร์']
const SHORT_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']

export default function TopBar({
  user,
  systemSettings,
  onOpenLogin,
  onSignOut,
  onProfileAction,
  boardTitle,
  onChangeBoardTitle,
  onOpenWallpaper,
  onClearWidgets,
  onToggleFullscreen,
  onOpenModalInfo,
}) {
  const [now, setNow] = useState(() => new Date())
  const [menuOpen, setMenuOpen] = useState(false)
  const profileMenuRef = useRef(null)
  const [installPrompt, setInstallPrompt] = useState(null)
  const [isInstalled, setIsInstalled] = useState(() =>
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true)
  )
  const [installGuideOpen, setInstallGuideOpen] = useState(false)

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault()
      setInstallPrompt(e)
    }
    const onInstalled = () => {
      setInstallPrompt(null)
      setIsInstalled(true)
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (e) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target)) {
        setMenuOpen(false)
      }
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    const onWindowBlur = () => setMenuOpen(false)
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('blur', onWindowBlur)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('blur', onWindowBlur)
    }
  }, [menuOpen])

  const handleInstallApp = async () => {
    setMenuOpen(false)
    if (isInstalled) {
      setInstallGuideOpen(true)
      return
    }
    if (installPrompt) {
      try {
        await installPrompt.prompt()
        const choice = await installPrompt.userChoice
        if (choice?.outcome === 'accepted') {
          setInstallPrompt(null)
        }
      } catch {
        setInstallGuideOpen(true)
      }
      return
    }
    setInstallGuideOpen(true)
  }

  const pad = (n) => String(n).padStart(2, '0')
  const clockLabel = `${SHORT_DAYS[now.getDay()]} ${now.getDate()} ${SHORT_MONTHS[now.getMonth()]} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())} น.`

  return (
    <>
    <header className="fixed inset-x-0 top-0 z-50 flex h-14 items-center justify-between gap-1.5 border-b border-white/10 bg-[#0b1120]/75 px-2 text-white backdrop-blur-xl sm:gap-2 sm:px-3">
      {/* Left: Brand */}
      <div className="flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-2.5">
        <button
          type="button"
          onClick={() => onOpenModalInfo('เมนูหลัก')}
          className="rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
          title="เมนูหลัก"
        >
          <Menu className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => onOpenModalInfo('หน้าหลัก')}
          className="flex cursor-pointer items-center gap-2 rounded-xl px-1 py-0.5 transition hover:opacity-90 active:scale-[0.98]"
          title="กลับหน้าหลัก"
        >
          <img
            src={workspaceLogo}
            alt="Gyver Workspace"
            className="h-8 w-8 rounded-xl object-cover shadow-[0_0_16px_rgba(56,189,248,0.45)] ring-1 ring-white/20"
          />
          <span className="max-w-[115px] truncate text-sm font-extrabold tracking-tight text-sky-300 sm:max-w-none sm:text-base">
            Gyver Workspace
          </span>
          <span className="hidden rounded-full bg-sky-400/20 px-2 py-0.5 text-[10px] font-bold text-sky-200 sm:inline-block">
            v2.0
          </span>
        </button>
      </div>

      {/* Center: Editable Board Name & Live Clock */}
      <div className="hidden items-center gap-2.5 lg:flex">
        <label className="flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1.5 text-xs text-slate-200 focus-within:border-sky-400/60">
          <PenLine className="h-3.5 w-3.5 text-sky-300" />
          <input
            type="text"
            value={boardTitle}
            onChange={(e) => onChangeBoardTitle(e.target.value)}
            className="w-48 bg-transparent text-xs font-semibold text-white outline-none"
          />
        </label>

        <div className="flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1.5 font-mono text-xs font-semibold text-slate-200">
          <Clock className="h-3.5 w-3.5 text-sky-400" />
          <span>{clockLabel}</span>
        </div>
      </div>

      {/* Right: Quick Action Pills */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
        {user?.role === 'admin' && (
          <button
            type="button"
            onClick={() => onOpenModalInfo('แผงควบคุม Admin')}
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/20 px-2 py-1.5 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/30 sm:px-3"
            title="เปิดหน้าจัดการระบบ (Admin)"
          >
            <Shield className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Admin</span>
          </button>
        )}

        {canUserSeeFeature('classroom', user, systemSettings) && (
          <button
            type="button"
            onClick={() => onOpenModalInfo('ห้องเรียนของฉัน')}
            className="hidden items-center gap-1.5 rounded-full border border-sky-400/30 bg-sky-500/15 px-3 py-1.5 text-xs font-bold text-sky-200 transition hover:bg-sky-500/25 md:inline-flex"
          >
            <School className="h-3.5 w-3.5" />
            <span>ห้องเรียนของฉัน</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => onOpenModalInfo('PIN เข้าห้อง')}
          className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-1.5 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/25 sm:px-3"
          title="กรอก PIN หรือสแกน QR เข้าห้องสอบ / เกม / ห้องเรียน"
        >
          <Radio className="h-3.5 w-3.5 text-emerald-300" />
          <span className="hidden sm:inline">PIN เข้าห้อง</span>
        </button>

        {canUserSeeFeature('wallpaper', user, systemSettings) && (
          <button
            type="button"
            onClick={onOpenWallpaper}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-2 py-1.5 text-xs font-bold text-slate-200 transition hover:bg-white/15 sm:px-3"
            title="เปลี่ยนภาพพื้นหลัง"
          >
            <ImageIcon className="h-3.5 w-3.5 text-sky-300" />
            <span className="hidden sm:inline">พื้นหลัง</span>
          </button>
        )}

        <button
          type="button"
          onClick={onClearWidgets}
          className="hidden rounded-full border border-rose-500/25 bg-rose-500/15 p-1.5 text-rose-300 transition hover:bg-rose-500/30 sm:inline-flex"
          title="ล้างวิดเจ็ตทั้งหมดบนกระดาน"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleFullscreen}
          className="hidden rounded-full border border-white/15 bg-white/[0.08] p-1.5 text-slate-200 transition hover:bg-white/15 sm:inline-flex"
          title="เต็มจอ"
        >
          <Maximize className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => onOpenModalInfo('การแจ้งเตือน')}
          className="hidden h-8 w-8 items-center justify-center rounded-full bg-white text-slate-900 shadow transition hover:scale-105 sm:flex"
          title="แจ้งเตือน"
        >
          <Bell className="h-4 w-4" />
        </button>

        {!user ? (
          <button
            type="button"
            onClick={onOpenLogin}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/[0.1] px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-white/20"
          >
            <LogIn className="h-3.5 w-3.5 text-sky-300" />
            <span>เข้าสู่ระบบ</span>
          </button>
        ) : (
        <div ref={profileMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            className="flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] py-1 pl-1.5 pr-2.5 transition hover:bg-white/15"
            title={user?.email || 'บัญชีผู้ใช้'}
          >
            {user?.avatar ? (
              <img
                src={user.avatar}
                alt={user.name}
                className="h-6 w-6 rounded-full object-cover"
              />
            ) : (
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-sky-500 text-[10px] font-black uppercase text-slate-950">
                {(user?.name || 'T').slice(0, 2)}
              </span>
            )}
            <span className="hidden max-w-[90px] truncate text-xs font-bold text-white sm:inline">
              {user?.name || 'ผู้ใช้งาน'}
            </span>
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-11 z-50 w-64 max-w-[calc(100vw-16px)] rounded-2xl border border-white/15 bg-[#0f172a]/96 p-2 text-white shadow-[0_20px_50px_rgba(0,0,0,0.65)] backdrop-blur-xl">
                {[
                  {
                    id: 'profile',
                    title: 'จัดการโปรไฟล์',
                    sub: 'ข้อมูลส่วนตัว รหัสผ่าน และเครื่องมือ',
                    icon: UserCog,
                    color: 'text-sky-400',
                  },
                  {
                    id: 'upgrade',
                    title: 'อัพเกรด',
                    sub: 'เลื่อนยศและปลดล็อกสิทธิ์การใช้งาน',
                    icon: ArrowUpCircle,
                    color: 'text-amber-400',
                  },
                ].map((item) => {
                  const Icon = item.icon
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setMenuOpen(false)
                        onProfileAction?.(item.id)
                      }}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-white/10"
                    >
                      <Icon className={`h-5 w-5 shrink-0 ${item.color}`} />
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-white">{item.title}</div>
                        <div className="truncate text-[11px] text-slate-400">{item.sub}</div>
                      </div>
                    </button>
                  )
                })}

                <button
                  type="button"
                  onClick={handleInstallApp}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-white/10"
                >
                  {isInstalled ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                  ) : (
                    <MonitorDown className="h-5 w-5 shrink-0 text-emerald-400" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-white">
                      {isInstalled ? 'ติดตั้งลงเครื่องแล้ว' : 'ติดตั้งลงเครื่อง'}
                    </div>
                    <div className="truncate text-[11px] text-slate-400">
                      {isInstalled ? 'กำลังใช้งานผ่านแอป Gyver Workspace' : 'ใช้งานเป็นแอปบนมือถือและคอมพิวเตอร์'}
                    </div>
                  </div>
                </button>

                <div className="my-1.5 border-t border-white/10" />

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false)
                    onSignOut?.()
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-xs font-extrabold text-rose-400 transition hover:bg-rose-500/15"
                >
                  <LogOut className="h-5 w-5 shrink-0" />
                  <span>ออกจากระบบ</span>
                </button>
              </div>
          )}
        </div>
        )}
      </div>
    </header>

    {installGuideOpen && (
      <div
        className="fixed inset-0 z-[140] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        onClick={() => setInstallGuideOpen(false)}
      >
        <div
          className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#0f172a] p-5 text-white shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <img
                src={workspaceLogo}
                alt="Gyver Workspace"
                className="h-10 w-10 rounded-xl object-cover ring-1 ring-white/20"
              />
              <div>
                <h3 className="text-sm font-extrabold text-white">
                  {isInstalled ? 'ติดตั้ง Gyver Workspace แล้ว' : 'ติดตั้ง Gyver Workspace ลงเครื่อง'}
                </h3>
                <p className="text-[11px] text-slate-400">รองรับทั้ง Windows, Mac, Android และ iPhone</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setInstallGuideOpen(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {isInstalled ? (
            <p className="mt-4 rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-3 text-xs leading-relaxed text-emerald-200">
              ตอนนี้คุณกำลังเปิดใช้งานผ่านแอป Gyver Workspace ที่ติดตั้งบนเครื่องเรียบร้อยแล้วครับ
            </p>
          ) : (
            <div className="mt-4 space-y-2.5 text-xs leading-relaxed text-slate-300">
              <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                <div className="font-bold text-sky-300">คอมพิวเตอร์ (Chrome / Edge)</div>
                <p className="mt-0.5 text-slate-400">
                  กดไอคอนรูปหน้าจอมีลูกศรลงที่มุมขวาของช่อง URL หรือเมนู ⋮ → <span className="text-white">ส่ง บันทึก และแชร์ → ติดตั้ง Gyver Workspace</span>
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                <div className="font-bold text-emerald-300">Android (Chrome)</div>
                <p className="mt-0.5 text-slate-400">
                  กดเมนู ⋮ มุมขวาบน → เลือก <span className="text-white">ติดตั้งแอป (Install app)</span>
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                <div className="font-bold text-amber-300">iPhone / iPad (Safari)</div>
                <p className="mt-0.5 text-slate-400">
                  กดปุ่ม <span className="text-white">แชร์ (สี่เหลี่ยมมีลูกศรขึ้น)</span> ด้านล่าง → เลือก <span className="text-white">เพิ่มไปยังหน้าจอโฮม</span>
                </p>
              </div>
            </div>
          )}

          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => setInstallGuideOpen(false)}
              className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-extrabold text-slate-950 transition hover:bg-sky-400"
            >
              เข้าใจแล้ว
            </button>
          </div>
        </div>
      </div>
    )}
    </>
  )
}
