import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  Clock,
  Cloud,
  Download,
  ExternalLink,
  FileArchive,
  FileCode2,
  FileText,
  FolderOpen,
  Globe,
  HardDrive,
  KeyRound,
  LogOut,
  Package,
  Search,
  Sparkles,
  User,
  X,
} from 'lucide-react'
import {
  downloadAndReassembleFileAsync,
  formatBytes,
  loadPublicDriveAsync,
  resolveDrivePinAsync,
} from '../../lib/scloudStore'

const CATEGORIES = [
  { id: 'all', label: 'ทั้งหมด', icon: FolderOpen, bg: 'from-slate-500 to-slate-700' },
  { id: 'link', label: 'ลิงก์ / เว็บ', icon: Globe, bg: 'from-sky-400 to-cyan-600' },
  { id: 'installer', label: 'ตัวติดตั้ง', icon: Package, bg: 'from-blue-500 to-indigo-600' },
  { id: 'archive', label: 'ไฟล์บีบอัด', icon: FileArchive, bg: 'from-amber-400 to-orange-600' },
  { id: 'script', label: 'สคริปต์', icon: FileCode2, bg: 'from-emerald-400 to-teal-600' },
  { id: 'document', label: 'คู่มือ', icon: FileText, bg: 'from-rose-400 to-pink-600' },
]

function getCategoryMeta(catId) {
  return CATEGORIES.find((c) => c.id === catId) || CATEGORIES[5]
}

export default function PublicDrivePage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const pinParam = (searchParams.get('pin') || '').trim()
  const uidParam = (searchParams.get('u') || '').trim()

  const [pinInput, setPinInput] = useState(pinParam)
  const [resolvedUid, setResolvedUid] = useState('')
  const [owner, setOwner] = useState(null)
  const [files, setFiles] = useState([])
  const [loading, setLoading] = useState(Boolean(pinParam || uidParam))
  const [activeCategory, setActiveCategory] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [downloadingId, setDownloadingId] = useState('')
  const [downloadPct, setDownloadPct] = useState(0)
  const [errorMsg, setErrorMsg] = useState('')
  const [showSwitchPinModal, setShowSwitchPinModal] = useState(false)
  const [switchPinInput, setSwitchPinInput] = useState('')
  const [switchPinError, setSwitchPinError] = useState('')
  const [switchingPin, setSwitchingPin] = useState(false)
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    setPinInput(pinParam)
    if (!pinParam && !uidParam) {
      setResolvedUid('')
      setOwner(null)
      setFiles([])
      setLoading(false)
      setErrorMsg('')
      return
    }
    let active = true
    setLoading(true)
    setErrorMsg('')
    ;(async () => {
      try {
        let targetUid = uidParam
        if (pinParam) {
          targetUid = await resolveDrivePinAsync(pinParam)
          if (!targetUid) {
            if (active) {
              setResolvedUid('')
              setOwner(null)
              setFiles([])
              setErrorMsg(`ไม่พบไดร์รหัส "${pinParam}" กรุณาตรวจสอบรหัส 4 หลักอีกครั้ง`)
            }
            return
          }
        }
        const res = await loadPublicDriveAsync(targetUid)
        if (!active) return
        setResolvedUid(targetUid)
        setOwner(res.owner)
        setFiles(res.files || [])
      } catch (err) {
        if (active) setErrorMsg(err?.message || 'โหลดหน้าไดร์ไม่สำเร็จ')
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [pinParam, uidParam])

  const handlePinSubmit = (e) => {
    e.preventDefault()
    const clean = pinInput.trim()
    if (!clean) return
    setSearchParams({ pin: clean })
  }

  const handleSwitchPinSubmit = async (digitsOverride) => {
    const clean = String(digitsOverride ?? switchPinInput).trim()
    if (clean.length < 4 || switchingPin) return
    setSwitchingPin(true)
    setSwitchPinError('')
    try {
      const targetUid = await resolveDrivePinAsync(clean)
      if (!targetUid) {
        setSwitchPinError(`ไม่พบไดร์รหัส "${clean}" กรุณาลองใหม่`)
        return
      }
      setShowSwitchPinModal(false)
      setSwitchPinInput('')
      setSearchParams({ pin: clean })
    } catch (err) {
      setSwitchPinError(err?.message || 'ตรวจสอบรหัสไม่สำเร็จ')
    } finally {
      setSwitchingPin(false)
    }
  }

  const countsByCategory = useMemo(() => {
    const map = { all: files.length, link: 0, installer: 0, archive: 0, script: 0, document: 0 }
    files.forEach((f) => {
      if (map[f.category] !== undefined) map[f.category] += 1
      else map.document += 1
    })
    return map
  }, [files])

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return files.filter((f) => {
      if (activeCategory !== 'all' && f.category !== activeCategory) return false
      if (!q) return true
      return (
        (f.title || '').toLowerCase().includes(q) ||
        (f.filename || '').toLowerCase().includes(q) ||
        (f.description || '').toLowerCase().includes(q)
      )
    })
  }, [files, activeCategory, searchQuery])

  const handleOpenOrDownload = async (item) => {
    if (!item || downloadingId) return
    if (item.isLink || !item.isMultiPart) {
      if (item.url) window.open(item.url, '_blank', 'noopener,noreferrer')
      return
    }
    setDownloadingId(item.id)
    setDownloadPct(1)
    setErrorMsg('')
    try {
      await downloadAndReassembleFileAsync(item, {
        onProgress: ({ pct }) => setDownloadPct(pct),
      })
    } catch (err) {
      setErrorMsg(err?.message || 'ดาวน์โหลดไฟล์ไม่สำเร็จ กรุณาลองอีกครั้ง')
    } finally {
      setDownloadingId('')
    }
  }

  const timeText = now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })
  const dateText = now.toLocaleDateString('th-TH', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

  if (!loading && !resolvedUid) {
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#F7F5F0] via-[#EFECE4] to-[#E6F0EA] px-4 py-10 text-[#1C1917]">
        {/* Decorative soft orbs */}
        <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-[#1B4332]/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 -right-24 h-96 w-96 rounded-full bg-[#D97706]/10 blur-3xl" />

        <div className="relative z-10 w-full max-w-md space-y-6">
          {/* Live Clock & Date */}
          <div className="text-center">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#D6D0C4] bg-[#FFFDF9]/90 px-3.5 py-1 text-[11px] font-bold text-[#57534E] shadow-xs">
              <Clock className="h-3.5 w-3.5 text-[#1B4332]" />
              <span>{dateText}</span>
              <span>•</span>
              <span className="font-mono font-extrabold text-[#1B4332]">{timeText} น.</span>
            </div>
          </div>

          {/* Main Portal Card */}
          <form
            onSubmit={handlePinSubmit}
            className="overflow-hidden rounded-3xl border border-[#D6D0C4] bg-[#FFFDF9] shadow-[0_24px_60px_rgba(27,67,50,0.12)]"
          >
            {/* Forest Ink Hero Top */}
            <div className="relative bg-gradient-to-br from-[#1B4332] via-[#173B2C] to-[#112A20] px-6 py-7 text-center text-[#FFFDF9]">
              <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl border border-white/20 bg-white/10 shadow-lg backdrop-blur-xs">
                <Cloud className="h-8 w-8 text-[#D8F3DC]" />
              </div>
              <div className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-0.5 text-[10px] font-bold tracking-wider text-[#B7E4C7]">
                <Sparkles className="h-3 w-3" />
                S-CLOUD PORTAL
              </div>
              <h1 className="mt-2 text-2xl font-extrabold tracking-tight">ศูนย์รวมเว็บและไฟล์</h1>
              <p className="mt-1 text-xs text-[#D8F3DC]/80">
                กรอกรหัสไดร์ 4 หลัก เพื่อเปิดดูเว็บและไฟล์ของเจ้าของห้อง
              </p>
            </div>

            {/* PIN Input Body */}
            <div className="space-y-4 p-6">
              <div>
                <label className="mb-2 flex items-center justify-center gap-1.5 text-xs font-extrabold text-[#57534E]">
                  <KeyRound className="h-3.5 w-3.5 text-[#1B4332]" />
                  กรอกรหัสไดร์ 4 หลัก (DRIVE PIN)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoFocus
                  maxLength={4}
                  value={pinInput}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 4)
                    setPinInput(digits)
                    if (digits.length === 4) {
                      setSearchParams({ pin: digits })
                    }
                  }}
                  placeholder="• • • •"
                  className="w-full rounded-2xl border-2 border-[#D6D0C4] bg-[#F7F5F0] py-4 text-center font-mono text-4xl font-black tracking-[0.45em] text-[#1B4332] outline-none transition focus:border-[#1B4332] focus:bg-white"
                />
              </div>

              {errorMsg && (
                <div className="rounded-xl border border-[#EAB8B8] bg-[#FEE2E2] px-3.5 py-2.5 text-center text-xs font-bold text-[#991B1B]">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={pinInput.trim().length < 4}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1B4332] py-3.5 text-sm font-extrabold text-[#FFFDF9] shadow-sm transition hover:bg-[#143326] disabled:opacity-45"
              >
                <span>เปิดหน้าไดร์</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </form>

          <p className="text-center text-[11px] font-semibold text-[#78716C]">
            Gyver Workspace • พิมพ์ครบ 4 หลักระบบจะเปิดหน้าไดร์ให้อัตโนมัติ
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#F7F5F0] px-4 py-6 text-[#1C1917] sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Owner Header Banner */}
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-5 shadow-xs">
          <div className="flex items-center gap-3.5">
            {owner?.avatar ? (
              <img
                src={owner.avatar}
                alt={owner.name}
                className="h-14 w-14 rounded-2xl border-2 border-[#1B4332] object-cover shadow-xs"
              />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#1B4332] text-[#FFFDF9] shadow-xs">
                <Cloud className="h-7 w-7" />
              </div>
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-extrabold text-[#1C1917] sm:text-xl">
                  {owner ? `ไดร์ของ ${owner.name}` : 'S-Cloud ไดร์สาธารณะ'}
                </h1>
                {owner?.username && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#C6DDD0] bg-[#E6F0EA] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#1B4332]">
                    <User className="h-3 w-3" />@{owner.username}
                  </span>
                )}
                {pinParam && (
                  <span className="rounded-full border border-[#D6D0C4] bg-[#F7F5F0] px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-[#57534E]">
                    PIN {pinParam}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPinInput('')
                    setSearchParams({})
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-[#EAB8B8] bg-[#FEE2E2]/70 px-2.5 py-0.5 text-[11px] font-extrabold text-[#991B1B] transition hover:bg-[#FEE2E2]"
                  title="ออกจากไดร์นี้กลับไปหน้ากรอกรหัส"
                >
                  <LogOut className="h-3 w-3" />
                  Logout
                </button>
              </div>
              <p className="mt-0.5 text-xs text-[#78716C]">
                คลิกที่ไอคอนเพื่อเปิดเว็บหรือดาวน์โหลดไฟล์ได้ทันที ({files.length} รายการ)
              </p>
            </div>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="relative flex-1 sm:w-60 sm:flex-none">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78716C]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาเว็บหรือไฟล์..."
                className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] py-2 pl-9 pr-3 text-xs font-semibold outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setSwitchPinInput('')
                setSwitchPinError('')
                setShowSwitchPinModal(true)
              }}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold text-[#1B4332] transition hover:border-[#1B4332] hover:bg-[#E6F0EA]"
              title="กรอกรหัสไดร์ 4 หลักใหม่"
            >
              <KeyRound className="h-3.5 w-3.5" />
              เปลี่ยนรหัส
            </button>
          </div>
        </header>

        {/* Category Filter Tabs */}
        {files.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#EFECE4] p-1">
            {CATEGORIES.filter((c) => c.id === 'all' || (countsByCategory[c.id] || 0) > 0).map((cat) => {
              const Icon = cat.icon
              const active = activeCategory === cat.id
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-extrabold transition ${
                    active
                      ? 'bg-[#1B4332] text-[#FFFDF9] shadow-xs'
                      : 'text-[#57534E] hover:text-[#1C1917]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {cat.label} ({countsByCategory[cat.id] || 0})
                </button>
              )
            })}
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-[#EAB8B8] bg-[#FEE2E2] px-4 py-3 text-xs font-bold text-[#991B1B]">
            {errorMsg}
          </div>
        )}

        {/* Public App Icons Grid */}
        {loading ? (
          <div className="rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] py-16 text-center text-xs font-bold text-[#78716C]">
            กำลังโหลดรายการ...
          </div>
        ) : filteredFiles.length === 0 ? (
          <div className="rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-12 text-center shadow-xs">
            <HardDrive className="mx-auto mb-3 h-10 w-10 text-[#A8A29E]" />
            <div className="text-sm font-extrabold text-[#1C1917]">
              ยังไม่มีไฟล์หรือเว็บที่เปิดแสดงในหน้านี้
            </div>
            <p className="mt-1 text-xs text-[#78716C]">
              เจ้าของไดร์สามารถเปิดสวิตช์ "แสดงในหน้าไดร์" ในหน้า S-Cloud เพื่อให้รายการโผล่ตรงนี้ได้ทันที
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5 shadow-xs sm:p-6">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {filteredFiles.map((item) => {
                const cat = getCategoryMeta(item.category)
                const CatIcon = cat.icon
                const isBusy = downloadingId === item.id

                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={Boolean(downloadingId)}
                    onClick={() => handleOpenOrDownload(item)}
                    title={item.description || item.filename}
                    className="group relative flex flex-col items-center gap-2.5 rounded-2xl border border-transparent p-3.5 text-center transition hover:border-[#D6D0C4] hover:bg-[#F7F5F0] disabled:opacity-70"
                  >
                    {item.version && (
                      <span className="absolute right-2.5 top-2.5 z-10 rounded-full bg-[#1C1917]/80 px-1.5 py-0.5 font-mono text-[9px] font-extrabold text-white shadow">
                        v{item.version}
                      </span>
                    )}

                    <div
                      className={`relative flex h-20 w-20 items-center justify-center rounded-2xl bg-gradient-to-br ${cat.bg} shadow-[inset_0_2px_4px_rgba(255,255,255,0.38),0_10px_20px_rgba(0,0,0,0.18)] transition-transform duration-150 group-hover:-translate-y-1 group-hover:scale-105`}
                    >
                      {item.isLink && item.faviconUrl ? (
                        <img
                          src={item.faviconUrl}
                          alt={item.title}
                          className="h-11 w-11 rounded-xl bg-white/95 p-1 object-contain shadow"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none'
                          }}
                        />
                      ) : (
                        <CatIcon className="h-9 w-9 text-white drop-shadow" />
                      )}

                      <span className="absolute -bottom-1.5 -right-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-[#D6D0C4] bg-white text-[#1B4332] shadow">
                        {item.isLink ? (
                          <ExternalLink className="h-3 w-3" />
                        ) : (
                          <Download className="h-3 w-3" />
                        )}
                      </span>
                    </div>

                    <div className="w-full min-w-0">
                      <div className="line-clamp-2 text-xs font-extrabold leading-snug text-[#1C1917]">
                        {item.title}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[10px] font-semibold text-[#78716C]">
                        {isBusy
                          ? `กำลังโหลด ${downloadPct}%...`
                          : item.bytes > 0
                          ? formatBytes(item.bytes)
                          : item.isLink
                          ? item.filename
                          : cat.label}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* Switch Drive PIN Popup Modal */}
      {showSwitchPinModal && (
        <div
          onClick={() => !switchingPin && setShowSwitchPinModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault()
              handleSwitchPinSubmit()
            }}
            className="w-full max-w-xs space-y-4 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 text-center text-[#1C1917] shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#1B4332]">
                <KeyRound className="h-4 w-4" />
                เปลี่ยนรหัสไดร์ (4 หลัก)
              </h3>
              <button
                type="button"
                disabled={switchingPin}
                onClick={() => setShowSwitchPinModal(false)}
                className="rounded-lg p-1 text-[#78716C] hover:bg-[#EFECE4] hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <input
              type="text"
              inputMode="numeric"
              autoFocus
              maxLength={4}
              value={switchPinInput}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, 4)
                setSwitchPinInput(digits)
                setSwitchPinError('')
                if (digits.length === 4) {
                  handleSwitchPinSubmit(digits)
                }
              }}
              placeholder="• • • •"
              className="w-full rounded-xl border-2 border-[#D6D0C4] bg-[#F7F5F0] py-3 text-center font-mono text-3xl font-black tracking-[0.4em] text-[#1B4332] outline-none focus:border-[#1B4332] focus:bg-white"
            />

            {switchPinError && (
              <div className="rounded-xl border border-[#EAB8B8] bg-[#FEE2E2] px-3 py-2 text-xs font-bold text-[#991B1B]">
                {switchPinError}
              </div>
            )}

            <button
              type="submit"
              disabled={switchingPin || switchPinInput.trim().length < 4}
              className="w-full rounded-xl bg-[#1B4332] py-2.5 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-45"
            >
              {switchingPin ? 'กำลังตรวจสอบ...' : 'เปิดหน้าไดร์'}
            </button>
          </form>
        </div>
      )}
    </div>
  )
}
