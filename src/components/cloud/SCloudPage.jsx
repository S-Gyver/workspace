import { useEffect, useMemo, useRef, useState } from 'react'
import { uiConfirm } from '../../lib/uiDialog'
import {
  ArrowLeft,
  Check,
  Cloud,
  CloudUpload,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileArchive,
  FileCode2,
  FileText,
  FolderOpen,
  Globe,
  HardDrive,
  Inbox,
  Link2,
  Package,
  Pencil,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  User,
  Video,
  X,
} from 'lucide-react'
import {
  CHUNK_SIZE_BYTES,
  CLOUDINARY_CONFIG,
  TRASH_RETENTION_DAYS,
  TRASH_RETENTION_MS,
  deleteDropboxSubmissionAsync,
  detectFileCategory,
  detectFileVersion,
  downloadAndReassembleFileAsync,
  fetchDropboxSubmissionsAsync,
  formatBytes,
  getOrCreateDrivePinAsync,
  getUserFolderSlug,
  loadUserCloudFilesAsync,
  normalizeExternalDownloadUrl,
  regenerateDrivePinAsync,
  saveUserCloudFilesAsync,
  uploadFileToCloudAsync,
} from '../../lib/scloudStore'
import sCloudLogo from '../../assets/s-cloud-logo.png'

const CATEGORIES = [
  { id: 'all', label: 'ทั้งหมด', icon: FolderOpen, bg: 'from-slate-500 to-slate-700' },
  { id: 'dropbox', label: 'รับงาน', icon: Inbox, bg: 'from-teal-500 to-emerald-600' },
  { id: 'installer', label: 'ตัวติดตั้ง', icon: Package, bg: 'from-blue-500 to-indigo-600' },
  { id: 'archive', label: 'ไฟล์บีบอัด', icon: FileArchive, bg: 'from-amber-400 to-orange-600' },
  { id: 'script', label: 'สคริปต์', icon: FileCode2, bg: 'from-emerald-400 to-teal-600' },
  { id: 'document', label: 'คู่มือ', icon: FileText, bg: 'from-rose-400 to-pink-600' },
  { id: 'link', label: 'ลิงก์ / เว็บ', icon: Globe, bg: 'from-sky-400 to-cyan-600' },
]

function extractDomain(rawUrl = '') {
  try {
    const withProto = /^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : `https://${rawUrl.trim()}`
    return new URL(withProto).hostname.replace(/^www\./i, '')
  } catch {
    return ''
  }
}

function getFaviconUrl(rawUrl = '') {
  const host = extractDomain(rawUrl)
  if (!host) return ''
  return `https://www.google.com/s2/favicons?sz=128&domain=${encodeURIComponent(host)}`
}

function getCategoryMeta(catId) {
  return CATEGORIES.find((c) => c.id === catId) || CATEGORIES[4]
}

function formatThaiDateTime(iso) {
  if (!iso) return 'ไม่ระบุวันที่'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return 'ไม่ระบุวันที่'
  const datePart = d.toLocaleDateString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
  const timePart = d.toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
  })
  return `${datePart} • ${timePart} น.`
}

function formatShortThaiDate(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
  })
}

function formatTrashRemaining(deletedAt) {
  if (!deletedAt) return ''
  const delMs = new Date(deletedAt).getTime()
  if (Number.isNaN(delMs)) return ''
  const leftMs = Math.max(0, TRASH_RETENTION_MS - (Date.now() - delMs))
  const leftHours = Math.ceil(leftMs / (60 * 60 * 1000))
  if (leftHours <= 0) return 'กำลังจะลบ'
  if (leftHours < 24) return `เหลือ ${leftHours} ชม.`
  const leftDays = Math.ceil(leftHours / 24)
  return `เหลือ ${leftDays} วัน`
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
  const [pickedFile, setPickedFile] = useState(null)
  const [linkUrl, setLinkUrl] = useState('')
  const [uploadTitle, setUploadTitle] = useState('')
  const [uploadDesc, setUploadDesc] = useState('')
  const [uploadVersion, setUploadVersion] = useState('')
  const [uploadCategory, setUploadCategory] = useState('document')
  const [uploadIsPublic, setUploadIsPublic] = useState(true)
  const [showShareDriveModal, setShowShareDriveModal] = useState(false)
  const [drivePin, setDrivePin] = useState('')
  const [rotatingPin, setRotatingPin] = useState(false)

  // Dropbox (รับงาน) state
  const [showCreateDropboxModal, setShowCreateDropboxModal] = useState(false)
  const [dropboxTitle, setDropboxTitle] = useState('')
  const [dropboxDesc, setDropboxDesc] = useState('')
  const [creatingDropbox, setCreatingDropbox] = useState(false)
  const [viewingDropbox, setViewingDropbox] = useState(null) // folder item
  const [submissions, setSubmissions] = useState([])
  const [loadingSubs, setLoadingSubs] = useState(false)
  const [lightboxSub, setLightboxSub] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState({ pct: 0, currentPart: 0, totalParts: 0 })
  const [downloadingId, setDownloadingId] = useState('')
  const [downloadProgress, setDownloadProgress] = useState({ pct: 0, currentPart: 0, totalParts: 0 })
  const uploadAbortRef = useRef(null)
  const [isDragging, setIsDragging] = useState(false)
  const [isPageDragging, setIsPageDragging] = useState(false)
  const [copiedId, setCopiedId] = useState('')
  const [contextMenu, setContextMenu] = useState(null) // { x, y, item }
  const [renameTarget, setRenameTarget] = useState(null) // file item
  const [renameValue, setRenameValue] = useState('')
  const [renaming, setRenaming] = useState(false)

  const personalFolder = `${CLOUDINARY_CONFIG.baseFolder}/${userSlug}/s-cloud`

  const loadAll = async (silent = false) => {
    if (!silent) setLoading(true)
    else setSyncing(true)
    try {
      const [userFiles, pin] = await Promise.all([
        userId ? loadUserCloudFilesAsync(userId) : Promise.resolve([]),
        userId ? getOrCreateDrivePinAsync(userId).catch(() => '') : Promise.resolve(''),
      ])
      setFiles(userFiles)
      if (pin) setDrivePin(pin)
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

  // ปิดเมนูคลิกขวาเมื่อคลิกที่อื่นหรือกด Esc
  useEffect(() => {
    if (!contextMenu) return
    const close = () => setContextMenu(null)
    const onKey = (e) => {
      if (e.key === 'Escape') setContextMenu(null)
    }
    window.addEventListener('click', close)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [contextMenu])

  const countsByCategory = useMemo(() => {
    const map = { all: 0, dropbox: 0, trash: 0, installer: 0, archive: 0, script: 0, document: 0, link: 0 }
    files.forEach((f) => {
      if (f.deletedAt) {
        map.trash += 1
        return
      }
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

  const totalBytes = useMemo(
    () => files.filter((f) => !f.deletedAt).reduce((sum, f) => sum + (Number(f.bytes) || 0), 0),
    [files]
  )

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return files.filter((f) => {
      const isTrashed = Boolean(f.deletedAt)
      if (activeCategory === 'trash') {
        if (!isTrashed) return false
      } else {
        if (isTrashed) return false
        const isDbx = Boolean(f.isDropbox || f.category === 'dropbox')
        if (activeCategory === 'dropbox') {
          if (!isDbx) return false
        } else {
          if (isDbx) return false
          if (activeCategory !== 'all' && f.category !== activeCategory) return false
        }
      }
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
    () =>
      filteredFiles.find((f) => f.id === selectedId) ||
      filteredFiles[0] ||
      null,
    [selectedId, filteredFiles]
  )

  const openCreateDropbox = () => {
    if (!userId) {
      onToast?.('กรุณาเข้าสู่ระบบก่อนสร้างโฟลเดอร์รับงาน')
      return
    }
    const todayShort = new Date().toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })
    setDropboxTitle(`ส่งงาน ${todayShort}`)
    setDropboxDesc('')
    setShowCreateDropboxModal(true)
  }

  const handleCreateDropboxSubmit = async (e) => {
    e.preventDefault()
    const cleanTitle = dropboxTitle.trim()
    if (!userId || !cleanTitle) return
    setCreatingDropbox(true)
    try {
      const newFolder = {
        id: `dbx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ownerId: userId,
        ownerUsername: userSlug,
        title: cleanTitle,
        filename: 'โฟลเดอร์รับงานจากเครื่องลูก',
        description: dropboxDesc.trim(),
        version: '',
        category: 'dropbox',
        isDropbox: true,
        isPublic: true,
        url: '',
        publicId: '',
        isMultiPart: false,
        parts: [],
        folder: `${personalFolder}/dropbox`,
        bytes: 0,
        downloads: 0,
        createdAt: new Date().toISOString(),
      }
      const nextList = [newFolder, ...files]
      await saveUserCloudFilesAsync(userId, nextList)
      setFiles(nextList)
      setActiveCategory('dropbox')
      setSelectedId(newFolder.id)
      setShowCreateDropboxModal(false)
      onToast?.(`สร้างโฟลเดอร์รับงาน "${cleanTitle}" พร้อมรับงานจากเครื่องลูกแล้ว!`)
    } catch (err) {
      onToast?.(err?.message || 'สร้างโฟลเดอร์รับงานไม่สำเร็จ')
    } finally {
      setCreatingDropbox(false)
    }
  }

  const openDropboxViewer = async (folderItem) => {
    if (!folderItem?.isDropbox) return
    setViewingDropbox(folderItem)
    setLoadingSubs(true)
    try {
      const list = await fetchDropboxSubmissionsAsync(folderItem.id)
      setSubmissions(list)
    } catch (err) {
      onToast?.(err?.message || 'โหลดรายการงานที่ส่งไม่สำเร็จ')
    } finally {
      setLoadingSubs(false)
    }
  }

  const handleDeleteSubmission = async (sub) => {
    if (!viewingDropbox || !sub) return
    if (!(await uiConfirm(`ลบงานของ "${sub.studentName}"?`))) return
    try {
      await deleteDropboxSubmissionAsync(viewingDropbox.id, sub.id)
      setSubmissions((prev) => prev.filter((s) => s.id !== sub.id))
      onToast?.('ลบงานที่ส่งออกแล้ว')
    } catch (err) {
      onToast?.(err?.message || 'ลบงานไม่สำเร็จ')
    }
  }

  const openUpload = () => {
    if (!userId) {
      onToast?.('กรุณาเข้าสู่ระบบก่อนอัปโหลดไฟล์ลงพื้นที่ส่วนตัว')
      return
    }
    setPickedFile(null)
    setLinkUrl('')
    setUploadTitle('')
    setUploadDesc('')
    setUploadVersion('')
    setUploadCategory('document')
    setUploadIsPublic(true)
    setUploadProgress({ pct: 0, currentPart: 0, totalParts: 0 })
    setShowUploadModal(true)
  }

  const handleFileChange = (file) => {
    if (!file) return
    setPickedFile(file)
    setLinkUrl('')
    setUploadTitle(file.name.replace(/\.[^/.]+$/, ''))
    const autoCat = detectFileCategory(file.name)
    setUploadCategory(autoCat)
    const autoVer = detectFileVersion(file.name)
    setUploadVersion(autoVer)
  }

  const handleLinkInputChange = (val) => {
    setLinkUrl(val)
    if (val.trim()) {
      setPickedFile(null)
      setUploadCategory('link')
      if (!uploadTitle.trim()) {
        const domain = extractDomain(val)
        if (domain) setUploadTitle(domain)
      }
    }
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

    // กรณีวางลิงก์ (เว็บ / ไฟล์ภายนอก)
    const trimmedLink = linkUrl.trim()
    if (!pickedFile && trimmedLink) {
      const normalizedUrl = /^https?:\/\//i.test(trimmedLink)
        ? normalizeExternalDownloadUrl(trimmedLink)
        : `https://${trimmedLink}`
      const domain = extractDomain(normalizedUrl)
      setUploading(true)
      try {
        const newEntry = {
          id: `sc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          ownerId: userId,
          ownerUsername: userSlug,
          title: uploadTitle.trim() || domain || 'ลิงก์ใหม่',
          filename: domain || normalizedUrl,
          description: uploadDesc.trim(),
          version: uploadVersion.trim(),
          category: uploadCategory || 'link',
          isPublic: Boolean(uploadIsPublic),
          isLink: true,
          faviconUrl: getFaviconUrl(normalizedUrl),
          url: normalizedUrl,
          publicId: '',
          isMultiPart: false,
          parts: [],
          folder: personalFolder,
          bytes: 0,
          downloads: 0,
          createdAt: new Date().toISOString(),
        }
        const nextList = [newEntry, ...files]
        await saveUserCloudFilesAsync(userId, nextList)
        setFiles(nextList)
        setSelectedId(newEntry.id)
        setShowUploadModal(false)
        onToast?.(`เพิ่มลิงก์ "${newEntry.title}" เป็นไอคอนเรียบร้อยแล้ว!`)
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
        isPublic: Boolean(uploadIsPublic),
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
      onToast?.(`อัปโหลด "${newEntry.title}" เรียบร้อยแล้ว!`)
    } catch (err) {
      onToast?.(err?.message || 'อัปโหลดไฟล์ไม่สำเร็จ')
    } finally {
      uploadAbortRef.current = null
      setUploading(false)
    }
  }

  const openRenameModal = (fileItem) => {
    if (!fileItem) return
    setContextMenu(null)
    setRenameTarget(fileItem)
    setRenameValue(fileItem.title || '')
  }

  const handleRenameSubmit = async (e) => {
    e.preventDefault()
    const cleanTitle = renameValue.trim()
    if (!renameTarget || !cleanTitle || !userId) return
    setRenaming(true)
    try {
      const nextList = files.map((f) =>
        f.id === renameTarget.id ? { ...f, title: cleanTitle } : f
      )
      await saveUserCloudFilesAsync(userId, nextList)
      setFiles(nextList)
      setRenameTarget(null)
      onToast?.(`เปลี่ยนชื่อเป็น "${cleanTitle}" เรียบร้อยแล้ว`)
    } catch (err) {
      onToast?.(err?.message || 'เปลี่ยนชื่อไม่สำเร็จ')
    } finally {
      setRenaming(false)
    }
  }

  const publicDriveUrl = drivePin
    ? `${window.location.origin}${window.location.pathname}#/drive?pin=${encodeURIComponent(drivePin)}`
    : userId
    ? `${window.location.origin}${window.location.pathname}#/drive?u=${encodeURIComponent(userId)}`
    : ''
  const publicCount = useMemo(() => files.filter((f) => f.isPublic === true).length, [files])

  const handleRegenerateDrivePin = async () => {
    if (!userId || rotatingPin) return
    setRotatingPin(true)
    try {
      const nextPin = await regenerateDrivePinAsync(userId)
      setDrivePin(nextPin)
      onToast?.(`เปลี่ยนรหัสไดร์ใหม่เป็น ${nextPin} แล้ว`)
    } catch (err) {
      onToast?.(err?.message || 'เปลี่ยนรหัสไดร์ไม่สำเร็จ')
    } finally {
      setRotatingPin(false)
    }
  }

  const handleTogglePublic = async (fileItem) => {
    if (!fileItem || !userId) return
    const nextPublic = !fileItem.isPublic
    try {
      const nextList = files.map((f) =>
        f.id === fileItem.id ? { ...f, isPublic: nextPublic } : f
      )
      await saveUserCloudFilesAsync(userId, nextList)
      setFiles(nextList)
      onToast?.(
        nextPublic
          ? `เปิดแสดง "${fileItem.title}" ในหน้าไดร์สาธารณะแล้ว`
          : `ซ่อน "${fileItem.title}" เป็นส่วนตัวแล้ว`
      )
    } catch (err) {
      onToast?.(err?.message || 'อัปเดตสถานะการแสดงผลไม่สำเร็จ')
    }
  }

  const handleDeleteFile = async (fileItem) => {
    if (!fileItem || !userId) return
    // ถ้าอยู่ในถังขยะแล้ว -> ลบถาวรทันที
    if (fileItem.deletedAt) {
      if (
        !(await uiConfirm(
          `ลบ "${fileItem.title}" ถาวรทันทีใช่หรือไม่?\n(ลบแล้วไม่สามารถกู้คืนได้)`
        ))
      )
        return
      try {
        const nextList = files.filter((f) => f.id !== fileItem.id)
        await saveUserCloudFilesAsync(userId, nextList)
        setFiles(nextList)
        if (selectedId === fileItem.id) setSelectedId('')
        onToast?.(`ลบ "${fileItem.title}" ถาวรแล้ว`)
      } catch (err) {
        onToast?.(err?.message || 'ลบไฟล์ไม่สำเร็จ')
      }
      return
    }

    // ถ้ายังไม่ได้อยู่ในถังขยะ -> ย้ายไปถังขยะ เก็บไว้ 3 วันก่อนลบถาวรอัตโนมัติ
    if (
      !(await uiConfirm(
        `ย้าย "${fileItem.title}" ไปยังถังขยะ?\n(ระบบจะเก็บไว้ ${TRASH_RETENTION_DAYS} วันก่อนลบถาวรอัตโนมัติ หรือเข้าไปลบถาวรทันทีในถังขยะได้)`
      ))
    )
      return
    try {
      const nowIso = new Date().toISOString()
      const nextList = files.map((f) =>
        f.id === fileItem.id ? { ...f, deletedAt: nowIso, isPublic: false } : f
      )
      await saveUserCloudFilesAsync(userId, nextList)
      setFiles(nextList)
      if (selectedId === fileItem.id) setSelectedId('')
      onToast?.(`ย้าย "${fileItem.title}" ไปถังขยะแล้ว (เก็บไว้ ${TRASH_RETENTION_DAYS} วัน)`)
    } catch (err) {
      onToast?.(err?.message || 'ย้ายไปถังขยะไม่สำเร็จ')
    }
  }

  const handleRestoreFile = async (fileItem) => {
    if (!fileItem || !userId) return
    try {
      const nextList = files.map((f) => {
        if (f.id !== fileItem.id) return f
        const copy = { ...f }
        delete copy.deletedAt
        return copy
      })
      await saveUserCloudFilesAsync(userId, nextList)
      setFiles(nextList)
      onToast?.(`กู้คืน "${fileItem.title}" กลับเข้าคลังเรียบร้อยแล้ว`)
    } catch (err) {
      onToast?.(err?.message || 'กู้คืนไฟล์ไม่สำเร็จ')
    }
  }

  const handleEmptyTrash = async () => {
    if (!userId || !countsByCategory.trash) return
    if (
      !(await uiConfirm(
        `ล้างถังขยะทั้งหมด (${countsByCategory.trash} รายการ) ทันทีใช่หรือไม่?\n(ลบถาวรทั้งหมด ไม่สามารถกู้คืนได้)`
      ))
    )
      return
    try {
      const nextList = files.filter((f) => !f.deletedAt)
      await saveUserCloudFilesAsync(userId, nextList)
      setFiles(nextList)
      setSelectedId('')
      onToast?.('ล้างถังขยะทั้งหมดเรียบร้อยแล้ว')
    } catch (err) {
      onToast?.(err?.message || 'ล้างถังขยะไม่สำเร็จ')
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
        onToast?.(`ดาวน์โหลด "${fileItem.filename}" เรียบร้อยแล้ว!`)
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
              <img
                src={sCloudLogo}
                alt="S-Cloud"
                className="h-11 w-11 rounded-2xl object-cover shadow-sm"
              />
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
            {userId && (
              <button
                type="button"
                onClick={openCreateDropbox}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#0F766E] bg-[#CCFBF1]/70 px-3.5 py-2 text-xs font-extrabold text-[#0F766E] transition hover:bg-[#0F766E] hover:text-white"
              >
                <Inbox className="h-3.5 w-3.5" />
                + รับงาน
              </button>
            )}
            {userId && (
              <button
                type="button"
                onClick={() => setShowShareDriveModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#1B4332] bg-[#FFFDF9] px-3.5 py-2 text-xs font-extrabold text-[#1B4332] transition hover:bg-[#1B4332] hover:text-[#FFFDF9]"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span>หน้าไดร์สาธารณะ</span>
                {drivePin && (
                  <span className="rounded-md bg-[#E6F0EA] px-1.5 py-0.5 font-mono text-[11px] font-black tracking-wider text-[#1B4332]">
                    {drivePin}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={openUpload}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-extrabold text-[#FFFDF9] shadow-xs transition hover:bg-[#143326]"
            >
              <CloudUpload className="h-3.5 w-3.5" />
              อัปโหลด / เพิ่มลิงก์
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

        {/* Category Tabs + Standalone รับงาน Button + Search */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#EFECE4] p-1">
              {CATEGORIES.filter((c) => c.id !== 'dropbox').map((cat) => {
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
              รับงาน ({countsByCategory.dropbox || 0})
            </button>

            <button
              type="button"
              onClick={() => setActiveCategory('trash')}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-extrabold transition ${
                activeCategory === 'trash'
                  ? 'border-[#991B1B] bg-[#991B1B] text-white shadow-xs'
                  : 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B] hover:border-[#991B1B] hover:bg-[#FEE2E2]'
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              ถังขยะ ({countsByCategory.trash || 0})
            </button>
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
              <div className="rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5 shadow-xs">
                {activeCategory === 'trash' && (
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs">
                    <span className="font-bold text-[#991B1B]">
                      ไฟล์ในถังขยะจะถูกลบถาวรอัตโนมัติเมื่อครบ {TRASH_RETENTION_DAYS} วัน (คลิกขวาเพื่อกู้คืนหรือลบถาวรทันที)
                    </span>
                    <button
                      type="button"
                      onClick={handleEmptyTrash}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#991B1B] px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-[#7F1D1D]"
                    >
                      <Trash2 className="h-3 w-3" />
                      ล้างถังขยะทั้งหมด
                    </button>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
                  {filteredFiles.map((item) => {
                    const cat = getCategoryMeta(item.category)
                    const CatIcon = cat.icon
                    const isSelected = selectedFile?.id === item.id
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedId(item.id)}
                        onDoubleClick={() => {
                          if (item.deletedAt) return
                          if (item.isDropbox) openDropboxViewer(item)
                          else handleDownloadFile(item)
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault()
                          setSelectedId(item.id)
                          const menuW = 190
                          const menuH = item.deletedAt ? 115 : 175
                          const x = Math.min(e.clientX, window.innerWidth - menuW - 12)
                          const y = Math.min(e.clientY, window.innerHeight - menuH - 12)
                          setContextMenu({ x: Math.max(8, x), y: Math.max(8, y), item })
                        }}
                        title={
                          item.deletedAt
                            ? `${item.filename} (คลิกขวาเพื่อกู้คืนหรือลบถาวรทันที)`
                            : `${item.filename} (คลิกขวาเพื่อเปลี่ยนชื่อหรือย้ายไปถังขยะ)`
                        }
                        className={`group relative flex flex-col items-center gap-2.5 rounded-2xl border p-3.5 text-center transition ${
                          isSelected
                            ? 'border-[#1B4332] bg-[#E6F0EA]/60 ring-2 ring-[#1B4332]/25'
                            : 'border-transparent bg-transparent hover:border-[#E2DDD2] hover:bg-[#F7F5F0]'
                        }`}
                      >
                        {item.deletedAt ? (
                          <span className="absolute left-2.5 top-2.5 z-10 inline-flex items-center gap-0.5 rounded-full bg-[#991B1B] px-1.5 py-0.5 text-[9px] font-extrabold text-white shadow">
                            {formatTrashRemaining(item.deletedAt)}
                          </span>
                        ) : (
                          <span
                            className={`absolute left-2.5 top-2.5 z-10 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-extrabold shadow ${
                              item.isPublic
                                ? 'bg-[#1B4332] text-[#FFFDF9]'
                                : 'bg-[#E2DDD2] text-[#57534E]'
                            }`}
                            title={item.isPublic ? 'กำลังแสดงในหน้าไดร์สาธารณะ' : 'ซ่อนอยู่ (เห็นเฉพาะคุณ)'}
                          >
                            {item.isPublic ? <Eye className="h-2.5 w-2.5" /> : <EyeOff className="h-2.5 w-2.5" />}
                            {item.isPublic ? 'โชว์' : 'ซ่อน'}
                          </span>
                        )}
                        {item.version && (
                          <span className="absolute right-2.5 top-2.5 z-10 rounded-full bg-[#1C1917]/80 px-1.5 py-0.5 font-mono text-[9px] font-extrabold text-white shadow">
                            v{item.version}
                          </span>
                        )}
                        <div
                          className={`flex h-18 w-18 items-center justify-center rounded-2xl bg-gradient-to-br ${cat.bg} shadow-[inset_0_2px_4px_rgba(255,255,255,0.38),0_10px_20px_rgba(0,0,0,0.18)] transition-transform duration-150 group-hover:-translate-y-1 group-hover:scale-105`}
                        >
                          {item.isLink && item.faviconUrl ? (
                            <img
                              src={item.faviconUrl}
                              alt={item.title}
                              className="h-10 w-10 rounded-xl bg-white/95 p-1 object-contain shadow"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none'
                              }}
                            />
                          ) : (
                            <CatIcon className="h-8 w-8 text-white drop-shadow" />
                          )}
                        </div>
                        <div className="w-full min-w-0">
                          <div className="line-clamp-2 text-xs font-extrabold leading-snug text-[#1C1917]">
                            {item.title}
                          </div>
                          <div className="mt-0.5 truncate font-mono text-[10px] font-semibold text-[#78716C]">
                            {item.isDropbox
                              ? 'โฟลเดอร์รับงาน'
                              : item.bytes > 0
                              ? formatBytes(item.bytes)
                              : item.isLink
                              ? item.filename
                              : cat.label}
                          </div>
                          {item.createdAt && (
                            <div className="truncate text-[9px] font-medium text-[#A8A29E]">
                              {formatShortThaiDate(item.createdAt)}
                            </div>
                          )}
                        </div>
                      </button>
                    )
                  })}
                </div>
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

                {/* Toggle Show / Hide in Public Drive */}
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-[#1C1917]">แสดงในหน้าไดร์สาธารณะ</div>
                    <div className="text-[10px] text-[#78716C]">
                      {selectedFile.isPublic ? 'ผู้เข้าชมลิงก์ไดร์ของคุณจะเห็นไอคอนนี้' : 'ซ่อนอยู่ — เห็นเฉพาะคุณคนเดียว'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleTogglePublic(selectedFile)}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-extrabold transition ${
                      selectedFile.isPublic
                        ? 'bg-[#1B4332] text-[#FFFDF9] hover:bg-[#143326]'
                        : 'border border-[#D6D0C4] bg-white text-[#57534E] hover:border-[#1B4332]'
                    }`}
                  >
                    {selectedFile.isPublic ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                    {selectedFile.isPublic ? 'กำลังโชว์' : 'ซ่อนอยู่'}
                  </button>
                </div>

                {selectedFile.deletedAt ? (
                  <div className="space-y-3">
                    <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs">
                      <div className="font-extrabold text-[#991B1B]">
                        อยู่ในถังขยะ ({formatTrashRemaining(selectedFile.deletedAt)})
                      </div>
                      <div className="mt-1 text-[11px] text-[#7F1D1D]">
                        ลบเมื่อ: {formatThaiDateTime(selectedFile.deletedAt)}
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#991B1B]/80">
                        ระบบจะลบไฟล์นี้ถาวรอัตโนมัติเมื่อครบ {TRASH_RETENTION_DAYS} วัน
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRestoreFile(selectedFile)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1B4332] py-2.5 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326]"
                    >
                      <RotateCcw className="h-4 w-4" />
                      กู้คืนไฟล์กลับเข้าคลัง
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteFile(selectedFile)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] py-2.5 text-xs font-extrabold text-[#991B1B] hover:bg-[#FEE2E2]"
                    >
                      <Trash2 className="h-4 w-4" />
                      ลบถาวรทันที
                    </button>
                  </div>
                ) : selectedFile.isDropbox ? (
                  <div className="space-y-3">
                    <div className="rounded-2xl border border-[#C6DDD0] bg-[#E6F0EA]/60 p-4 text-center">
                      <div className="mb-2 inline-flex items-center gap-1 text-[11px] font-bold text-[#1B4332]">
                        <QrCode className="h-3.5 w-3.5" />
                        เครื่องลูกสแกนหรือใส่ PIN {drivePin || '----'} เพื่อส่งงาน
                      </div>
                      <div className="mx-auto inline-block rounded-xl border border-[#E2DDD2] bg-white p-2">
                        <img
                          src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(
                            publicDriveUrl
                          )}`}
                          alt="Dropbox QR"
                          className="h-36 w-36 rounded"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => openDropboxViewer(selectedFile)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1B4332] py-2.5 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326]"
                    >
                      <Inbox className="h-4 w-4" />
                      เปิดดูงานที่ส่งเข้ามาทั้งหมด
                    </button>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyText(publicDriveUrl, selectedFile.id)}
                        className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] py-2 text-xs font-bold text-[#1C1917] hover:border-[#1B4332]"
                      >
                        {copiedId === selectedFile.id ? (
                          <Check className="h-3.5 w-3.5 text-[#1B4332]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedId === selectedFile.id ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์ส่งงาน'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteFile(selectedFile)}
                        className="inline-flex items-center justify-center rounded-xl border border-[#EAB8B8] bg-[#FEE2E2]/60 px-3 py-2 text-xs font-bold text-[#991B1B] hover:bg-[#FEE2E2]"
                        title="ลบโฟลเดอร์รับงาน"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                <>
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
                  <div className="col-span-2 rounded-xl border border-[#EFECE4] bg-[#F7F5F0] p-2.5">
                    <div className="text-[#78716C]">วันที่อัปโหลด</div>
                    <div className="mt-0.5 font-mono font-extrabold text-[#1C1917]">
                      {formatThaiDateTime(selectedFile.createdAt)}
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
                      <span>กำลังเตรียมไฟล์ดาวน์โหลด...</span>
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
                    {selectedFile.isLink ? <ExternalLink className="h-4 w-4" /> : <Download className="h-4 w-4" />}
                    {downloadingId === selectedFile.id
                      ? `กำลังดาวน์โหลด ${downloadProgress.pct}%...`
                      : selectedFile.isLink
                      ? 'เปิดลิงก์ทันที'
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
                </>
                )}
              </div>
            )}
          </aside>
        </div>
      </div>

      {/* Right-Click Context Menu */}
      {contextMenu && (
        <div
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[70] w-48 overflow-hidden rounded-xl border border-[#D6D0C4] bg-[#FFFDF9] p-1.5 text-xs font-bold text-[#1C1917] shadow-xl"
        >
          <div className="truncate border-b border-[#EFECE4] px-2.5 py-1.5 text-[11px] font-extrabold text-[#78716C]">
            {contextMenu.item.title}
          </div>
          {contextMenu.item.deletedAt ? (
            <>
              <button
                type="button"
                onClick={() => {
                  const target = contextMenu.item
                  setContextMenu(null)
                  handleRestoreFile(target)
                }}
                className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[#1B4332] transition hover:bg-[#E6F0EA]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                กู้คืนไฟล์
              </button>
              <div className="my-1 border-t border-[#EFECE4]" />
              <button
                type="button"
                onClick={() => {
                  const target = contextMenu.item
                  setContextMenu(null)
                  handleDeleteFile(target)
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[#991B1B] transition hover:bg-[#FEE2E2]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                ลบถาวรทันที
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  const target = contextMenu.item
                  setContextMenu(null)
                  handleTogglePublic(target)
                }}
                className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition hover:bg-[#E6F0EA] hover:text-[#1B4332]"
              >
                {contextMenu.item.isPublic ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                {contextMenu.item.isPublic ? 'ซ่อนจากหน้าไดร์' : 'โชว์ในหน้าไดร์'}
              </button>
              <button
                type="button"
                onClick={() => openRenameModal(contextMenu.item)}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition hover:bg-[#E6F0EA] hover:text-[#1B4332]"
              >
                <Pencil className="h-3.5 w-3.5" />
                เปลี่ยนชื่อ
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = contextMenu.item
                  setContextMenu(null)
                  handleDownloadFile(target)
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition hover:bg-[#F7F5F0]"
              >
                <Download className="h-3.5 w-3.5" />
                ดาวน์โหลด
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = contextMenu.item
                  setContextMenu(null)
                  handleCopyText(getShareDownloadUrl(target), target.id)
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition hover:bg-[#F7F5F0]"
              >
                <Copy className="h-3.5 w-3.5" />
                คัดลอกลิงก์
              </button>
              <div className="my-1 border-t border-[#EFECE4]" />
              <button
                type="button"
                onClick={() => {
                  const target = contextMenu.item
                  setContextMenu(null)
                  handleDeleteFile(target)
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[#991B1B] transition hover:bg-[#FEE2E2]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                ย้ายไปถังขยะ
              </button>
            </>
          )}
        </div>
      )}

      {/* Rename Modal */}
      {renameTarget && (
        <div
          onClick={() => !renaming && setRenameTarget(null)}
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleRenameSubmit}
            className="w-full max-w-sm space-y-4 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-5 text-[#1C1917] shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#1B4332]">
                <Pencil className="h-4 w-4" />
                เปลี่ยนชื่อไฟล์
              </h3>
              <button
                type="button"
                disabled={renaming}
                onClick={() => setRenameTarget(null)}
                className="text-[#78716C] hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">ชื่อไฟล์ใหม่ *</label>
              <input
                type="text"
                required
                autoFocus
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={renaming}
                onClick={() => setRenameTarget(null)}
                className="rounded-xl border border-[#D6D0C4] px-4 py-2 text-xs font-bold text-[#57534E]"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={renaming || !renameValue.trim()}
                className="rounded-xl bg-[#1B4332] px-5 py-2 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-50"
              >
                {renaming ? 'กำลังบันทึก...' : 'บันทึกชื่อใหม่'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Share My Public Drive Modal */}
      {showShareDriveModal && (
        <div
          onClick={() => setShowShareDriveModal(false)}
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 text-center text-[#1C1917] shadow-2xl"
          >
            <div className="flex items-center justify-between text-left">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#1B4332]">
                  <Share2 className="h-4 w-4" />
                  หน้าไดร์สาธารณะของ @{userSlug}
                </h3>
                <p className="text-[11px] text-[#78716C]">
                  กำลังเปิดโชว์ {publicCount} จากทั้งหมด {files.length} รายการ (ไม่ต้องล็อกอินก็เข้าดูได้)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowShareDriveModal(false)}
                className="text-[#78716C] hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mx-auto max-w-[230px] rounded-2xl border-2 border-dashed border-[#C6DDD0] bg-[#F7F5F0] px-4 py-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#78716C]">
                รหัสเข้าไดร์ 4 หลัก (DRIVE PIN)
              </div>
              <div className="mt-0.5 flex items-center justify-center gap-2">
                <span className="font-mono text-3xl font-black tracking-[0.25em] text-[#1B4332]">
                  {drivePin || '----'}
                </span>
                <button
                  type="button"
                  disabled={rotatingPin}
                  onClick={handleRegenerateDrivePin}
                  className="rounded-lg border border-[#D6D0C4] bg-white p-1.5 text-[#57534E] hover:border-[#1B4332] hover:text-[#1B4332] disabled:opacity-50"
                  title="สุ่มรหัส 4 หลักใหม่"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${rotatingPin ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            <div className="mx-auto inline-block rounded-2xl border border-[#E2DDD2] bg-white p-3 shadow-xs">
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(
                  publicDriveUrl
                )}`}
                alt="Public Drive QR"
                className="h-48 w-48 rounded-lg"
              />
            </div>

            <div className="space-y-1.5 text-left">
              <div className="text-[10px] font-bold text-[#78716C]">ลิงก์สำหรับทำ Shortcut หน้าจอ (เปิดมาให้กรอกรหัส 4 หลัก)</div>
              <div className="flex items-center gap-1.5">
                <div className="flex-1 truncate rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] px-3 py-2 font-mono text-[11px] text-[#1B4332]">
                  {`${window.location.origin}${window.location.pathname}#/drive`}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyText(
                      `${window.location.origin}${window.location.pathname}#/drive`,
                      'portal-shortcut-url'
                    )
                  }
                  className="shrink-0 rounded-xl border border-[#D6D0C4] bg-[#FFFDF9] px-3 py-2 text-[11px] font-bold text-[#1C1917] hover:border-[#1B4332]"
                >
                  {copiedId === 'portal-shortcut-url' ? 'คัดลอกแล้ว' : 'คัดลอก'}
                </button>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handleCopyText(publicDriveUrl, 'public-drive-url')}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] py-2.5 text-xs font-bold text-[#1C1917] hover:border-[#1B4332]"
              >
                {copiedId === 'public-drive-url' ? (
                  <Check className="h-3.5 w-3.5 text-[#1B4332]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedId === 'public-drive-url' ? 'คัดลอกลิงก์แล้ว' : 'คัดลอกลิงก์ไดร์'}
              </button>
              <a
                href={`${window.location.origin}${window.location.pathname}#/drive`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1B4332] py-2.5 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                เปิดหน้ากรอกรหัสไดร์
              </a>
            </div>

            <a
              href="./Install-S-Cloud-Shortcut.bat"
              download="Install-S-Cloud-Shortcut.bat"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#C6DDD0] bg-[#E6F0EA] py-2 text-xs font-extrabold text-[#1B4332] transition hover:bg-[#1B4332] hover:text-[#FFFDF9]"
            >
              <Download className="h-3.5 w-3.5" />
              ดาวน์โหลดตัวสร้างไอคอนหน้าจอ Desktop (.bat)
            </a>
          </div>
        </div>
      )}

      {/* Create Dropbox Folder Modal */}
      {showCreateDropboxModal && (
        <div
          onClick={() => !creatingDropbox && setShowCreateDropboxModal(false)}
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateDropboxSubmit}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 text-[#1C1917] shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#1B4332]">
                <Inbox className="h-4 w-4" />
                สร้างโฟลเดอร์รับงานจากเครื่องลูก
              </h3>
              <button
                type="button"
                disabled={creatingDropbox}
                onClick={() => setShowCreateDropboxModal(false)}
                className="text-[#78716C] hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-[#57534E]">
              โฟลเดอร์นี้จะไปโผล่ในหน้าไดร์สาธารณะของคุณ (PIN <span className="font-mono font-bold text-[#1B4332]">{drivePin || '----'}</span>) เพื่อให้เครื่องลูกกดส่งภาพแคปหน้าจอหรือวิดีโอพร้อมกรอกชื่อ ชั้น เลขที่เข้ามาได้เลย
            </p>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">ชื่อโฟลเดอร์รับงาน *</label>
              <input
                type="text"
                required
                autoFocus
                value={dropboxTitle}
                onChange={(e) => setDropboxTitle(e.target.value)}
                placeholder="เช่น ส่งงานคาบที่ 1"
                className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">คำชี้แจง / โจทย์งาน (ไม่บังคับ)</label>
              <textarea
                rows={2}
                value={dropboxDesc}
                onChange={(e) => setDropboxDesc(e.target.value)}
                placeholder="เช่น แคปภาพหน้าจอผลงานที่ทำเสร็จแล้วส่งได้เลย"
                className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={creatingDropbox}
                onClick={() => setShowCreateDropboxModal(false)}
                className="rounded-xl border border-[#D6D0C4] px-4 py-2 text-xs font-bold text-[#57534E]"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={creatingDropbox || !dropboxTitle.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-5 py-2 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-50"
              >
                <Inbox className="h-3.5 w-3.5" />
                {creatingDropbox ? 'กำลังสร้าง...' : 'เปิดรับงานทันที'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Dropbox Submissions Gallery Modal */}
      {viewingDropbox && (
        <div
          onClick={() => setViewingDropbox(null)}
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/55 p-3 sm:p-5 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#D6D0C4] bg-[#F7F5F0] text-[#1C1917] shadow-2xl"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DDD2] bg-[#FFFDF9] px-5 py-3.5">
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#1B4332] px-2.5 py-0.5 text-[10px] font-extrabold text-[#FFFDF9]">
                    <Inbox className="h-3 w-3" />
                    รับงานแล้ว {submissions.length} ชิ้น
                  </span>
                  <h3 className="text-base font-extrabold text-[#1C1917]">{viewingDropbox.title}</h3>
                </div>
                {viewingDropbox.description && (
                  <p className="mt-0.5 text-xs text-[#78716C]">{viewingDropbox.description}</p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={loadingSubs}
                  onClick={() => openDropboxViewer(viewingDropbox)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-1.5 text-xs font-bold text-[#1B4332] hover:border-[#1B4332]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingSubs ? 'animate-spin' : ''}`} />
                  รีเฟรชงานใหม่
                </button>
                <button
                  type="button"
                  onClick={() => setViewingDropbox(null)}
                  className="rounded-lg p-1.5 text-[#78716C] hover:bg-[#EFECE4] hover:text-[#1C1917]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {loadingSubs ? (
                <div className="py-16 text-center text-xs font-bold text-[#78716C]">กำลังโหลดงานที่ส่งเข้ามา...</div>
              ) : submissions.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#D6D0C4] bg-[#FFFDF9] py-16 text-center">
                  <Inbox className="mx-auto mb-2 h-8 w-8 text-[#A8A29E]" />
                  <div className="text-sm font-extrabold text-[#1C1917]">ยังไม่มีงานส่งเข้ามาในโฟลเดอร์นี้</div>
                  <p className="mt-1 text-xs text-[#78716C]">
                    ให้เครื่องลูกเข้าหน้าไดร์ PIN <span className="font-mono font-bold text-[#1B4332]">{drivePin || '----'}</span> แล้วกดที่โฟลเดอร์ "{viewingDropbox.title}" เพื่อส่งงานได้เลย
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {submissions.map((sub) => (
                    <div
                      key={sub.id}
                      className="flex flex-col overflow-hidden rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] shadow-xs"
                    >
                      {/* Media preview */}
                      <div className="relative aspect-video bg-[#1C1917]">
                        {sub.mediaType === 'video' ? (
                          <video
                            src={sub.url}
                            controls
                            className="h-full w-full object-contain"
                          />
                        ) : sub.mediaType === 'link' ? (
                          <a
                            href={sub.url}
                            target="_blank"
                            rel="noreferrer"
                            className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#E0F2FE] to-[#DBEAFE] p-4 text-center transition hover:opacity-90"
                          >
                            <Globe className="mb-2 h-9 w-9 text-[#0284C7]" />
                            <div className="line-clamp-2 max-w-full break-all font-mono text-xs font-extrabold text-[#0369A1]">
                              {sub.filename || sub.url}
                            </div>
                          </a>
                        ) : sub.mediaType === 'file' ? (
                          <div className="flex h-full w-full flex-col items-center justify-center bg-[#E6F0EA] p-4 text-center">
                            <FileText className="mb-2 h-10 w-10 text-[#1B4332]" />
                            <div className="line-clamp-2 max-w-full break-all font-mono text-xs font-extrabold text-[#1C1917]">
                              {sub.filename}
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setLightboxSub(sub)}
                            className="h-full w-full cursor-zoom-in"
                            title="คลิกดูภาพขนาดใหญ่"
                          >
                            <img
                              src={sub.url}
                              alt={sub.studentName}
                              className="h-full w-full object-cover"
                            />
                          </button>
                        )}
                        <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                          {sub.mediaType === 'video' && <Video className="h-3 w-3" />}
                          {sub.mediaType === 'file' && <FileText className="h-3 w-3" />}
                          {sub.mediaType === 'link' && <Link2 className="h-3 w-3" />}
                          {sub.mediaType === 'link' ? 'ลิงก์เว็บ' : formatBytes(sub.bytes)}
                        </span>
                      </div>

                      {/* Student metadata */}
                      <div className="flex flex-1 flex-col justify-between p-3.5">
                        <div>
                          <div className="text-sm font-extrabold text-[#1C1917]">{sub.studentName}</div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[#1B4332]">
                            {sub.classLevel && (
                              <span className="rounded bg-[#E6F0EA] px-1.5 py-0.5">ชั้น {sub.classLevel}</span>
                            )}
                            {sub.studentNo && (
                              <span className="rounded bg-[#EFECE4] px-1.5 py-0.5 text-[#57534E]">
                                เลขที่ {sub.studentNo}
                              </span>
                            )}
                          </div>
                          {sub.note && (
                            <p className="mt-1.5 line-clamp-2 text-[11px] text-[#57534E]">{sub.note}</p>
                          )}
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#EFECE4] pt-2.5 text-[10px] text-[#78716C]">
                          <span className="font-mono">
                            {new Date(sub.createdAt).toLocaleTimeString('th-TH', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}{' '}
                            น.
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                if (sub.isMultiPart && sub.parts?.length) {
                                  downloadAndReassembleFileAsync(sub).catch((err) =>
                                    onToast?.(err?.message || 'ดาวน์โหลดไฟล์ไม่สำเร็จ')
                                  )
                                } else if (sub.url) {
                                  window.open(sub.url, '_blank', 'noopener,noreferrer')
                                }
                              }}
                              className="rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-2 py-1 font-bold text-[#1C1917] hover:border-[#1B4332]"
                            >
                              เปิด/โหลด
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSubmission(sub)}
                              className="rounded-lg border border-[#EAB8B8] bg-[#FEE2E2]/60 p-1 text-[#991B1B] hover:bg-[#FEE2E2]"
                              title="ลบงานนี้"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Lightbox for Enlarged Submitted Screenshot */}
      {lightboxSub && (
        <div
          onClick={() => setLightboxSub(null)}
          className="fixed inset-0 z-[85] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[92vh] max-w-5xl overflow-hidden rounded-2xl bg-[#FFFDF9] p-3 shadow-2xl"
          >
            <div className="mb-2 flex items-center justify-between gap-3 px-2">
              <div className="text-xs font-extrabold text-[#1C1917]">
                {lightboxSub.studentName} • ชั้น {lightboxSub.classLevel} เลขที่ {lightboxSub.studentNo}
              </div>
              <button
                type="button"
                onClick={() => setLightboxSub(null)}
                className="rounded-lg p-1 text-[#78716C] hover:bg-[#EFECE4]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={lightboxSub.url}
              alt={lightboxSub.studentName}
              className="max-h-[82vh] max-w-full rounded-xl object-contain"
            />
          </div>
        </div>
      )}

      {/* Upload File Modal */}
      {showUploadModal && (
        <div
          onClick={() => !uploading && setShowUploadModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <form
            onClick={(e) => e.stopPropagation()}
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
                    รองรับ .exe, .zip, .pdf, สคริปต์, รูปภาพ • เลือกหมวดหมู่อัตโนมัติ
                  </div>
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1 text-xs font-bold text-[#57534E]">
                <Link2 className="h-3.5 w-3.5 text-[#1B4332]" />
                หรือวางลิงก์ (เว็บ / Google Drive / ไฟล์ต่างๆ)
              </label>
              <input
                type="text"
                value={linkUrl}
                onChange={(e) => handleLinkInputChange(e.target.value)}
                placeholder="https://... (วางลิงก์แทนการอัปโหลดไฟล์ได้เลย)"
                className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 font-mono text-xs outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">ชื่อแสดงผล *</label>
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
                  <option value="link">ลิงก์ / เว็บ</option>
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

            <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] px-3 py-2.5 text-xs">
              <div>
                <div className="font-extrabold text-[#1C1917]">แสดงในหน้าไดร์สาธารณะทันที</div>
                <div className="text-[10px] text-[#78716C]">ปิดไว้ได้ถ้าต้องการเก็บเป็นส่วนตัวก่อน</div>
              </div>
              <input
                type="checkbox"
                checked={uploadIsPublic}
                onChange={(e) => setUploadIsPublic(e.target.checked)}
                className="h-4 w-4 accent-[#1B4332]"
              />
            </label>

            {uploading && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-bold text-[#1B4332]">
                  <span>กำลังอัปโหลดไฟล์...</span>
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
                disabled={uploading || (!pickedFile && !linkUrl.trim())}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-5 py-2 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-50"
              >
                {linkUrl.trim() && !pickedFile ? (
                  <Link2 className="h-3.5 w-3.5" />
                ) : (
                  <CloudUpload className="h-3.5 w-3.5" />
                )}
                {uploading
                  ? linkUrl.trim() && !pickedFile
                    ? 'กำลังบันทึก...'
                    : `กำลังอัปโหลด ${uploadProgress.pct}%`
                  : linkUrl.trim() && !pickedFile
                  ? 'บันทึกลิงก์'
                  : 'เริ่มอัปโหลด'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
