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
  Link2,
  Package,
  QrCode,
  RefreshCw,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react'
import {
  CHUNK_SIZE_BYTES,
  CLOUDINARY_CONFIG,
  detectFileCategory,
  detectFileVersion,
  downloadAndReassembleFileAsync,
  formatBytes,
  getUserFolderSlug,
  loadUserCloudFilesAsync,
  normalizeExternalDownloadUrl,
  saveUserCloudFilesAsync,
  uploadFileToCloudAsync,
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

  const [files, setFiles] = useState([])
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [activeCategory, setActiveCategory] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedId, setSelectedId] = useState('')

  // Upload Modal
  const [showUploadModal, setShowUploadModal] = useState(false)
  const [uploadMode, setUploadMode] = useState('file') // 'file' | 'link'
  const [pickedFile, setPickedFile] = useState(null)
  const [externalUrl, setExternalUrl] = useState('')
  const [externalSizeText, setExternalSizeText] = useState('')
  const [uploadTitle, setUploadTitle] = useState('')
  const [uploadDesc, setUploadDesc] = useState('')
  const [uploadVersion, setUploadVersion] = useState('')
  const [uploadCategory, setUploadCategory] = useState('document')
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState({ pct: 0, currentPart: 0, totalParts: 0 })
  const [downloadingId, setDownloadingId] = useState('')
  const [downloadProgress, setDownloadProgress] = useState({ pct: 0, currentPart: 0, totalParts: 0 })
  const uploadAbortRef = useRef(null)
  const [isDragging, setIsDragging] = useState(false)
  const [isPageDragging, setIsPageDragging] = useState(false)
  const [copiedId, setCopiedId] = useState('')

  const personalFolder = `${CLOUDINARY_CONFIG.baseFolder}/${userSlug}`

  const loadAll = async (silent = false) => {
    if (!silent) setLoading(true)
    else setSyncing(true)
    try {
      const userFiles = userId ? await loadUserCloudFilesAsync(userId) : []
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

  const openUpload = () => {
    if (!userId) {
      onToast?.('กรุณาเข้าสู่ระบบก่อนอัปโหลดไฟล์ลงพื้นที่ส่วนตัว')
      return
    }
    setUploadMode('file')
    setPickedFile(null)
    setExternalUrl('')
    setExternalSizeText('')
    setUploadTitle('')
    setUploadDesc('')
    setUploadVersion('')
    setUploadCategory('document')
    setUploadProgress({ pct: 0, currentPart: 0, totalParts: 0 })
    setShowUploadModal(true)
  }

  const handleFileChange = (file) => {
    if (!file) return
    setPickedFile(file)
    setUploadTitle(file.name.replace(/\.[^/.]+$/, ''))
    const autoCat = detectFileCategory(file.name)
    setUploadCategory(autoCat)
    const autoVer = detectFileVersion(file.name)
    setUploadVersion(autoVer)
  }

  const handleDropFile = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
    setIsPageDragging(false)
    if (uploading) return
    const dropped = e.dataTransfer?.files?.[0]
    if (!dropped) return
    if (!userId) {
      onToast?.('กรุณาเข้าสู่ระบบก่อนอัปโหลดไฟล์ลงพื้นที่ส่วนตัว')
      return
    }
    if (!showUploadModal) {
      setUploadDesc('')
      setUploadProgress({ pct: 0, currentPart: 0, totalParts: 0 })
      setShowUploadModal(true)
    }
    handleFileChange(dropped)
  }

  const handleUploadSubmit = async (e) => {
    e.preventDefault()
    if (!userId) return

    if (uploadMode === 'link') {
      const cleanUrl = normalizeExternalDownloadUrl(externalUrl)
      if (!cleanUrl || !uploadTitle.trim()) return
      setUploading(true)
      try {
        const newEntry = {
          id: `sc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          ownerId: userId,
          ownerUsername: userSlug,
          title: uploadTitle.trim(),
          filename: externalSizeText.trim() ? `ลิงก์ภายนอก (${externalSizeText.trim()})` : 'ลิงก์ดาวน์โหลดภายนอก',
          description: uploadDesc.trim(),
          version: uploadVersion.trim(),
          category: uploadCategory,
          url: cleanUrl,
          publicId: '',
          folder: personalFolder,
          bytes: 0,
          sizeLabel: externalSizeText.trim(),
          downloads: 0,
          createdAt: new Date().toISOString(),
        }
        const nextList = [newEntry, ...files]
        await saveUserCloudFilesAsync(userId, nextList)
        setFiles(nextList)
        setSelectedId(newEntry.id)
        setShowUploadModal(false)
        onToast?.(`เพิ่มลิงก์ "${newEntry.title}" เรียบร้อยแล้ว!`)
      } catch (err) {
        onToast?.(err?.message || 'บันทึกลิงก์ไม่สำเร็จ')
      } finally {
        setUploading(false)
      }
      return
    }

    if (!pickedFile) return
    const abortCtrl = new AbortController()
    uploadAbortRef.current = abortCtrl
    const estParts = Math.max(1, Math.ceil((pickedFile.size || 1) / CHUNK_SIZE_BYTES))
    setUploading(true)
    setUploadProgress({ pct: 1, currentPart: 1, totalParts: estParts })
    try {
      const uploaded = await uploadFileToCloudAsync(pickedFile, {
        folder: personalFolder,
        signal: abortCtrl.signal,
        onProgress: setUploadProgress,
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
        isMultiPart: Boolean(uploaded.isMultiPart),
        parts: uploaded.parts || [],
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
      onToast?.(
        newEntry.isMultiPart
          ? `อัปโหลด "${newEntry.title}" (${newEntry.parts.length} พาร์ท) เรียบร้อยแล้ว!`
          : `อัปโหลด "${newEntry.title}" เรียบร้อยแล้ว!`
      )
    } catch (err) {
      onToast?.(err?.message || 'อัปโหลดไฟล์ไม่สำเร็จ')
    } finally {
      uploadAbortRef.current = null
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

  const getShareDownloadUrl = (fileItem) => {
    if (!fileItem) return ''
    if (fileItem.isMultiPart && fileItem.parts?.length) {
      return `${window.location.origin}${window.location.pathname}#/scloud-dl?uid=${encodeURIComponent(
        userId
      )}&fid=${encodeURIComponent(fileItem.id)}`
    }
    return fileItem.url || ''
  }

  const handleDownloadFile = async (fileItem) => {
    if (!fileItem) return
    if (fileItem.isMultiPart && fileItem.parts?.length) {
      setDownloadingId(fileItem.id)
      setDownloadProgress({ pct: 1, currentPart: 1, totalParts: fileItem.parts.length })
      try {
        await downloadAndReassembleFileAsync(fileItem, { onProgress: setDownloadProgress })
        onToast?.(`รวมไฟล์และดาวน์โหลด "${fileItem.filename}" เรียบร้อยแล้ว!`)
      } catch (err) {
        onToast?.(err?.message || 'ดาวน์โหลดและรวมไฟล์ไม่สำเร็จ')
        return
      } finally {
        setDownloadingId('')
      }
    } else if (fileItem.url) {
      window.open(fileItem.url, '_blank', 'noopener,noreferrer')
    }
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
    onToast?.('คัดลอกลิงก์เรียบร้อยแล้ว')
    setTimeout(() => setCopiedId(''), 1800)
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        if (!showUploadModal) setIsPageDragging(true)
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsPageDragging(false)
      }}
      onDrop={handleDropFile}
      className="fixed inset-0 top-14 z-30 overflow-y-auto bg-[#F7F5F0] text-[#1C1917] select-text"
    >
      {isPageDragging && !showUploadModal && (
        <div className="pointer-events-none fixed inset-0 top-14 z-40 flex items-center justify-center bg-[#1B4332]/20 backdrop-blur-xs">
          <div className="rounded-3xl border-2 border-dashed border-[#1B4332] bg-[#FFFDF9] px-10 py-8 text-center shadow-2xl">
            <CloudUpload className="mx-auto mb-2 h-10 w-10 text-[#1B4332]" />
            <div className="text-base font-extrabold text-[#1B4332]">ปล่อยไฟล์ตรงนี้เพื่ออัปโหลด</div>
            <div className="mt-1 text-xs text-[#57534E]">ระบบจะเลือกหมวดหมู่และตั้งชื่อไฟล์ให้อัตโนมัติ</div>
          </div>
        </div>
      )}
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
                </div>
                <p className="mt-0.5 text-xs text-[#78716C]">
                  พื้นที่เก็บไฟล์ส่วนตัวแยกตามบัญชี • ใช้ไปแล้ว {formatBytes(totalBytes)}
                </p>
              </div>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center gap-2">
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
                  กดปุ่มอัปโหลดไฟล์เพื่อเก็บและแชร์ไฟล์ในพื้นที่ส่วนตัวของคุณผ่านลิงก์หรือ QR Code ได้ทันที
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
                          {item.filename}
                          {item.bytes > 0 ? ` • ${formatBytes(item.bytes)}` : ''}
                          {item.isMultiPart && item.parts?.length ? ` • ${item.parts.length} พาร์ท` : ''}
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
          <aside className="h-fit rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-[#E2DDD2] pb-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-[#57534E]">
                รายละเอียดไฟล์ (Inspector)
              </h3>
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
                      {selectedFile.bytes > 0
                        ? formatBytes(selectedFile.bytes)
                        : selectedFile.sizeLabel || 'ลิงก์ภายนอก'}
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
                        getShareDownloadUrl(selectedFile)
                      )}`}
                      alt="Download QR"
                      className="h-36 w-36 rounded"
                    />
                  </div>
                </div>

                {downloadingId === selectedFile.id && (
                  <div className="space-y-1 rounded-xl border border-[#C6DDD0] bg-[#E6F0EA]/60 p-3">
                    <div className="flex justify-between text-[11px] font-bold text-[#1B4332]">
                      <span>
                        กำลังรวมไฟล์พาร์ท {downloadProgress.currentPart}/{downloadProgress.totalParts}...
                      </span>
                      <span className="font-mono">{downloadProgress.pct}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white">
                      <div
                        className="h-full rounded-full bg-[#1B4332] transition-all"
                        style={{ width: `${downloadProgress.pct}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={downloadingId === selectedFile.id}
                    onClick={() => handleDownloadFile(selectedFile)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1B4332] py-2.5 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-50"
                  >
                    <Download className="h-4 w-4" />
                    {downloadingId === selectedFile.id
                      ? `กำลังรวมไฟล์ ${downloadProgress.pct}%...`
                      : selectedFile.isMultiPart
                      ? `ดาวน์โหลดและรวมไฟล์ (${selectedFile.parts?.length || 0} พาร์ท)`
                      : 'ดาวน์โหลดไฟล์ทันที'}
                  </button>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyText(getShareDownloadUrl(selectedFile), selectedFile.id)}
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
                      href={getShareDownloadUrl(selectedFile)}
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

      {/* Upload File Modal */}
      {showUploadModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleUploadSubmit}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 text-[#1C1917] shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#1B4332]">
                <CloudUpload className="h-4 w-4" />
                อัปโหลดไฟล์เข้าพื้นที่ส่วนตัว
              </h3>
              <button
                type="button"
                disabled={uploading}
                onClick={() => setShowUploadModal(false)}
                className="text-[#78716C] hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Mode Switcher: Direct Upload (<=10MB) vs External Link (Unlimited) */}
            <div className="grid grid-cols-2 rounded-xl border border-[#D6D0C4] bg-[#EFECE4] p-1 text-xs font-extrabold">
              <button
                type="button"
                disabled={uploading}
                onClick={() => setUploadMode('file')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                  uploadMode === 'file' ? 'bg-[#1B4332] text-[#FFFDF9] shadow-xs' : 'text-[#57534E]'
                }`}
              >
                <CloudUpload className="h-3.5 w-3.5" />
                อัปโหลดไฟล์ (แยกพาร์ทอัตโนมัติ)
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={() => setUploadMode('link')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                  uploadMode === 'link' ? 'bg-[#1B4332] text-[#FFFDF9] shadow-xs' : 'text-[#57534E]'
                }`}
              >
                <Link2 className="h-3.5 w-3.5" />
                วางลิงก์ไฟล์ใหญ่
              </button>
            </div>

            {uploadMode === 'file' ? (
              <>
                <div
                  onClick={() => !uploading && fileInputRef.current?.click()}
                  onDragEnter={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    if (!uploading) setIsDragging(true)
                  }}
                  onDragOver={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    if (!uploading) setIsDragging(true)
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    if (e.currentTarget === e.target) setIsDragging(false)
                  }}
                  onDrop={handleDropFile}
                  className={`cursor-pointer rounded-2xl border-2 border-dashed p-5 text-center transition ${
                    isDragging
                      ? 'scale-[1.01] border-[#1B4332] bg-[#E6F0EA]'
                      : 'border-[#C6DDD0] bg-[#F7F5F0] hover:border-[#1B4332] hover:bg-[#E6F0EA]/40'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    onChange={(e) => handleFileChange(e.target.files?.[0])}
                    className="hidden"
                  />
                  <CloudUpload className="mx-auto mb-2 h-7 w-7 text-[#1B4332]" />
                  {isDragging ? (
                    <div>
                      <div className="text-xs font-extrabold text-[#1B4332]">วางไฟล์ตรงนี้ได้เลย!</div>
                      <div className="mt-0.5 text-[11px] text-[#1B4332]/80">ระบบจะเลือกหมวดหมู่ให้อัตโนมัติ</div>
                    </div>
                  ) : pickedFile ? (
                    <div>
                      <div className="text-xs font-extrabold text-[#1C1917]">{pickedFile.name}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-[#1B4332]">
                        {formatBytes(pickedFile.size)} • หมวด: {getCategoryMeta(uploadCategory).label}
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div className="text-xs font-extrabold text-[#1C1917]">ลากไฟล์มาวาง หรือคลิกเพื่อเลือกไฟล์</div>
                      <div className="mt-0.5 text-[11px] text-[#78716C]">
                        ไฟล์ใหญ่กว่า 9 MB ระบบจะแยกพาร์ทอัปโหลดให้อัตโนมัติ • เลือกหมวดหมู่อัตโนมัติ
                      </div>
                    </div>
                  )}
                </div>

                {pickedFile && pickedFile.size > CHUNK_SIZE_BYTES && (
                  <div className="rounded-xl border border-[#C6DDD0] bg-[#E6F0EA]/70 p-3 text-xs text-[#1B4332]">
                    <div className="font-extrabold">
                      โหมดแยกพาร์ทอัตโนมัติ: จะแบ่งไฟล์ {formatBytes(pickedFile.size)} เป็น{' '}
                      {Math.ceil(pickedFile.size / CHUNK_SIZE_BYTES)} พาร์ท (พาร์ทละ 9 MB)
                    </div>
                    <div className="mt-0.5 text-[11px] opacity-85">
                      ตอนดาวน์โหลด ระบบจะรวมพาร์ทกลับเป็นไฟล์เดิมให้อัตโนมัติ
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#57534E]">
                    ลิงก์ดาวน์โหลด (Google Drive / OneDrive / MediaFire / ลิงก์ตรง) *
                  </label>
                  <input
                    type="url"
                    required
                    value={externalUrl}
                    onChange={(e) => setExternalUrl(e.target.value)}
                    placeholder="https://drive.google.com/file/d/..."
                    className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 font-mono text-xs outline-none focus:border-[#1B4332] focus:bg-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#57534E]">ขนาดไฟล์โดยประมาณ (ไม่บังคับ)</label>
                  <input
                    type="text"
                    value={externalSizeText}
                    onChange={(e) => setExternalSizeText(e.target.value)}
                    placeholder="เช่น 348 MB"
                    className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 font-mono text-xs outline-none focus:border-[#1B4332] focus:bg-white"
                  />
                </div>
              </div>
            )}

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
                  <span>
                    {uploadProgress.totalParts > 1
                      ? `กำลังอัปโหลดพาร์ท ${uploadProgress.currentPart} / ${uploadProgress.totalParts}...`
                      : 'กำลังอัปโหลดไฟล์...'}
                  </span>
                  <span className="font-mono">{uploadProgress.pct}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#EFECE4]">
                  <div
                    className="h-full rounded-full bg-[#1B4332] transition-all"
                    style={{ width: `${uploadProgress.pct}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  if (uploading) {
                    uploadAbortRef.current?.abort()
                  } else {
                    setShowUploadModal(false)
                  }
                }}
                className="rounded-xl border border-[#D6D0C4] px-4 py-2 text-xs font-bold text-[#57534E]"
              >
                {uploading ? 'ยกเลิกการอัปโหลด' : 'ยกเลิก'}
              </button>
              <button
                type="submit"
                disabled={
                  uploading ||
                  (uploadMode === 'file' ? !pickedFile : !externalUrl.trim() || !uploadTitle.trim())
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-5 py-2 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-50"
              >
                {uploadMode === 'link' ? <Link2 className="h-3.5 w-3.5" /> : <CloudUpload className="h-3.5 w-3.5" />}
                {uploading
                  ? uploadMode === 'link'
                    ? 'กำลังบันทึก...'
                    : `กำลังอัปโหลด ${uploadProgress.pct}%`
                  : uploadMode === 'link'
                  ? 'บันทึกลิงก์ไฟล์'
                  : 'เริ่มอัปโหลด'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
