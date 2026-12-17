import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Camera,
  CheckCircle2,
  Cloud,
  CloudUpload,
  Download,
  ExternalLink,
  FileArchive,
  FileCode2,
  FileText,
  FolderOpen,
  Globe,
  HardDrive,
  Inbox,
  KeyRound,
  Link2,
  LogOut,
  Package,
  Search,
  Send,
  User,
  Video,
  X,
} from 'lucide-react'
import {
  captureScreenToWebPBlobAsync,
  compressImageToWebPBlobAsync,
  downloadAndReassembleFileAsync,
  formatBytes,
  loadPublicDriveAsync,
  resolveDrivePinAsync,
  submitDropboxWorkAsync,
  uploadDropboxSubmissionMediaAsync,
} from '../../lib/scloudStore'
import sCloudLogo from '../../assets/s-cloud-logo.png'

const CATEGORIES = [
  { id: 'all', label: 'ทั้งหมด', icon: FolderOpen, bg: 'from-slate-500 to-slate-700' },
  { id: 'dropbox', label: 'ส่งงาน', icon: Inbox, bg: 'from-teal-500 to-emerald-600' },
  { id: 'link', label: 'ลิงก์ / เว็บ', icon: Globe, bg: 'from-sky-400 to-cyan-600' },
  { id: 'installer', label: 'ตัวติดตั้ง', icon: Package, bg: 'from-blue-500 to-indigo-600' },
  { id: 'archive', label: 'ไฟล์บีบอัด', icon: FileArchive, bg: 'from-amber-400 to-orange-600' },
  { id: 'script', label: 'สคริปต์', icon: FileCode2, bg: 'from-emerald-400 to-teal-600' },
  { id: 'document', label: 'คู่มือ', icon: FileText, bg: 'from-rose-400 to-pink-600' },
]

const STUDENT_LAST_INFO_KEY = 'gyver_dropbox_student_info'

function getCategoryMeta(catId) {
  return CATEGORIES.find((c) => c.id === catId) || CATEGORIES[5]
}

export default function PublicDrivePage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [pinParam, uidParam] = [
    (searchParams.get('pin') || '').trim(),
    (searchParams.get('u') || '').trim(),
  ]

  const [resolvedUid, setResolvedUid] = useState('')
  const [owner, setOwner] = useState(null)

  useEffect(() => {
    const prev = document.title
    document.title = 'S-Cloud'
    return () => {
      document.title = prev
    }
  }, [])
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

  // Submit Work Modal (ส่งงานจากเครื่องลูก)
  const mediaInputRef = useRef(null)
  const [submitFolder, setSubmitFolder] = useState(null)
  const [stuName, setStuName] = useState(() => {
    try { return JSON.parse(localStorage.getItem(STUDENT_LAST_INFO_KEY) || '{}').name || '' } catch { return '' }
  })
  const [stuClass, setStuClass] = useState(() => {
    try { return JSON.parse(localStorage.getItem(STUDENT_LAST_INFO_KEY) || '{}').classLevel || '' } catch { return '' }
  })
  const [stuNo, setStuNo] = useState(() => {
    try { return JSON.parse(localStorage.getItem(STUDENT_LAST_INFO_KEY) || '{}').no || '' } catch { return '' }
  })
  const [stuNote, setStuNote] = useState('')
  const [workBlob, setWorkBlob] = useState(null)
  const [workName, setWorkName] = useState('')
  const [workKind, setWorkKind] = useState('image') // 'image' | 'video' | 'file'
  const [workPreviewUrl, setWorkPreviewUrl] = useState('')
  const [workLinkUrl, setWorkLinkUrl] = useState('')
  const [submittingWork, setSubmittingWork] = useState(false)
  const [submitPct, setSubmitPct] = useState(0)
  const [submitError, setSubmitError] = useState('')
  const [submitSuccess, setSubmitSuccess] = useState(false)

  useEffect(() => {
    const prevTitle = document.title
    document.title = owner ? `S-Cloud • ${owner.name}` : 'S-Cloud'
    let link = document.querySelector("link[rel~='icon']")
    const prevHref = link?.getAttribute('href') || ''
    if (!link) {
      link = document.createElement('link')
      link.rel = 'icon'
      document.head.appendChild(link)
    }
    link.href = sCloudLogo
    return () => {
      document.title = prevTitle
      if (link && prevHref) link.setAttribute('href', prevHref)
    }
  }, [owner])

  useEffect(() => {
    if (!pinParam && !uidParam) {
      setResolvedUid('')
      setOwner(null)
      setFiles([])
      setLoading(false)
      setErrorMsg('')
      setSwitchPinInput('')
      setSwitchPinError('')
      setShowSwitchPinModal(false)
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
              setSwitchPinError(`ไม่พบไดร์รหัส "${pinParam}" กรุณาตรวจสอบรหัส 4 หลักอีกครั้ง`)
              setShowSwitchPinModal(true)
            }
            return
          }
        }
        const res = await loadPublicDriveAsync(targetUid)
        if (!active) return
        setResolvedUid(targetUid)
        setOwner(res.owner)
        setFiles(res.files || [])
        setShowSwitchPinModal(false)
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
    const map = { all: 0, dropbox: 0, link: 0, installer: 0, archive: 0, script: 0, document: 0 }
    files.forEach((f) => {
      if (f.isDropbox || f.category === 'dropbox') {
        map.dropbox += 1
        return
      }
      map.all += 1
      if (map[f.category] !== undefined) map[f.category] += 1
      else map.document += 1
    })
    return map
  }, [files])

  // รองรับกด Ctrl+V วางภาพแคปหน้าจอได้ทันทีเมื่อเปิดหน้าต่างส่งงาน
  useEffect(() => {
    if (!submitFolder) return
    const onPaste = async (e) => {
      const items = e.clipboardData?.items
      if (!items) return
      for (const it of items) {
        if (it.type?.startsWith('image/')) {
          const blob = it.getAsFile()
          if (blob) {
            e.preventDefault()
            await attachWorkFile(blob, `screenshot-${Date.now()}.webp`)
            break
          }
        }
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [submitFolder])

  const clearAttachedWork = () => {
    if (workPreviewUrl) URL.revokeObjectURL(workPreviewUrl)
    setWorkBlob(null)
    setWorkName('')
    setWorkPreviewUrl('')
    setWorkKind('image')
  }

  const openSubmitModal = (folderItem) => {
    clearAttachedWork()
    setWorkLinkUrl('')
    setStuNote('')
    setSubmitError('')
    setSubmitSuccess(false)
    setSubmitPct(0)
    setSubmitFolder(folderItem)
  }

  const attachWorkFile = async (fileOrBlob, fallbackName = 'work') => {
    if (!fileOrBlob) return
    setSubmitError('')
    setSubmitSuccess(false)
    const rawName = fileOrBlob.name || fallbackName
    const isImg = fileOrBlob.type?.startsWith('image/') || /\.(png|jpe?g|bmp|webp|gif)$/i.test(rawName)
    const isVid = fileOrBlob.type?.startsWith('video/') || /\.(mp4|webm|mov|mkv|avi)$/i.test(rawName)
    try {
      if (isImg) {
        // แปลงรูปเป็น WebP ประหยัดพื้นที่ทันทีตั้งแต่ตอนแนบ
        const webpBlob = await compressImageToWebPBlobAsync(fileOrBlob, { maxWidth: 1440, quality: 0.78 })
        if (workPreviewUrl) URL.revokeObjectURL(workPreviewUrl)
        setWorkBlob(webpBlob)
        setWorkName(`${rawName.replace(/\.[^/.]+$/, '') || 'screenshot'}.webp`)
        setWorkKind('image')
        setWorkPreviewUrl(URL.createObjectURL(webpBlob))
      } else if (isVid) {
        if (workPreviewUrl) URL.revokeObjectURL(workPreviewUrl)
        setWorkBlob(fileOrBlob)
        setWorkName(rawName)
        setWorkKind('video')
        setWorkPreviewUrl(URL.createObjectURL(fileOrBlob))
      } else {
        // ไฟล์ทั่วไปทุกชนิด (PDF, Word, ZIP, โปรเจกต์ ฯลฯ)
        if (workPreviewUrl) URL.revokeObjectURL(workPreviewUrl)
        setWorkBlob(fileOrBlob)
        setWorkName(rawName)
        setWorkKind('file')
        setWorkPreviewUrl('file-attached')
      }
    } catch (err) {
      setSubmitError(err?.message || 'ไม่สามารถอ่านไฟล์นี้ได้')
    }
  }

  const handleCaptureScreen = async () => {
    setSubmitError('')
    setSubmitSuccess(false)
    try {
      const webpBlob = await captureScreenToWebPBlobAsync({ maxWidth: 1440, quality: 0.78 })
      if (workPreviewUrl) URL.revokeObjectURL(workPreviewUrl)
      setWorkBlob(webpBlob)
      setWorkName(`screen-${Date.now()}.webp`)
      setWorkKind('image')
      setWorkPreviewUrl(URL.createObjectURL(webpBlob))
    } catch (err) {
      if (err?.name !== 'AbortError' && err?.name !== 'NotAllowedError') {
        setSubmitError(err?.message || 'แคปหน้าจอไม่สำเร็จ')
      }
    }
  }

  const handleSubmitWork = async (e) => {
    e.preventDefault()
    const cleanLink = workLinkUrl.trim()
    if (!submitFolder || (!workBlob && !cleanLink) || !stuName.trim() || submittingWork) return
    setSubmittingWork(true)
    setSubmitError('')
    setSubmitPct(5)
    try {
      try {
        localStorage.setItem(
          STUDENT_LAST_INFO_KEY,
          JSON.stringify({ name: stuName.trim(), classLevel: stuClass.trim(), no: stuNo.trim() })
        )
      } catch {
        // ignore
      }

      if (!workBlob && cleanLink) {
        const normalizedUrl = /^https?:\/\//i.test(cleanLink) ? cleanLink : `https://${cleanLink}`
        let domain = normalizedUrl
        try {
          domain = new URL(normalizedUrl).hostname.replace(/^www\./i, '')
        } catch {
          // keep raw
        }
        await submitDropboxWorkAsync(submitFolder.id, {
          studentName: stuName.trim(),
          classLevel: stuClass.trim(),
          studentNo: stuNo.trim(),
          note: stuNote.trim(),
          url: normalizedUrl,
          filename: domain,
          mediaType: 'link',
          isMultiPart: false,
          parts: [],
          bytes: 0,
        })
        setSubmitSuccess(true)
        setWorkLinkUrl('')
        setStuNote('')
        return
      }

      const uploaded = await uploadDropboxSubmissionMediaAsync(workBlob, {
        folder: `${submitFolder.folder || 's-cloud/dropbox'}/${submitFolder.id}`,
        filename: workName || (workKind === 'video' ? 'video.mp4' : 'screenshot.webp'),
        mediaKind: workKind,
        onProgress: setSubmitPct,
      })

      await submitDropboxWorkAsync(submitFolder.id, {
        studentName: stuName.trim(),
        classLevel: stuClass.trim(),
        studentNo: stuNo.trim(),
        note: stuNote.trim(),
        url: uploaded.url,
        filename: uploaded.filename,
        mediaType: uploaded.mediaType,
        isMultiPart: uploaded.isMultiPart,
        parts: uploaded.parts,
        bytes: uploaded.bytes,
      })

      setSubmitSuccess(true)
      clearAttachedWork()
      setWorkLinkUrl('')
      setStuNote('')
    } catch (err) {
      setSubmitError(err?.message || 'ส่งงานไม่สำเร็จ กรุณาลองอีกครั้ง')
    } finally {
      setSubmittingWork(false)
    }
  }

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return files.filter((f) => {
      const isDbx = Boolean(f.isDropbox || f.category === 'dropbox')
      if (activeCategory === 'dropbox') {
        if (!isDbx) return false
      } else {
        if (isDbx) return false
        if (activeCategory !== 'all' && f.category !== activeCategory) return false
      }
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
    if (item.isDropbox) {
      openSubmitModal(item)
      return
    }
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

  return (
    <div className="min-h-screen bg-[#F7F5F0] px-4 py-6 text-[#1C1917] sm:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Owner Header Banner */}
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-5 shadow-xs">
          <div className="flex items-center gap-3.5">
            {resolvedUid && owner?.avatar ? (
              <img
                src={owner.avatar}
                alt={owner.name}
                className="h-14 w-14 rounded-2xl border-2 border-[#1B4332] object-cover shadow-xs"
              />
            ) : (
              <img
                src={sCloudLogo}
                alt="S-Cloud"
                className="h-14 w-14 rounded-2xl object-cover shadow-xs"
              />
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-extrabold text-[#1C1917] sm:text-xl">
                  {resolvedUid && owner ? `ไดร์ของ ${owner.name}` : 'S-Cloud ไดร์สาธารณะ'}
                </h1>
                {resolvedUid && owner?.username && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#C6DDD0] bg-[#E6F0EA] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#1B4332]">
                    <User className="h-3 w-3" />@{owner.username}
                  </span>
                )}
                {resolvedUid && pinParam && (
                  <span className="rounded-full border border-[#D6D0C4] bg-[#F7F5F0] px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-[#57534E]">
                    PIN {pinParam}
                  </span>
                )}
                {resolvedUid && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchParams({})
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-[#EAB8B8] bg-[#FEE2E2]/70 px-2.5 py-0.5 text-[11px] font-extrabold text-[#991B1B] transition hover:bg-[#FEE2E2]"
                    title="ออกจากไดร์นี้กลับไปรอกรอกรหัส"
                  >
                    <LogOut className="h-3 w-3" />
                    Logout
                  </button>
                )}
              </div>
              <p className="mt-0.5 text-xs text-[#78716C]">
                {resolvedUid
                  ? `คลิกที่ไอคอนเพื่อเปิดเว็บหรือดาวน์โหลดไฟล์ได้ทันที (${files.length} รายการ)`
                  : 'กรุณากรอกรหัสไดร์ 4 หลักเพื่อดูเว็บและไฟล์'}
              </p>
            </div>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {resolvedUid && (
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
            )}
            <button
              type="button"
              onClick={() => {
                setSwitchPinInput('')
                setSwitchPinError('')
                setShowSwitchPinModal(true)
              }}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold text-[#1B4332] transition hover:border-[#1B4332] hover:bg-[#E6F0EA]"
              title="กรอกรหัสไดร์ 4 หลัก"
            >
              <KeyRound className="h-3.5 w-3.5" />
              {resolvedUid ? 'เปลี่ยนรหัส' : 'กรอกรหัส'}
            </button>
          </div>
        </header>

        {/* Category Filter Tabs + Separate ส่งงาน Button */}
        {files.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#EFECE4] p-1">
              {CATEGORIES.filter((c) => c.id !== 'dropbox' && (c.id === 'all' || (countsByCategory[c.id] || 0) > 0)).map((cat) => {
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

            {countsByCategory.dropbox > 0 && (
              <button
                type="button"
                onClick={() => setActiveCategory('dropbox')}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-extrabold transition ${
                  activeCategory === 'dropbox'
                    ? 'border-[#0F766E] bg-[#0F766E] text-white shadow-xs'
                    : 'border-[#0F766E]/40 bg-[#CCFBF1]/60 text-[#0F766E] hover:border-[#0F766E] hover:bg-[#CCFBF1]'
                }`}
              >
                <Inbox className="h-3.5 w-3.5" />
                ส่งงาน ({countsByCategory.dropbox})
              </button>
            )}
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
        ) : !resolvedUid ? (
          <div className="rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-12 text-center shadow-xs">
            <KeyRound className="mx-auto mb-3 h-10 w-10 text-[#1B4332]" />
            <div className="text-sm font-extrabold text-[#1C1917]">
              กรุณากรอกรหัสไดร์ 4 หลักเพื่อเข้าใช้งาน
            </div>
            <p className="mt-1 text-xs text-[#78716C]">
              ใส่รหัส 4 หลักของเจ้าของไดร์เพื่อเปิดดูเว็บและไฟล์ที่เปิดแสดงไว้
            </p>
            <button
              type="button"
              onClick={() => {
                setSwitchPinInput('')
                setSwitchPinError('')
                setShowSwitchPinModal(true)
              }}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-5 py-2.5 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326]"
            >
              <KeyRound className="h-3.5 w-3.5" />
              กรอกรหัส 4 หลัก
            </button>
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
                        {item.isDropbox ? (
                          <Send className="h-3 w-3" />
                        ) : item.isLink ? (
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
                        {item.isDropbox
                          ? 'คลิกเพื่อส่งงาน'
                          : isBusy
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

      {/* Student Submit Work Popup Modal */}
      {submitFolder && (
        <div
          onClick={() => !submittingWork && setSubmitFolder(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmitWork}
            className="max-h-[92vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 text-[#1C1917] shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2 border-b border-[#EFECE4] pb-3">
              <div>
                <h3 className="flex items-center gap-1.5 text-base font-extrabold text-[#1B4332]">
                  <Send className="h-4 w-4" />
                  ส่งงาน: {submitFolder.title}
                </h3>
                {submitFolder.description && (
                  <p className="mt-0.5 text-xs text-[#78716C]">{submitFolder.description}</p>
                )}
              </div>
              <button
                type="button"
                disabled={submittingWork}
                onClick={() => setSubmitFolder(null)}
                className="rounded-lg p-1 text-[#78716C] hover:bg-[#EFECE4]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {submitSuccess ? (
              <div className="space-y-4 py-6 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E6F0EA] text-[#1B4332]">
                  <CheckCircle2 className="h-8 w-8" />
                </div>
                <div>
                  <div className="text-base font-extrabold text-[#1B4332]">ส่งงานเรียบร้อยแล้ว!</div>
                  <p className="mt-1 text-xs text-[#78716C]">
                    {stuName} • ชั้น {stuClass} เลขที่ {stuNo}
                  </p>
                </div>
                <div className="flex justify-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setSubmitSuccess(false)}
                    className="rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-4 py-2 text-xs font-bold text-[#1C1917]"
                  >
                    ส่งงานเพิ่มอีกชิ้น
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubmitFolder(null)}
                    className="rounded-xl bg-[#1B4332] px-5 py-2 text-xs font-extrabold text-[#FFFDF9]"
                  >
                    ปิดหน้าต่าง
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* ชื่อ ชั้น เลขที่ */}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                  <div className="sm:col-span-6">
                    <label className="mb-1 block text-xs font-bold text-[#57534E]">ชื่อ-นามสกุล *</label>
                    <input
                      type="text"
                      required
                      value={stuName}
                      onChange={(e) => setStuName(e.target.value)}
                      placeholder="เช่น ด.ช. ต้นกล้า ใจดี"
                      className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold outline-none focus:border-[#1B4332] focus:bg-white"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-xs font-bold text-[#57534E]">ชั้น *</label>
                    <input
                      type="text"
                      required
                      value={stuClass}
                      onChange={(e) => setStuClass(e.target.value)}
                      placeholder="ม.1/1"
                      className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold outline-none focus:border-[#1B4332] focus:bg-white"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-xs font-bold text-[#57534E]">เลขที่ *</label>
                    <input
                      type="text"
                      required
                      inputMode="numeric"
                      value={stuNo}
                      onChange={(e) => setStuNo(e.target.value)}
                      placeholder="12"
                      className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-center font-mono text-xs font-bold outline-none focus:border-[#1B4332] focus:bg-white"
                    />
                  </div>
                </div>

                {/* แนบงาน: แคปหน้าจอ / วาง Ctrl+V / เลือกรูปหรือวิดีโอ */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={submittingWork}
                      onClick={handleCaptureScreen}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1B4332] px-3 py-2.5 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-50"
                    >
                      <Camera className="h-4 w-4" />
                      แคปหน้าจอทันที
                    </button>
                    <button
                      type="button"
                      disabled={submittingWork}
                      onClick={() => mediaInputRef.current?.click()}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#1B4332] bg-[#FFFDF9] px-3 py-2.5 text-xs font-extrabold text-[#1B4332] hover:bg-[#E6F0EA] disabled:opacity-50"
                    >
                      <CloudUpload className="h-4 w-4" />
                      เลือกรูป / วิดีโอ / ไฟล์
                    </button>
                    <input
                      ref={mediaInputRef}
                      type="file"
                      onChange={(e) => attachWorkFile(e.target.files?.[0])}
                      className="hidden"
                    />
                  </div>

                  {workPreviewUrl ? (
                    <div className="relative overflow-hidden rounded-2xl border border-[#C6DDD0] bg-[#1C1917]">
                      {workKind === 'video' ? (
                        <video src={workPreviewUrl} controls className="max-h-56 w-full object-contain" />
                      ) : workKind === 'file' ? (
                        <div className="flex flex-col items-center justify-center bg-[#E6F0EA]/60 py-7 text-center">
                          <FileText className="mb-2 h-10 w-10 text-[#1B4332]" />
                          <div className="max-w-[90%] truncate text-xs font-extrabold text-[#1C1917]">
                            {workName}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] font-bold text-[#1B4332]">
                            {formatBytes(workBlob?.size || 0)}
                          </div>
                        </div>
                      ) : (
                        <img src={workPreviewUrl} alt="Preview" className="max-h-56 w-full object-contain" />
                      )}
                      <div className="flex items-center justify-between bg-[#F7F5F0] px-3 py-1.5 text-[11px]">
                        <span className="inline-flex max-w-[75%] items-center gap-1 truncate font-mono font-bold text-[#1B4332]">
                          {workKind === 'video' && <Video className="h-3.5 w-3.5 shrink-0" />}
                          {workKind === 'file' && <FileText className="h-3.5 w-3.5 shrink-0" />}
                          <span className="truncate">{workName}</span> • {formatBytes(workBlob?.size || 0)}
                        </span>
                        <button
                          type="button"
                          onClick={clearAttachedWork}
                          className="shrink-0 font-bold text-[#991B1B] hover:underline"
                        >
                          เปลี่ยนไฟล์
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      onClick={() => !submittingWork && mediaInputRef.current?.click()}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault()
                        attachWorkFile(e.dataTransfer?.files?.[0])
                      }}
                      className="cursor-pointer rounded-2xl border-2 border-dashed border-[#C6DDD0] bg-[#F7F5F0] p-5 text-center transition hover:border-[#1B4332]"
                    >
                      <div className="text-xs font-extrabold text-[#1C1917]">
                        กด "แคปหน้าจอทันที", กด Ctrl+V วางรูป, หรือลากรูป/วิดีโอ/ไฟล์มาวาง
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#78716C]">
                        รองรับภาพแคป, วิดีโอ, .exe, .zip, PDF, Word และไฟล์งานทุกชนิด
                      </div>
                    </div>
                  )}

                  {/* หรือวางลิงก์ส่งงาน (Canva / Google Drive / เว็บผลงาน) */}
                  <div>
                    <label className="mb-1 flex items-center gap-1 text-xs font-bold text-[#57534E]">
                      <Link2 className="h-3.5 w-3.5 text-[#1B4332]" />
                      หรือวางลิงก์ส่งงาน (เว็บ / Canva / Google Drive / YouTube)
                    </label>
                    <input
                      type="text"
                      value={workLinkUrl}
                      onChange={(e) => {
                        setWorkLinkUrl(e.target.value)
                        if (e.target.value.trim()) clearAttachedWork()
                      }}
                      placeholder="https://... (วางลิงก์แทนการแนบไฟล์ได้เลย)"
                      className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 font-mono text-xs outline-none focus:border-[#1B4332] focus:bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-[#57534E]">หมายเหตุเพิ่มเติม (ไม่บังคับ)</label>
                  <input
                    type="text"
                    value={stuNote}
                    onChange={(e) => setStuNote(e.target.value)}
                    placeholder="เช่น ส่งงานชิ้นที่ 1 ครับ"
                    className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
                  />
                </div>

                {submittingWork && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-bold text-[#1B4332]">
                      <span>กำลังส่งงาน...</span>
                      <span className="font-mono">{submitPct}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#EFECE4]">
                      <div
                        className="h-full rounded-full bg-[#1B4332] transition-all"
                        style={{ width: `${submitPct}%` }}
                      />
                    </div>
                  </div>
                )}

                {submitError && (
                  <div className="rounded-xl border border-[#EAB8B8] bg-[#FEE2E2] px-3 py-2 text-xs font-bold text-[#991B1B]">
                    {submitError}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={submittingWork}
                    onClick={() => setSubmitFolder(null)}
                    className="rounded-xl border border-[#D6D0C4] px-4 py-2 text-xs font-bold text-[#57534E]"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={submittingWork || (!workBlob && !workLinkUrl.trim()) || !stuName.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-5 py-2 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {submittingWork ? `กำลังส่ง ${submitPct}%...` : 'ส่งงาน'}
                  </button>
                </div>
              </>
            )}
          </form>
        </div>
      )}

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
                {resolvedUid ? 'เปลี่ยนรหัสไดร์ (4 หลัก)' : 'กรอกรหัสไดร์ (4 หลัก)'}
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
