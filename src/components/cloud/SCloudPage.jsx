import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Check,
  Cloud,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  FileCode2,
  FileText,
  FolderOpen,
  HardDrive,
  Package,
  QrCode,
  RefreshCw,
  Search,
  Settings2,
  Trash2,
  User,
  X,
  Zap,
} from 'lucide-react'
import {
  DEFAULT_CLOUDINARY_CONFIG,
  detectFileCategory,
  formatBytes,
  getLocalCloudinaryConfig,
  getUserFolderSlug,
  loadCloudinaryConfigAsync,
  loadUserCloudFilesAsync,
  saveCloudinaryConfigAsync,
  saveUserCloudFilesAsync,
  uploadFileToCloudinaryAsync,
} from '../../lib/scloudStore'

const CATEGORIES = [
  { id: 'all', label: 'ทั้งหมด', icon: FolderOpen },
  { id: 'installer', label: 'ตัวติดตั้ง', icon: Package },
  { id: 'archive', label: 'ไฟล์บีบอัด', icon: FileArchive },
  { id: 'script', label: 'สคริปต์', icon: FileCode2 },
  { id: 'document', label: 'คู่มือ', icon: FileText },
]

function getCategoryMeta(catId) {
  return CATEGORIES.find((c) => c.id === catId) || CATEGORIES[4]
}

export default function SCloudPage({ currentUser, onBackToBoard, onToast }) {
  const fileInputRef = useRef(null)
  const userId = currentUser?.id || ''
  const userSlug = useMemo(() => getUserFolderSlug(currentUser), [currentUser])

  const [cloudinaryCfg, setCloudinaryCfg] = useState(() => getLocalCloudinaryConfig())
  const [files, setFiles] = useState([])
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [activeCategory, setActiveCategory] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedId, setSelectedId] = useState('')

  // Modals
  const [showSettingsModal, setShowSettingsModal] = useState(false)
  const [draftCloudName, setDraftCloudName] = useState('')
  const [draftPreset, setDraftPreset] = useState('')
  const [draftBaseFolder, setDraftBaseFolder] = useState('s-cloud')
  const [savingCfg, setSavingCfg] = useState(false)

  const [showUploadModal, setShowUploadModal] = useState(false)
  const [pickedFile, setPickedFile] = useState(null)
  const [uploadTitle, setUploadTitle] = useState('')
  const [uploadDesc, setUploadDesc] = useState('')
  const [uploadVersion, setUploadVersion] = useState('')
  const [uploadCategory, setUploadCategory] = useState('document')
  const [uploading, setUploading] = useState(false)
  const [uploadPct, setUploadPct] = useState(0)

  const [showAutoModal, setShowAutoModal] = useState(false)
  const [copiedId, setCopiedId] = useState('')

  const isCloudinaryReady = Boolean(cloudinaryCfg.cloudName && cloudinaryCfg.uploadPreset)
  const personalFolder = `${cloudinaryCfg.baseFolder || 's-cloud'}/${userSlug}`

  const loadAll = async (silent = false) => {
    if (!silent) setLoading(true)
    else setSyncing(true)
    try {
      const [cfg, userFiles] = await Promise.all([
        loadCloudinaryConfigAsync(),
        userId ? loadUserCloudFilesAsync(userId) : Promise.resolve([]),
      ])
      setCloudinaryCfg(cfg)
      setFiles(userFiles)
      if (userFiles.length > 0 && !selectedId) {
        setSelectedId(userFiles[0].id)
      }
    } catch (err) {
      onToast?.(err?.message || 'โหลดข้อมูล S-Cloud ไม่สำเร็จ')
    } finally {
      setLoading(false)
      setSyncing(false)
    }
  }

  useEffect(() => {
    loadAll(false)
  }, [userId])

  const countsByCategory = useMemo(() => {
    const map = { all: files.length, installer: 0, archive: 0, script: 0, document: 0 }
    files.forEach((f) => {
      if (map[f.category] !== undefined) map[f.category] += 1
      else map.document += 1
    })
    return map
  }, [files])

  const totalBytes = useMemo(
    () => files.reduce((sum, f) => sum + (Number(f.bytes) || 0), 0),
    [files]
  )

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return files.filter((f) => {
      if (activeCategory !== 'all' && f.category !== activeCategory) return false
      if (!q) return true
      return (
        (f.title || '').toLowerCase().includes(q) ||
        (f.filename || '').toLowerCase().includes(q) ||
        (f.description || '').toLowerCase().includes(q) ||
        (f.version || '').toLowerCase().includes(q)
      )
    })
  }, [files, activeCategory, searchQuery])

  const selectedFile = useMemo(
    () => files.find((f) => f.id === selectedId) || filteredFiles[0] || null,
    [files, selectedId, filteredFiles]
  )

  const openSettings = () => {
    setDraftCloudName(cloudinaryCfg.cloudName || '')
    setDraftPreset(cloudinaryCfg.uploadPreset || '')
    setDraftBaseFolder(cloudinaryCfg.baseFolder || 's-cloud')
    setShowSettingsModal(true)
  }

  const handleSaveSettings = async (e) => {
    e.preventDefault()
    setSavingCfg(true)
    try {
      const saved = await saveCloudinaryConfigAsync({
        cloudName: draftCloudName,
        uploadPreset: draftPreset,
        baseFolder: draftBaseFolder || 's-cloud',
      })
      setCloudinaryCfg(saved)
      setShowSettingsModal(false)
      onToast?.(
        saved.cloudName && saved.uploadPreset
          ? `เชื่อมต่อ Cloudinary (${saved.cloudName}) สำเร็จแล้ว!`
          : 'บันทึกการตั้งค่า Cloudinary แล้ว'
      )
    } catch (err) {
      onToast?.(err?.message || 'บันทึกการตั้งค่าไม่สำเร็จ')
    } finally {
      setSavingCfg(false)
    }
  }

  const openUpload = () => {
    if (!userId) {
      onToast?.('กรุณาเข้าสู่ระบบก่อนอัปโหลดไฟล์ลงพื้นที่ส่วนตัว')
      return
    }
    if (!isCloudinaryReady) {
      onToast?.('กรุณาตั้งค่า Cloudinary (Cloud Name & Upload Preset) ก่อนอัปโหลดไฟล์แรก')
      openSettings()
      return
    }
    setPickedFile(null)
    setUploadTitle('')
    setUploadDesc('')
    setUploadVersion('')
    setUploadCategory('document')
    setUploadPct(0)
    setShowUploadModal(true)
  }

  const handleFileChange = (file) => {
    if (!file) return
    setPickedFile(file)
    if (!uploadTitle) {
      setUploadTitle(file.name.replace(/\.[^/.]+$/, ''))
    }
    setUploadCategory(detectFileCategory(file.name))
  }

  const handleUploadSubmit = async (e) => {
    e.preventDefault()
    if (!pickedFile || !userId) return
    setUploading(true)
    setUploadPct(5)
    try {
      const uploaded = await uploadFileToCloudinaryAsync(pickedFile, {
        cloudName: cloudinaryCfg.cloudName,
        uploadPreset: cloudinaryCfg.uploadPreset,
        folder: personalFolder,
        onProgress: setUploadPct,
      })

      const newEntry = {
        id: `sc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ownerId: userId,
        ownerUsername: userSlug,
        title: uploadTitle.trim() || pickedFile.name,
        filename: pickedFile.name,
        description: uploadDesc.trim(),
        version: uploadVersion.trim(),
        category: uploadCategory,
        url: uploaded.url,
        publicId: uploaded.publicId,
        folder: personalFolder,
        bytes: uploaded.bytes || pickedFile.size || 0,
        downloads: 0,
        createdAt: new Date().toISOString(),
      }

      const nextList = [newEntry, ...files]
      await saveUserCloudFilesAsync(userId, nextList)
      setFiles(nextList)
      setSelectedId(newEntry.id)
      setShowUploadModal(false)
      onToast?.(`อัปโหลด "${newEntry.title}" ลงพื้นที่ @${userSlug} เรียบร้อยแล้ว!`)
    } catch (err) {
      onToast?.(err?.message || 'อัปโหลดไฟล์ไม่สำเร็จ')
    } finally {
      setUploading(false)
    }
  }

  const handleDeleteFile = async (fileItem) => {
    if (!fileItem || !userId) return
    if (!window.confirm(`ต้องการลบ "${fileItem.title}" ออกจากรายการพื้นที่ส่วนตัวของคุณ?`)) return
    try {
      const nextList = files.filter((f) => f.id !== fileItem.id)
      await saveUserCloudFilesAsync(userId, nextList)
      setFiles(nextList)
      if (selectedId === fileItem.id) {
        setSelectedId(nextList[0]?.id || '')
      }
      onToast?.(`ลบ "${fileItem.title}" ออกจากรายการแล้ว`)
    } catch (err) {
      onToast?.(err?.message || 'ลบรายการไม่สำเร็จ')
    }
  }

  const handleDownloadFile = async (fileItem) => {
    if (!fileItem?.url) return
    window.open(fileItem.url, '_blank', 'noopener,noreferrer')
    if (!userId) return
    const nextList = files.map((f) =>
      f.id === fileItem.id ? { ...f, downloads: (Number(f.downloads) || 0) + 1 } : f
    )
    setFiles(nextList)
    saveUserCloudFilesAsync(userId, nextList).catch(() => {})
  }

  const handleCopyText = (text, key) => {
    if (!text) return
    navigator.clipboard?.writeText(text)
    setCopiedId(key)
    onToast?.('คัดลอกเรียบร้อยแล้ว')
    setTimeout(() => setCopiedId(''), 1800)
  }

  const autoInstallScript = useMemo(() => {
    const targets = files.filter((f) => f.category === 'installer' || f.category === 'script')
    if (targets.length === 0) return '# ยังไม่มีไฟล์ตัวติดตั้งหรือสคริปต์ในพื้นที่ส่วนตัวของคุณ'
    const lines = [
      `# S-Cloud Auto-Download Script (@${userSlug})`,
      '$dir = "$HOME\\Downloads\\SCloud"; New-Item -ItemType Directory -Force -Path $dir | Out-Null',
      ...targets.map((f) => {
        const safeName = (f.filename || `${f.title}.bin`).replace(/["`$]/g, '')
        return `Invoke-WebRequest -Uri "${f.url}" -OutFile "$dir\\${safeName}"`
      }),
      'Invoke-Item $dir',
    ]
    return lines.join('\n')
  }, [files, userSlug])

  return (
    <div className="fixed inset-0 top-14 z-30 overflow-y-auto bg-[#F7F5F0] text-[#1C1917] select-text">
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-8">
        {/* Top Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E2DDD2] pb-4">
          <div>
            <button
              type="button"
              onClick={onBackToBoard}
              className="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534E] transition hover:text-[#1C1917]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              กลับหน้ากระดาน
            </button>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#1B4332] text-[#FFFDF9] shadow-sm">
                <Cloud className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-extrabold tracking-tight text-[#1C1917] sm:text-2xl">
                    S-Cloud คลังไฟล์ส่วนตัว
                  </h1>
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#C6DDD0] bg-[#E6F0EA] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#1B4332]">
                    <User className="h-3 w-3" />@{userSlug}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${
                      isCloudinaryReady
                        ? 'border-[#C6DDD0] bg-[#E6F0EA] text-[#1B4332]'
                        : 'border-[#E7D39F] bg-[#FEF3C7] text-[#92400E]'
                    }`}
                  >
                    {isCloudinaryReady ? `Cloudinary: ${cloudinaryCfg.cloudName}` : 'ยังไม่ตั้งค่า Cloudinary'}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-[#78716C]">
                  พื้นที่เก็บไฟล์ส่วนตัวแยกตามบัญชี (โฟลเดอร์ <span className="font-mono font-bold text-[#1B4332]">{personalFolder}</span> • ใช้ไปแล้ว {formatBytes(totalBytes)})
                </p>
              </div>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAutoModal(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#FFFDF9] px-3.5 py-2 text-xs font-bold text-[#1C1917] transition hover:border-[#1B4332] hover:bg-[#E6F0EA] hover:text-[#1B4332]"
            >
              <Zap className="h-3.5 w-3.5 text-[#1B4332]" />
              ลงโปรแกรมออโต้
            </button>
            <button
              type="button"
              onClick={openUpload}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-extrabold text-[#FFFDF9] shadow-xs transition hover:bg-[#143326]"
            >
              <CloudUpload className="h-3.5 w-3.5" />
              อัปโหลดไฟล์
            </button>
            <button
              type="button"
              onClick={() => loadAll(true)}
              disabled={syncing}
              title="ซิงค์รายการล่าสุด"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#D6D0C4] bg-[#FFFDF9] text-[#57534E] transition hover:border-[#1B4332] hover:text-[#1B4332] disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            </button>
            {currentUser && (
              <button
                type="button"
                onClick={openSettings}
                title="ตั้งค่า Cloudinary"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#D6D0C4] bg-[#FFFDF9] text-[#57534E] transition hover:border-[#1B4332] hover:text-[#1B4332]"
              >
                <Settings2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Category Tabs + Search */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#EFECE4] p-1">
            {CATEGORIES.map((cat) => {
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

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78716C]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาชื่อไฟล์หรือคำอธิบาย..."
              className="w-full rounded-xl border border-[#D6D0C4] bg-[#FFFDF9] py-2 pl-9 pr-3 text-xs font-semibold text-[#1C1917] placeholder-[#78716C] outline-none focus:border-[#1B4332]"
            />
          </div>
        </div>

        {/* Main 2-Column Layout (Personal File Registry + Inspector) */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_340px]">
          {/* Left: Personal File Registry */}
          <div>
            {loading ? (
              <div className="rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] py-16 text-center text-xs font-bold text-[#78716C]">
                กำลังโหลดพื้นที่เก็บไฟล์ส่วนตัว...
              </div>
            ) : filteredFiles.length === 0 ? (
              <div className="rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-8 text-center shadow-xs">
                <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#C6DDD0] bg-[#E6F0EA] text-[#1B4332]">
                  <HardDrive className="h-6 w-6" />
                </div>
                <h2 className="text-base font-extrabold text-[#1C1917]">
                  {files.length === 0
                    ? `พื้นที่เก็บไฟล์ของ @${userSlug} ยังว่างอยู่`
                    : 'ไม่พบไฟล์ที่ตรงกับการค้นหา'}
                </h2>
                <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#57534E]">
                  {isCloudinaryReady
                    ? `เชื่อมต่อ Cloudinary (${cloudinaryCfg.cloudName}) พร้อมใช้งานแล้ว กดอัปโหลดไฟล์เพื่อเก็บไว้ในโฟลเดอร์ส่วนตัว ${personalFolder}`
                    : 'ตั้งค่า Cloudinary (Cloud Name & Unsigned Upload Preset) ครั้งเดียว เพื่อเริ่มอัปโหลดและแชร์ไฟล์ผ่าน QR Code ได้ทันที'}
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={openUpload}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-extrabold text-[#FFFDF9] transition hover:bg-[#143326]"
                  >
                    <CloudUpload className="h-3.5 w-3.5" />
                    อัปโหลดไฟล์แรก
                  </button>
                  <button
                    type="button"
                    onClick={openSettings}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-4 py-2 text-xs font-bold text-[#57534E] transition hover:bg-[#EFECE4] hover:text-[#1C1917]"
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                    ตั้งค่า Cloudinary
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredFiles.map((item) => {
                  const cat = getCategoryMeta(item.category)
                  const CatIcon = cat.icon
                  const isSelected = selectedFile?.id === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={`flex w-full items-center gap-3.5 rounded-2xl border p-4 text-left transition ${
                        isSelected
                          ? 'border-[#1B4332] bg-[#FFFDF9] ring-1 ring-[#1B4332]/25 shadow-xs'
                          : 'border-[#E2DDD2] bg-[#FFFDF9] hover:border-[#1B4332]/45'
                      }`}
                    >
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                          isSelected ? 'bg-[#1B4332] text-[#FFFDF9]' : 'bg-[#E6F0EA] text-[#1B4332]'
                        }`}
                      >
                        <CatIcon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-extrabold text-[#1C1917]">{item.title}</span>
                          {item.version && (
                            <span className="rounded bg-[#EFECE4] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#57534E]">
                              v{item.version}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[11px] text-[#78716C]">
                          {item.filename} • {formatBytes(item.bytes)}
                        </div>
                      </div>
                      <div className="hidden shrink-0 text-right sm:block">
                        <span className="inline-block rounded-full border border-[#E2DDD2] bg-[#F7F5F0] px-2.5 py-0.5 text-[10px] font-bold text-[#57534E]">
                          {cat.label}
                        </span>
                        <div className="mt-1 font-mono text-[10px] text-[#78716C]">
                          โหลด {item.downloads || 0} ครั้ง
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Right: File Inspector Panel */}
          <aside className="rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5 shadow-xs h-fit">
            <div className="flex items-center justify-between border-b border-[#E2DDD2] pb-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-[#57534E]">
                รายละเอียดไฟล์ (Inspector)
              </h3>
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                  isCloudinaryReady
                    ? 'border-[#C6DDD0] bg-[#E6F0EA] text-[#1B4332]'
                    : 'border-[#E7D39F] bg-[#FEF3C7] text-[#92400E]'
                }`}
              >
                {isCloudinaryReady ? 'เชื่อม Cloudinary แล้ว' : 'รอตั้งค่า'}
              </span>
            </div>

            {!selectedFile ? (
              <div className="mt-5 space-y-3 text-center">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#F7F5F0] text-[#78716C]">
                  <FileText className="h-5 w-5" />
                </div>
                <p className="text-xs font-semibold text-[#57534E]">
                  เลือกไฟล์จากรายการด้านซ้ายเพื่อดูรายละเอียด ลิงก์ดาวน์โหลด และ QR Code
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div>
                  <h4 className="text-base font-extrabold text-[#1C1917]">{selectedFile.title}</h4>
                  <div className="mt-0.5 break-all font-mono text-[11px] text-[#78716C]">
                    {selectedFile.filename}
                  </div>
                  {selectedFile.description && (
                    <p className="mt-2 rounded-xl bg-[#F7F5F0] p-3 text-xs leading-relaxed text-[#57534E]">
                      {selectedFile.description}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-xl border border-[#EFECE4] bg-[#F7F5F0] p-2.5">
                    <div className="text-[#78716C]">ขนาดไฟล์</div>
                    <div className="mt-0.5 font-mono font-extrabold text-[#1C1917]">
                      {formatBytes(selectedFile.bytes)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[#EFECE4] bg-[#F7F5F0] p-2.5">
                    <div className="text-[#78716C]">ดาวน์โหลด</div>
                    <div className="mt-0.5 font-mono font-extrabold text-[#1B4332]">
                      {selectedFile.downloads || 0} ครั้ง
                    </div>
                  </div>
                </div>

                {/* QR Code for instant download */}
                <div className="rounded-2xl border border-[#E2DDD2] bg-[#F7F5F0] p-4 text-center">
                  <div className="mb-2 inline-flex items-center gap-1 text-[11px] font-bold text-[#1B4332]">
                    <QrCode className="h-3.5 w-3.5" />
                    สแกนเพื่อดาวน์โหลดไฟล์นี้
                  </div>
                  <div className="mx-auto inline-block rounded-xl border border-[#E2DDD2] bg-white p-2">
                    <img
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(
                        selectedFile.url
                      )}`}
                      alt="Download QR"
                      className="h-36 w-36 rounded"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => handleDownloadFile(selectedFile)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1B4332] py-2.5 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326]"
                  >
                    <Download className="h-4 w-4" />
                    ดาวน์โหลดไฟล์ทันที
                  </button>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyText(selectedFile.url, selectedFile.id)}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] py-2 text-xs font-bold text-[#1C1917] hover:border-[#1B4332]"
                    >
                      {copiedId === selectedFile.id ? (
                        <Check className="h-3.5 w-3.5 text-[#1B4332]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copiedId === selectedFile.id ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์'}
                    </button>
                    <a
                      href={selectedFile.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center justify-center rounded-xl border border-[#D6D0C4] bg-[#FFFDF9] px-3 py-2 text-xs font-bold text-[#57534E] hover:border-[#1B4332] hover:text-[#1B4332]"
                      title="เปิดลิงก์ในแท็บใหม่"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => handleDeleteFile(selectedFile)}
                      className="inline-flex items-center justify-center rounded-xl border border-[#EAB8B8] bg-[#FEE2E2]/60 px-3 py-2 text-xs font-bold text-[#991B1B] hover:bg-[#FEE2E2]"
                      title="ลบไฟล์ออกจากรายการ"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>

      {/* Modal 1: Cloudinary Settings */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveSettings}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 text-[#1C1917] shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#1B4332]">
                <Settings2 className="h-4 w-4" />
                ตั้งค่าการเชื่อมต่อ Cloudinary
              </h3>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="text-[#78716C] hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-[#C6DDD0] bg-[#E6F0EA]/60 p-3 text-[11px] leading-relaxed text-[#1B4332]">
              <div className="font-extrabold">วิธีสร้าง Upload Preset ฟรีบน Cloudinary:</div>
              <div>1. เข้า Cloudinary → Settings → Upload → Add upload preset</div>
              <div>2. เลือก Signing Mode เป็น <strong>Unsigned</strong> แล้วกด Save</div>
              <div>3. นำ <strong>Cloud Name</strong> และชื่อ <strong>Upload Preset</strong> มาวางด้านล่าง</div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">Cloud Name *</label>
              <input
                type="text"
                required
                value={draftCloudName}
                onChange={(e) => setDraftCloudName(e.target.value)}
                placeholder="เช่น dxyz12345"
                className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 font-mono text-xs outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">
                Unsigned Upload Preset *
              </label>
              <input
                type="text"
                required
                value={draftPreset}
                onChange={(e) => setDraftPreset(e.target.value)}
                placeholder="เช่น gyver_scloud_unsigned"
                className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 font-mono text-xs outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">
                โฟลเดอร์หลัก (ระบบจะแยกโฟลเดอร์ย่อยตาม @username อัตโนมัติ)
              </label>
              <input
                type="text"
                value={draftBaseFolder}
                onChange={(e) => setDraftBaseFolder(e.target.value)}
                placeholder="s-cloud"
                className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 font-mono text-xs outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="rounded-xl border border-[#D6D0C4] px-4 py-2 text-xs font-bold text-[#57534E]"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={savingCfg}
                className="rounded-xl bg-[#1B4332] px-5 py-2 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-50"
              >
                {savingCfg ? 'กำลังบันทึก...' : 'บันทึกการเชื่อมต่อ'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 2: Upload File */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleUploadSubmit}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 text-[#1C1917] shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#1B4332]">
                  <CloudUpload className="h-4 w-4" />
                  อัปโหลดไฟล์เข้าพื้นที่ส่วนตัว
                </h3>
                <p className="text-[11px] text-[#78716C]">
                  เก็บในโฟลเดอร์ <span className="font-mono font-bold text-[#1B4332]">{personalFolder}</span>
                </p>
              </div>
              <button
                type="button"
                disabled={uploading}
                onClick={() => setShowUploadModal(false)}
                className="text-[#78716C] hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div
              onClick={() => !uploading && fileInputRef.current?.click()}
              className="cursor-pointer rounded-2xl border-2 border-dashed border-[#C6DDD0] bg-[#F7F5F0] p-5 text-center transition hover:border-[#1B4332] hover:bg-[#E6F0EA]/40"
            >
              <input
                ref={fileInputRef}
                type="file"
                onChange={(e) => handleFileChange(e.target.files?.[0])}
                className="hidden"
              />
              <CloudUpload className="mx-auto mb-2 h-7 w-7 text-[#1B4332]" />
              {pickedFile ? (
                <div>
                  <div className="text-xs font-extrabold text-[#1C1917]">{pickedFile.name}</div>
                  <div className="mt-0.5 font-mono text-[11px] text-[#1B4332]">
                    {formatBytes(pickedFile.size)} (คลิกเพื่อเปลี่ยนไฟล์)
                  </div>
                </div>
              ) : (
                <div>
                  <div className="text-xs font-extrabold text-[#1C1917]">คลิกเพื่อเลือกไฟล์ที่ต้องการอัปโหลด</div>
                  <div className="mt-0.5 text-[11px] text-[#78716C]">
                    รองรับ .zip, .pdf, .exe, สคริปต์, รูปภาพ และเอกสารต่างๆ
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">ชื่อไฟล์แสดงผล *</label>
              <input
                type="text"
                required
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="เช่น คู่มือติดตั้ง Python 3.12"
                className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#57534E]">หมวดหมู่</label>
                <select
                  value={uploadCategory}
                  onChange={(e) => setUploadCategory(e.target.value)}
                  className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold outline-none focus:border-[#1B4332] focus:bg-white"
                >
                  <option value="installer">ตัวติดตั้ง</option>
                  <option value="archive">ไฟล์บีบอัด</option>
                  <option value="script">สคริปต์</option>
                  <option value="document">คู่มือ / เอกสาร</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#57534E]">เวอร์ชัน (ไม่บังคับ)</label>
                <input
                  type="text"
                  value={uploadVersion}
                  onChange={(e) => setUploadVersion(e.target.value)}
                  placeholder="เช่น 1.0"
                  className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 font-mono text-xs outline-none focus:border-[#1B4332] focus:bg-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">คำอธิบายสั้นๆ (ไม่บังคับ)</label>
              <textarea
                rows={2}
                value={uploadDesc}
                onChange={(e) => setUploadDesc(e.target.value)}
                placeholder="รายละเอียดหรือวิธีใช้งาน..."
                className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>

            {uploading && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-bold text-[#1B4332]">
                  <span>กำลังอัปโหลดขึ้น Cloudinary...</span>
                  <span className="font-mono">{uploadPct}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#EFECE4]">
                  <div
                    className="h-full rounded-full bg-[#1B4332] transition-all"
                    style={{ width: `${uploadPct}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={uploading}
                onClick={() => setShowUploadModal(false)}
                className="rounded-xl border border-[#D6D0C4] px-4 py-2 text-xs font-bold text-[#57534E]"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={uploading || !pickedFile}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-5 py-2 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-50"
              >
                <CloudUpload className="h-3.5 w-3.5" />
                {uploading ? `กำลังอัปโหลด ${uploadPct}%` : 'เริ่มอัปโหลด'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal 3: Auto-Install PowerShell Script */}
      {showAutoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg space-y-4 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 text-[#1C1917] shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#1B4332]">
                <Zap className="h-4 w-4" />
                สคริปต์ดาวน์โหลดโปรแกรมออโต้ (@{userSlug})
              </h3>
              <button
                type="button"
                onClick={() => setShowAutoModal(false)}
                className="text-[#78716C] hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-[#78716C]">
              คัดลอกคำสั่งด้านล่างไปวางใน PowerShell เพื่อดาวน์โหลดไฟล์ตัวติดตั้งและสคริปต์ทั้งหมดในพื้นที่ส่วนตัวของคุณลงเครื่องพร้อมกัน
            </p>
            <pre className="max-h-60 overflow-auto rounded-xl border border-[#E2DDD2] bg-[#1C1917] p-3.5 font-mono text-[11px] leading-relaxed text-[#E6F0EA]">
              {autoInstallScript}
            </pre>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAutoModal(false)}
                className="rounded-xl border border-[#D6D0C4] px-4 py-2 text-xs font-bold text-[#57534E]"
              >
                ปิด
              </button>
              <button
                type="button"
                onClick={() => handleCopyText(autoInstallScript, 'auto-script')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326]"
              >
                {copiedId === 'auto-script' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedId === 'auto-script' ? 'คัดลอกแล้ว' : 'คัดลอกสคริปต์'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
