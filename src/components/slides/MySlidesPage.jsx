import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { uiConfirm } from '../../lib/uiDialog'
import { canUserAccessFeature } from '../../lib/featurePermissions'
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Code2,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Hash,
  ImagePlus,
  Link2,
  Lock,
  Maximize,
  Mic,
  Pencil,
  Play,
  Plus,
  Presentation,
  RotateCcw,
  Save,
  Sparkles,
  Tag,
  Trash2,
  Type,
  X,
} from 'lucide-react'
import {
  CLOUDINARY_CONFIG,
  compressImageToWebPBlobAsync,
  downloadAndReassembleFileAsync,
  formatBytes,
  getUserFolderSlug,
  uploadFileToCloudAsync,
} from '../../lib/scloudStore'
import {
  generateSlideShareCode,
  loadMySlideSubjectsAsync,
  saveMySlideSubjectsAsync,
} from '../../lib/slidesStore'
import SlideAiChatPanel, { DEFAULT_VOICE_SLIDE_SETTINGS } from './SlideAiChatPanel'

const VOICE_SLIDE_STORAGE_KEY = 'gyver_slide_voice_settings_v1'

function loadVoiceSlideSettings() {
  try {
    const raw = localStorage.getItem(VOICE_SLIDE_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : null
    if (parsed && typeof parsed === 'object') {
      return { ...DEFAULT_VOICE_SLIDE_SETTINGS, ...parsed }
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_VOICE_SLIDE_SETTINGS }
}

const SLIDE_THEMES = [
  { id: 'paper', label: 'กระดาษอุ่น', bg: 'bg-[#FFFDF9] text-[#1C1917]' },
  { id: 'forest', label: 'เขียวเข้ม', bg: 'bg-[#1B4332] text-[#FFFDF9]' },
  { id: 'slate', label: 'ดาร์กสเลต', bg: 'bg-[#0F172A] text-white' },
  { id: 'amber', label: 'ครีมทอง', bg: 'bg-[#FEF3C7] text-[#78350F]' },
]

function toEmbedSlideUrl(rawUrl = '') {
  const url = String(rawUrl || '').trim()
  if (!url) return ''
  // Google Slides: /edit -> /embed
  if (url.includes('docs.google.com/presentation')) {
    return url.replace(/\/(edit|pub|preview).*$/i, '/embed?start=false&loop=false&delayms=3000')
  }
  // Canva: add ?embed if missing
  if (url.includes('canva.com/design/')) {
    if (url.includes('embed')) return url
    const base = url.split('?')[0].replace(/\/(edit|watch)$/i, '/view')
    return `${base}?embed`
  }
  return url
}

async function uploadSlideImageAsync(file, folder) {
  const webp = await compressImageToWebPBlobAsync(file, { maxWidth: 1600, quality: 0.85 })
  const formData = new FormData()
  formData.append('file', webp, `${(file.name || 'slide').replace(/\.[^/.]+$/, '')}.webp`)
  formData.append('upload_preset', CLOUDINARY_CONFIG.uploadPreset)
  formData.append('folder', folder)
  const resp = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(CLOUDINARY_CONFIG.cloudName)}/image/upload`,
    { method: 'POST', body: formData }
  )
  const json = await resp.json()
  if (!resp.ok || !json.secure_url) {
    throw new Error(json?.error?.message || 'อัปโหลดภาพสไลด์ไม่สำเร็จ')
  }
  return json.secure_url
}

async function uploadAnySlideFileAsync(file, folder) {
  const name = file.name || 'slide'
  const isImg = file.type?.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(name)
  if (isImg) {
    const url = await uploadSlideImageAsync(file, folder)
    return {
      id: `sl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'image',
      title: name.replace(/\.[^/.]+$/, ''),
      filename: name,
      url,
      bytes: file.size || 0,
    }
  }

  const isHtml = file.type === 'text/html' || /\.html?$/i.test(name)
  if (isHtml) {
    const htmlText = await file.text()
    // ถ้าไฟล์ HTML ไม่เกิน 400KB เก็บ inline เพื่อให้เปิดนำเสนอได้ทันทีและแชร์ได้เร็ว
    if (htmlText.length <= 400 * 1024) {
      return {
        id: `sl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'html',
        title: name.replace(/\.[^/.]+$/, ''),
        filename: name,
        htmlContent: htmlText,
        bytes: file.size || htmlText.length,
      }
    }
    // ถ้าไฟล์ใหญ่ (เช่น มีรูปฝังใน HTML) อัปโหลดเป็น .txt ขึ้นคลาวด์แล้วดึงมาแสดงใน iframe srcDoc
    const txtBlob = new File([htmlText], `${name.replace(/\.[^/.]+$/, '')}.txt`, {
      type: 'text/plain;charset=utf-8',
    })
    const uploaded = await uploadFileToCloudAsync(txtBlob, { folder })
    return {
      id: `sl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'html',
      title: name.replace(/\.[^/.]+$/, ''),
      filename: name,
      url: uploaded.url,
      isMultiPart: Boolean(uploaded.isMultiPart),
      parts: uploaded.parts || [],
      bytes: file.size || uploaded.bytes || 0,
    }
  }

  // PDF, PPTX, PPT หรือไฟล์นำเสนออื่นๆ
  const uploaded = await uploadFileToCloudAsync(file, { folder })
  const isPpt = /\.(pptx?|odp)$/i.test(name)
  const isPdf = /\.pdf$/i.test(name)
  const embedPreviewUrl =
    !uploaded.isMultiPart && uploaded.url
      ? isPpt
        ? `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(uploaded.url)}`
        : isPdf
        ? `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(uploaded.url)}`
        : ''
      : ''

  return {
    id: `sl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind: 'file',
    title: name.replace(/\.[^/.]+$/, ''),
    filename: name,
    url: uploaded.url,
    embedUrl: embedPreviewUrl,
    isMultiPart: Boolean(uploaded.isMultiPart),
    parts: uploaded.parts || [],
    bytes: uploaded.bytes || file.size || 0,
  }
}

export default function MySlidesPage({ currentUser, systemSettings, onBackToBoard, onToast }) {
  const userId = currentUser?.id || ''
  const voiceAccess = useMemo(
    () => canUserAccessFeature('slide-voice', currentUser, systemSettings),
    [currentUser, systemSettings]
  )
  const aiAccess = useMemo(
    () => canUserAccessFeature('slide-ai', currentUser, systemSettings),
    [currentUser, systemSettings]
  )
  const userSlug = useMemo(() => getUserFolderSlug(currentUser), [currentUser])
  const fileInputRef = useRef(null)

  const [decks, setDecks] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState('')
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [uploadingImg, setUploadingImg] = useState(false)

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newSubjectCode, setNewSubjectCode] = useState('')
  const [newCategory, setNewCategory] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [creatingDeck, setCreatingDeck] = useState(false)

  const [showTextModal, setShowTextModal] = useState(false)
  const [textHeading, setTextHeading] = useState('')
  const [textBody, setTextBody] = useState('')
  const [textTheme, setTextTheme] = useState('forest')

  const [showEmbedModal, setShowEmbedModal] = useState(false)
  const [embedUrl, setEmbedUrl] = useState('')
  const [embedLabel, setEmbedLabel] = useState('')

  // Context menu & Rename modal
  const [contextMenu, setContextMenu] = useState(null) // { x, y, slide, idx }
  const [renameTarget, setRenameTarget] = useState(null) // slide
  const [renameValue, setRenameValue] = useState('')

  // Presenter mode
  const [presenting, setPresenting] = useState(false)
  const [presentIdx, setPresentIdx] = useState(0)
  const [showAiChat, setShowAiChat] = useState(false)
  const [showVoiceSettingsModal, setShowVoiceSettingsModal] = useState(false)
  const [voiceSlideSettings, setVoiceSlideSettings] = useState(() => loadVoiceSlideSettings())
  const [draftVoiceSettings, setDraftVoiceSettings] = useState(() => loadVoiceSlideSettings())
  const [remoteHtmlCache, setRemoteHtmlCache] = useState({})
  const htmlIframeRef = useRef(null)

  const saveVoiceSlideSettings = (next) => {
    setVoiceSlideSettings(next)
    try {
      localStorage.setItem(VOICE_SLIDE_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    let active = true
    setLoading(true)
    loadMySlideSubjectsAsync(userId)
      .then((list) => {
        if (!active) return
        setDecks(list)
        if (list.length > 0) setSelectedId(list[0].id)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [userId])

  const activeDeck = useMemo(
    () => decks.find((d) => d.id === selectedId) || null,
    [decks, selectedId]
  )

  const persistDecks = async (nextDecks, toastMsg) => {
    setSaving(true)
    try {
      const saved = await saveMySlideSubjectsAsync(userId, nextDecks)
      setDecks(saved)
      if (toastMsg) onToast?.(toastMsg)
    } catch (err) {
      onToast?.(err?.message || 'บันทึกรายวิชาไม่สำเร็จ')
    } finally {
      setSaving(false)
    }
  }

  // Keyboard navigation in Presenter Mode
  useEffect(() => {
    if (!presenting || !activeDeck) return
    const total = activeDeck.slides?.length || 0
    const onKey = (e) => {
      const tag = String(e.target?.tagName || '').toUpperCase()
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) {
        return
      }
      if (e.key === 'Escape') {
        if (showVoiceSettingsModal) {
          setShowVoiceSettingsModal(false)
          return
        }
        setShowAiChat(false)
        setPresenting(false)
      } else if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault()
        setPresentIdx((i) => Math.min(total - 1, i + 1))
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        setPresentIdx((i) => Math.max(0, i - 1))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [presenting, activeDeck])

  const handleCreateDeck = async (e) => {
    e.preventDefault()
    if (!newTitle.trim() || creatingDeck) return
    setCreatingDeck(true)
    try {
      const created = {
        id: `deck-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        ownerId: userId,
        authorName: currentUser?.name || 'ผู้ใช้งาน',
        title: newTitle.trim(),
        subjectCode: newSubjectCode.trim(),
        category: newCategory.trim(),
        description: newDesc.trim(),
        isPublic: false,
        shareCode: generateSlideShareCode(),
        cloneCount: 0,
        slides: [],
        updatedAt: new Date().toISOString(),
      }
      const next = [created, ...decks]
      await persistDecks(next, `สร้างรายวิชา "${created.title}" เรียบร้อยแล้ว`)
      setSelectedId(created.id)
      setNewTitle('')
      setNewSubjectCode('')
      setNewCategory('')
      setNewDesc('')
      setShowCreateModal(false)
      setMobileSidebarOpen(false)
    } catch (err) {
      onToast?.(err?.message || 'สร้างรายวิชาไม่สำเร็จ')
    } finally {
      setCreatingDeck(false)
    }
  }

  const handleTogglePublic = async (deck) => {
    const nextPublic = !deck.isPublic
    const next = decks.map((d) =>
      d.id === deck.id
        ? {
            ...d,
            isPublic: nextPublic,
            shareCode: d.shareCode || generateSlideShareCode(),
            authorName: d.authorName || currentUser?.name || 'ผู้ใช้งาน',
            updatedAt: new Date().toISOString(),
          }
        : d
    )
    await persistDecks(
      next,
      nextPublic
        ? `เปิดแบ่งปันรายวิชา "${deck.title}" ไปยังคลังสไลด์แบ่งปันแล้ว!`
        : `เปลี่ยนรายวิชา "${deck.title}" เป็นส่วนตัวแล้ว`
    )
  }

  const handleDeleteDeck = async (deck) => {
    if (!(await uiConfirm(`ลบรายวิชา "${deck.title}" และสไลด์ทั้งหมดในวิชานี้?`))) return
    const next = decks.filter((d) => d.id !== deck.id)
    await persistDecks(next, `ลบรายวิชา "${deck.title}" แล้ว`)
    if (selectedId === deck.id) setSelectedId(next[0]?.id || '')
  }

  const appendSlidesToActive = async (newSlides, toastMsg) => {
    if (!activeDeck) return
    const next = decks.map((d) =>
      d.id === activeDeck.id
        ? { ...d, slides: [...(d.slides || []), ...newSlides], updatedAt: new Date().toISOString() }
        : d
    )
    await persistDecks(next, toastMsg)
  }

  const handleUploadImages = async (fileList) => {
    if (!activeDeck || !fileList?.length) return
    setUploadingImg(true)
    try {
      const folder = `${CLOUDINARY_CONFIG.baseFolder}/${userSlug}/slides`
      const createdSlides = []
      for (const f of Array.from(fileList)) {
        const sl = await uploadAnySlideFileAsync(f, folder)
        createdSlides.push(sl)
      }
      await appendSlidesToActive(createdSlides, `เพิ่มไฟล์/สไลด์ ${createdSlides.length} รายการแล้ว`)
    } catch (err) {
      onToast?.(err?.message || 'อัปโหลดไฟล์สไลด์ไม่สำเร็จ')
    } finally {
      setUploadingImg(false)
    }
  }

  const handleAddTextSlide = async (e) => {
    e.preventDefault()
    if (!textHeading.trim() && !textBody.trim()) return
    await appendSlidesToActive(
      [
        {
          id: `sl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'text',
          title: textHeading.trim(),
          body: textBody.trim(),
          theme: textTheme,
        },
      ],
      'เพิ่มสไลด์ข้อความแล้ว'
    )
    setTextHeading('')
    setTextBody('')
    setShowTextModal(false)
  }

  const handleAddEmbedSlide = async (e) => {
    e.preventDefault()
    if (!embedUrl.trim()) return
    const cleanUrl = /^https?:\/\//i.test(embedUrl.trim()) ? embedUrl.trim() : `https://${embedUrl.trim()}`
    await appendSlidesToActive(
      [
        {
          id: `sl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'embed',
          title: embedLabel.trim() || 'สไลด์ออนไลน์',
          url: toEmbedSlideUrl(cleanUrl),
          rawUrl: cleanUrl,
        },
      ],
      'เพิ่มสไลด์ลิงก์ฝังแล้ว'
    )
    setEmbedUrl('')
    setEmbedLabel('')
    setShowEmbedModal(false)
  }

  const handleDeleteSlide = async (slideId) => {
    if (!activeDeck) return
    const next = decks.map((d) =>
      d.id === activeDeck.id
        ? { ...d, slides: (d.slides || []).filter((s) => s.id !== slideId), updatedAt: new Date().toISOString() }
        : d
    )
    await persistDecks(next, 'ลบหน้าสไลด์แล้ว')
  }

  const handleMoveSlide = async (idx, dir) => {
    if (!activeDeck) return
    const list = [...(activeDeck.slides || [])]
    const target = idx + dir
    if (target < 0 || target >= list.length) return
    ;[list[idx], list[target]] = [list[target], list[idx]]
    const next = decks.map((d) => (d.id === activeDeck.id ? { ...d, slides: list } : d))
    await persistDecks(next)
  }

  // Close context menu on outside click / Escape
  useEffect(() => {
    if (!contextMenu) return
    const close = () => setContextMenu(null)
    const onKey = (e) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('click', close)
    window.addEventListener('scroll', close, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [contextMenu])

  const handleOpenContextMenu = (e, slide, idx) => {
    e.preventDefault()
    e.stopPropagation()
    const menuW = 190
    const menuH = 185
    const x = Math.min(Math.max(8, e.clientX), window.innerWidth - menuW - 8)
    const y = Math.min(Math.max(8, e.clientY), window.innerHeight - menuH - 8)
    setContextMenu({ x, y, slide, idx })
  }

  const handleToggleSlideHideFromShare = async (slide) => {
    if (!activeDeck || !slide) return
    const nextHidden = !slide.hiddenFromShare
    const next = decks.map((d) =>
      d.id === activeDeck.id
        ? {
            ...d,
            slides: (d.slides || []).map((s) =>
              s.id === slide.id ? { ...s, hiddenFromShare: nextHidden } : s
            ),
            updatedAt: new Date().toISOString(),
          }
        : d
    )
    await persistDecks(
      next,
      nextHidden
        ? `ซ่อน "${slide.title || slide.filename}" จากการแชร์สาธารณะแล้ว`
        : `แสดง "${slide.title || slide.filename}" ในการแชร์สาธารณะแล้ว`
    )
  }

  const handleRenameSlideSubmit = async (e) => {
    e.preventDefault()
    if (!activeDeck || !renameTarget || !renameValue.trim()) return
    const nextTitle = renameValue.trim()
    const next = decks.map((d) =>
      d.id === activeDeck.id
        ? {
            ...d,
            slides: (d.slides || []).map((s) =>
              s.id === renameTarget.id ? { ...s, title: nextTitle } : s
            ),
            updatedAt: new Date().toISOString(),
          }
        : d
    )
    await persistDecks(next, `เปลี่ยนชื่อเป็น "${nextTitle}" แล้ว`)
    setRenameTarget(null)
    setRenameValue('')
  }

  const handleDownloadSlide = async (sl) => {
    if (!sl) return
    try {
      if (sl.kind === 'html') {
        let html = sl.htmlContent || remoteHtmlCache[sl.id] || ''
        if (!html && sl.isMultiPart && sl.parts?.length) {
          const texts = []
          for (const p of sl.parts) {
            const r = await fetch(p.url)
            texts.push(await r.text())
          }
          html = texts.join('')
        } else if (!html && sl.url) {
          const r = await fetch(sl.url)
          html = await r.text()
        }
        if (!html) throw new Error('ไม่พบเนื้อหาไฟล์ HTML')
        const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = sl.filename || `${sl.title || 'slide'}.html`
        document.body.appendChild(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 5000)
        onToast?.(`ดาวน์โหลด ${a.download} แล้ว`)
      } else if (sl.kind === 'file') {
        await downloadAndReassembleFileAsync(sl)
        onToast?.(`ดาวน์โหลด ${sl.filename || sl.title} แล้ว`)
      } else if (sl.kind === 'image' && sl.url) {
        const r = await fetch(sl.url)
        const blob = await r.blob()
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = sl.filename || `${sl.title || 'slide'}.webp`
        document.body.appendChild(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 5000)
        onToast?.(`ดาวน์โหลด ${a.download} แล้ว`)
      } else if (sl.kind === 'embed' && (sl.rawUrl || sl.url)) {
        window.open(sl.rawUrl || sl.url, '_blank', 'noopener,noreferrer')
      } else if (sl.kind === 'text') {
        const txt = `${sl.title || ''}\n\n${sl.body || ''}`.trim()
        const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `${sl.title || 'slide'}.txt`
        document.body.appendChild(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 5000)
        onToast?.(`ดาวน์โหลด ${a.download} แล้ว`)
      }
    } catch (err) {
      onToast?.(err?.message || 'ดาวน์โหลดไฟล์ไม่สำเร็จ')
    }
  }

  const startPresent = (idx = 0) => {
    if (!activeDeck?.slides?.length) {
      onToast?.('กรุณาเพิ่มหน้าสไลด์อย่างน้อย 1 หน้าก่อนนำเสนอ')
      return
    }
    setPresentIdx(idx)
    setPresenting(true)
  }

  const activeSlide = activeDeck?.slides?.[presentIdx] || null

  const handleVoiceSlideCommand = (action, pageNum = null) => {
    if (!activeDeck?.slides?.length) return
    const total = activeDeck.slides.length

    // ลองควบคุมสไลด์ย่อยภายใน HTML iframe ก่อน (เช่น ปุ่ม "ถัดไป", "ก่อนหน้า", เลขหน้า 1..10)
    if (activeSlide?.kind === 'html' && htmlIframeRef.current) {
      try {
        const doc = htmlIframeRef.current.contentDocument
        const win = htmlIframeRef.current.contentWindow
        if (doc) {
          const buttons = Array.from(doc.querySelectorAll('button, a, [role="button"]')).filter((el) => {
            const style = win?.getComputedStyle?.(el)
            return style && style.display !== 'none' && style.visibility !== 'hidden'
          })

          if (action === 'goto' && Number.isInteger(pageNum) && pageNum >= 1) {
            const targetBtn = buttons.find((el) => el.textContent?.trim() === String(pageNum))
            if (targetBtn && !targetBtn.disabled) {
              targetBtn.click()
              onToast?.(`📄 ไปที่สไลด์หน้า ${pageNum} แล้ว`)
              return
            }
          } else if (action === 'next') {
            const nextBtn = buttons.find((el) => /ถัดไป|ต่อไป|next/i.test(el.textContent || ''))
            if (nextBtn) {
              if (!nextBtn.disabled) {
                nextBtn.click()
                onToast?.('⏭️ เลื่อนไปหน้าถัดไปแล้ว')
                return
              }
            }
          } else if (action === 'prev') {
            const prevBtn = buttons.find((el) => /ก่อนหน้า|ย้อนกลับ|prev|back/i.test(el.textContent || ''))
            if (prevBtn) {
              if (!prevBtn.disabled) {
                prevBtn.click()
                onToast?.('⏮️ ย้อนกลับหน้าก่อนหน้าแล้ว')
                return
              }
            }
          }
        }
      } catch {
        // fallback ไปเลื่อนสไลด์หลักด้านนอก
      }
    }

    // เลื่อนสไลด์หลักของชุด (1 / N)
    if (action === 'next') {
      if (presentIdx < total - 1) {
        setPresentIdx((i) => Math.min(total - 1, i + 1))
        onToast?.(`⏭️ ไปสไลด์ที่ ${presentIdx + 2} / ${total}`)
      } else {
        onToast?.('อยู่หน้าสุดท้ายแล้วครับ')
      }
    } else if (action === 'prev') {
      if (presentIdx > 0) {
        setPresentIdx((i) => Math.max(0, i - 1))
        onToast?.(`⏮️ กลับไปสไลด์ที่ ${presentIdx} / ${total}`)
      } else {
        onToast?.('อยู่หน้าแรกแล้วครับ')
      }
    } else if (action === 'goto' && Number.isInteger(pageNum)) {
      if (pageNum >= 1 && pageNum <= total) {
        setPresentIdx(pageNum - 1)
        onToast?.(`📄 ไปที่สไลด์ ${pageNum} / ${total}`)
      } else {
        onToast?.(`ไม่พบสไลด์หน้า ${pageNum} (มีทั้งหมด ${total} หน้า)`)
      }
    }
  }

  // โหลดไฟล์ HTML ขนาดใหญ่จากคลาวด์เมื่อเปิดนำเสนอ
  useEffect(() => {
    if (!presenting || !activeSlide || activeSlide.kind !== 'html') return
    if (activeSlide.htmlContent || remoteHtmlCache[activeSlide.id]) return
    if (!activeSlide.url && !activeSlide.parts?.length) return
    let cancelled = false
    const loadHtml = async () => {
      try {
        if (activeSlide.isMultiPart && activeSlide.parts?.length) {
          const texts = []
          for (const p of activeSlide.parts) {
            const r = await fetch(p.url)
            texts.push(await r.text())
          }
          if (!cancelled) {
            setRemoteHtmlCache((prev) => ({ ...prev, [activeSlide.id]: texts.join('') }))
          }
        } else if (activeSlide.url) {
          const r = await fetch(activeSlide.url)
          const txt = await r.text()
          if (!cancelled) {
            setRemoteHtmlCache((prev) => ({ ...prev, [activeSlide.id]: txt }))
          }
        }
      } catch {
        // ignore
      }
    }
    loadHtml()
    return () => {
      cancelled = true
    }
  }, [presenting, activeSlide, remoteHtmlCache])

  const openHtmlInNewTab = (slide) => {
    const html = slide?.htmlContent || remoteHtmlCache[slide?.id] || ''
    if (!html) return
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    const blobUrl = URL.createObjectURL(blob)
    window.open(blobUrl, '_blank', 'noopener,noreferrer')
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60000)
  }

  return (
    <div className="fixed inset-0 top-14 z-30 flex bg-[#F7F5F0] text-[#1C1917] select-text">
      {mobileSidebarOpen && (
        <div
          onClick={() => setMobileSidebarOpen(false)}
          className="fixed inset-0 top-14 z-30 bg-black/45 backdrop-blur-xs md:hidden"
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 top-14 z-40 flex w-[85vw] max-w-xs shrink-0 flex-col border-r border-[#E2DDD2] bg-[#EFECE4] shadow-2xl transition-transform duration-200 md:static md:w-72 md:translate-x-0 md:shadow-none ${
          mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-[#E2DDD2] px-4 py-3.5">
          <button
            type="button"
            onClick={onBackToBoard}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534E] hover:text-[#1C1917]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            กลับหน้ากระดาน
          </button>
          <span className="rounded bg-[#1B4332] px-2 py-0.5 text-[10px] font-bold text-[#FFFDF9]">
            สไลด์ของฉัน
          </span>
        </div>

        <div className="p-3">
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1B4332] py-2.5 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326]"
          >
            <Plus className="h-3.5 w-3.5" />
            สร้างรายวิชาใหม่
          </button>
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto px-3 pb-4">
          {loading ? (
            <div className="py-10 text-center text-xs text-[#78716C]">กำลังโหลดรายวิชา...</div>
          ) : decks.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#78716C]">ยังไม่มีรายวิชา</div>
          ) : (
            decks.map((d) => {
              const active = d.id === selectedId
              return (
                <div
                  key={d.id}
                  onClick={() => {
                    setSelectedId(d.id)
                    setMobileSidebarOpen(false)
                  }}
                  className={`group flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition ${
                    active
                      ? 'border-[#1B4332] bg-[#FFFDF9] shadow-xs'
                      : 'border-transparent hover:bg-[#E6E2D8]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {d.subjectCode && (
                        <span className="shrink-0 rounded bg-[#E6F0EA] px-1.5 py-0.5 font-mono text-[9px] font-extrabold text-[#1B4332]">
                          {d.subjectCode}
                        </span>
                      )}
                      <div className="truncate text-xs font-extrabold text-[#1C1917]">{d.title}</div>
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-[10px] text-[#78716C]">
                      <span>{d.slides?.length || 0} สไลด์</span>
                      {d.isPublic && (
                        <span className="inline-flex items-center gap-0.5 font-bold text-[#1B4332]">
                          <Globe className="h-2.5 w-2.5" /> แบ่งปัน
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      handleDeleteDeck(d)
                    }}
                    className="rounded p-1 text-[#A8A29E] opacity-0 hover:bg-[#FEE2E2] hover:text-[#991B1B] group-hover:opacity-100"
                    title="ลบรายวิชา"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )
            })
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto px-4 py-5 sm:px-8 md:py-7">
        {/* Mobile Top Bar */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#E2DDD2] pb-3 md:hidden">
          <button
            type="button"
            onClick={onBackToBoard}
            className="inline-flex items-center gap-1 text-xs font-bold text-[#57534E]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> กลับกระดาน
          </button>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#D6D0C4] bg-[#FFFDF9] px-3 py-1.5 text-xs font-bold text-[#1B4332]"
            >
              <BookOpen className="h-3.5 w-3.5" />
              รายวิชา ({decks.length})
            </button>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1 rounded-lg bg-[#1B4332] px-2.5 py-1.5 text-xs font-bold text-[#FFFDF9]"
            >
              <Plus className="h-3.5 w-3.5" /> สร้างรายวิชา
            </button>
          </div>
        </div>

        {!activeDeck ? (
          <div className="mx-auto max-w-md rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] px-6 py-14 text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E6F0EA] text-[#1B4332]">
              <BookOpen className="h-7 w-7" />
            </div>
            <h2 className="text-base font-extrabold text-[#1C1917]">สไลด์ของฉัน (แยกตามรายวิชา)</h2>
            <p className="mt-1 text-xs text-[#78716C]">
              เริ่มจากการสร้างรายวิชาก่อน แล้วเพิ่มไฟล์สไลด์ (.pptx / .pdf / รูปภาพ) หรือฝังลิงก์ Canva / Google Slides เก็บเป็นหมวดวิชา พร้อมกดแบ่งปันได้ทันที
            </p>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-5 py-2.5 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326]"
            >
              <Plus className="h-4 w-4" />
              สร้างรายวิชาแรก
            </button>
          </div>
        ) : (
          <div className="mx-auto max-w-5xl space-y-5">
            {/* Subject Header */}
            <div className="space-y-4 rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    {activeDeck.subjectCode && (
                      <span className="rounded-lg bg-[#E6F0EA] px-2 py-0.5 font-mono text-xs font-extrabold text-[#1B4332]">
                        {activeDeck.subjectCode}
                      </span>
                    )}
                    <h1 className="text-xl font-extrabold text-[#1C1917]">{activeDeck.title}</h1>
                    {activeDeck.category && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#E2DDD2] bg-[#F7F5F0] px-2.5 py-0.5 text-[11px] font-bold text-[#57534E]">
                        <Tag className="h-3 w-3" />
                        {activeDeck.category}
                      </span>
                    )}
                  </div>
                  {activeDeck.description && (
                    <p className="mt-1 text-xs text-[#78716C]">{activeDeck.description}</p>
                  )}
                </div>

                {/* Share Toggle & Code */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleTogglePublic(activeDeck)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-extrabold transition ${
                      activeDeck.isPublic
                        ? 'border-[#1B4332] bg-[#E6F0EA] text-[#1B4332]'
                        : 'border-[#D6D0C4] bg-[#F7F5F0] text-[#57534E] hover:border-[#1B4332]'
                    }`}
                  >
                    {activeDeck.isPublic ? (
                      <>
                        <Globe className="h-3.5 w-3.5" />
                        แบ่งปันสาธารณะ
                      </>
                    ) : (
                      <>
                        <Lock className="h-3.5 w-3.5" />
                        ส่วนตัว (กดเพื่อแชร์)
                      </>
                    )}
                  </button>

                  {activeDeck.shareCode && (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(activeDeck.shareCode)
                        onToast?.(`คัดลอกรหัสแชร์ #${activeDeck.shareCode} แล้ว`)
                      }}
                      title="คลิกเพื่อคัดลอกรหัสแชร์"
                      className="inline-flex items-center gap-1 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-2.5 py-2 font-mono text-xs font-extrabold text-[#57534E] hover:border-[#1B4332] hover:text-[#1B4332]"
                    >
                      <Hash className="h-3 w-3" />
                      {activeDeck.shareCode}
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-[#EFECE4] pt-3.5">
                <button
                  type="button"
                  disabled={uploadingImg}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold text-[#1C1917] hover:border-[#1B4332]"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-[#1B4332]" />
                  {uploadingImg ? 'กำลังอัปโหลด...' : 'เพิ่มไฟล์ / HTML / ภาพสไลด์'}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,.pdf,.ppt,.pptx,.odp,.html,.htm"
                  multiple
                  onChange={(e) => {
                    handleUploadImages(e.target.files)
                    e.target.value = ''
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => setShowTextModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold text-[#1C1917] hover:border-[#1B4332]"
                >
                  <Type className="h-3.5 w-3.5 text-[#1B4332]" />
                  สไลด์ข้อความ
                </button>
                <button
                  type="button"
                  onClick={() => setShowEmbedModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold text-[#1C1917] hover:border-[#1B4332]"
                >
                  <Link2 className="h-3.5 w-3.5 text-[#1B4332]" />
                  ฝังลิงก์ Canva / Slides
                </button>
                <button
                  type="button"
                  disabled={!activeDeck.slides?.length}
                  onClick={() => startPresent(0)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-45"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  นำเสนอเต็มจอ
                </button>
              </div>
            </div>

            {/* Slides Grid */}
            {!activeDeck.slides?.length ? (
              <div className="rounded-2xl border border-dashed border-[#D6D0C4] bg-[#FFFDF9] py-16 text-center">
                <Presentation className="mx-auto mb-2 h-8 w-8 text-[#A8A29E]" />
                <div className="text-sm font-extrabold text-[#1C1917]">ยังไม่มีสไลด์ในรายวิชานี้</div>
                <p className="mt-1 text-xs text-[#78716C]">
                  กด "เพิ่มไฟล์ / ภาพสไลด์", "สไลด์ข้อความ", หรือ "ฝังลิงก์ Canva / Slides" ด้านบนเพื่อเพิ่มสไลด์ลงในวิชานี้ได้เลย
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5 shadow-xs">
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                  {activeDeck.slides.map((sl, idx) => {
                    const iconBg =
                      sl.kind === 'html'
                        ? 'from-orange-400 to-red-600'
                        : sl.kind === 'file'
                        ? 'from-amber-400 to-orange-600'
                        : sl.kind === 'embed'
                        ? 'from-emerald-400 to-teal-600'
                        : 'from-indigo-400 to-violet-600'

                    return (
                      <button
                        key={sl.id}
                        type="button"
                        onClick={() => startPresent(idx)}
                        onContextMenu={(e) => handleOpenContextMenu(e, sl, idx)}
                        title={`${sl.title || sl.filename || `หน้า ${idx + 1}`} (คลิกเพื่อนำเสนอ • คลิกขวาเพื่อจัดการ)`}
                        className="group relative flex flex-col items-center gap-2.5 rounded-2xl border border-transparent p-3.5 text-center transition hover:border-[#E2DDD2] hover:bg-[#F7F5F0]"
                      >
                        <span className="absolute left-2.5 top-2.5 z-10 rounded-full bg-[#1C1917]/80 px-1.5 py-0.5 font-mono text-[9px] font-extrabold text-white shadow">
                          #{idx + 1}
                        </span>
                        {sl.hiddenFromShare && (
                          <span
                            className="absolute right-2.5 top-2.5 z-10 inline-flex items-center gap-0.5 rounded-full bg-[#E2DDD2] px-1.5 py-0.5 text-[9px] font-extrabold text-[#57534E] shadow"
                            title="สไลด์นี้ถูกซ่อนจากการแชร์สาธารณะ"
                          >
                            <EyeOff className="h-2.5 w-2.5" />
                            ซ่อนแชร์
                          </span>
                        )}

                        {sl.kind === 'image' ? (
                          <div className="h-18 w-18 overflow-hidden rounded-2xl border border-white/60 bg-[#1C1917] shadow-[0_10px_20px_rgba(0,0,0,0.18)] transition-transform duration-150 group-hover:-translate-y-1 group-hover:scale-105">
                            <img src={sl.url} alt={sl.title} className="h-full w-full object-cover" />
                          </div>
                        ) : (
                          <div
                            className={`flex h-18 w-18 items-center justify-center rounded-2xl bg-gradient-to-br ${iconBg} shadow-[inset_0_2px_4px_rgba(255,255,255,0.38),0_10px_20px_rgba(0,0,0,0.18)] transition-transform duration-150 group-hover:-translate-y-1 group-hover:scale-105`}
                          >
                            {sl.kind === 'html' ? (
                              <Code2 className="h-8 w-8 text-white drop-shadow" />
                            ) : sl.kind === 'file' ? (
                              <FileText className="h-8 w-8 text-white drop-shadow" />
                            ) : sl.kind === 'embed' ? (
                              <Link2 className="h-8 w-8 text-white drop-shadow" />
                            ) : (
                              <Type className="h-8 w-8 text-white drop-shadow" />
                            )}
                          </div>
                        )}

                        <div className="w-full min-w-0">
                          <div className="line-clamp-2 text-xs font-extrabold leading-snug text-[#1C1917]">
                            {sl.title || sl.filename || `หน้า ${idx + 1}`}
                          </div>
                          <div className="mt-0.5 truncate font-mono text-[10px] text-[#78716C]">
                            {sl.kind === 'html'
                              ? 'HTML'
                              : sl.kind === 'file'
                              ? sl.bytes > 0
                                ? formatBytes(sl.bytes)
                                : 'ไฟล์'
                              : sl.kind === 'embed'
                              ? 'ลิงก์ฝัง'
                              : sl.kind === 'image'
                              ? 'รูปภาพ'
                              : 'ข้อความ'}
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Modal: Create Subject */}
      {showCreateModal && (
        <div
          onClick={() => !creatingDeck && setShowCreateModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateDeck}
            className="max-h-[90vh] w-full max-w-md space-y-4 overflow-y-auto rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-[#1B4332]">สร้างรายวิชาใหม่</h3>
              <button
                type="button"
                disabled={creatingDeck}
                onClick={() => setShowCreateModal(false)}
                className="text-[#78716C]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">ชื่อรายวิชา *</label>
              <input
                type="text"
                required
                autoFocus
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="เช่น วิทยาการคำนวณ ม.1"
                className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#57534E]">รหัสวิชา (ไม่บังคับ)</label>
                <input
                  type="text"
                  value={newSubjectCode}
                  onChange={(e) => setNewSubjectCode(e.target.value)}
                  placeholder="เช่น ว21104"
                  className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 font-mono text-xs outline-none focus:border-[#1B4332] focus:bg-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#57534E]">หมวดหมู่ / ระดับชั้น</label>
                <input
                  type="text"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  placeholder="เช่น คอมพิวเตอร์ / ม.1"
                  className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">คำอธิบายสั้นๆ (ไม่บังคับ)</label>
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="รายละเอียดหรือคำอธิบายรายวิชา..."
                className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={creatingDeck}
                onClick={() => setShowCreateModal(false)}
                className="rounded-xl border border-[#D6D0C4] px-4 py-2 text-xs font-bold text-[#57534E]"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={creatingDeck || !newTitle.trim()}
                className="rounded-xl bg-[#1B4332] px-5 py-2 text-xs font-extrabold text-[#FFFDF9] disabled:opacity-50"
              >
                {creatingDeck ? 'กำลังสร้าง...' : 'สร้างรายวิชา'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Add Text Slide */}
      {showTextModal && (
        <div
          onClick={() => setShowTextModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleAddTextSlide}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-[#1B4332]">เพิ่มสไลด์ข้อความ</h3>
              <button type="button" onClick={() => setShowTextModal(false)} className="text-[#78716C]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">หัวข้อสไลด์ *</label>
              <input
                type="text"
                required
                autoFocus
                value={textHeading}
                onChange={(e) => setTextHeading(e.target.value)}
                placeholder="เช่น หัวข้อหลักวันนี้"
                className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">เนื้อหา / ประเด็นสำคัญ</label>
              <textarea
                rows={4}
                value={textBody}
                onChange={(e) => setTextBody(e.target.value)}
                placeholder="- ประเด็นที่ 1&#10;- ประเด็นที่ 2"
                className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-bold text-[#57534E]">ธีมสีพื้นหลัง</label>
              <div className="grid grid-cols-4 gap-2">
                {SLIDE_THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTextTheme(t.id)}
                    className={`rounded-xl border px-2 py-2 text-[11px] font-bold transition ${t.bg} ${
                      textTheme === t.id ? 'ring-2 ring-[#1B4332] ring-offset-1' : 'border-[#D6D0C4]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowTextModal(false)}
                className="rounded-xl border border-[#D6D0C4] px-4 py-2 text-xs font-bold text-[#57534E]"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-[#1B4332] px-5 py-2 text-xs font-extrabold text-[#FFFDF9]"
              >
                <Save className="h-3.5 w-3.5" />
                เพิ่มสไลด์
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Add Embed Link Slide */}
      {showEmbedModal && (
        <div
          onClick={() => setShowEmbedModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleAddEmbedSlide}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-[#1B4332]">ฝังลิงก์ Canva / Google Slides</h3>
              <button type="button" onClick={() => setShowEmbedModal(false)} className="text-[#78716C]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">ชื่อหน้าสไลด์</label>
              <input
                type="text"
                value={embedLabel}
                onChange={(e) => setEmbedLabel(e.target.value)}
                placeholder="เช่น สไลด์ Canva บทที่ 1"
                className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">ลิงก์สไลด์ (URL) *</label>
              <input
                type="text"
                required
                autoFocus
                value={embedUrl}
                onChange={(e) => setEmbedUrl(e.target.value)}
                placeholder="https://www.canva.com/design/... หรือ https://docs.google.com/presentation/..."
                className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 font-mono text-xs outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowEmbedModal(false)}
                className="rounded-xl border border-[#D6D0C4] px-4 py-2 text-xs font-bold text-[#57534E]"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#1B4332] px-5 py-2 text-xs font-extrabold text-[#FFFDF9]"
              >
                เพิ่มสไลด์ฝัง
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Right-click Context Menu for Slide Card */}
      {contextMenu &&
        createPortal(
          <div
            style={{ left: contextMenu.x, top: contextMenu.y }}
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed z-[180] w-[190px] overflow-hidden rounded-xl border border-[#D6D0C4] bg-[#FFFDF9] p-1.5 text-[#1C1917] shadow-2xl"
          >
            <div className="truncate border-b border-[#EFECE4] px-2.5 py-1.5 text-[11px] font-extrabold text-[#57534E]">
              {contextMenu.slide.title || `หน้า ${contextMenu.idx + 1}`}
            </div>
            <button
              type="button"
              onClick={() => {
                const targetIdx = contextMenu.idx
                setContextMenu(null)
                startPresent(targetIdx)
              }}
              className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-[#1B4332] hover:bg-[#E6F0EA]"
            >
              <Play className="h-3.5 w-3.5 shrink-0 fill-current" />
              นำเสนอหน้านี้
            </button>
            {activeDeck?.slides?.length > 1 && (
              <div className="flex items-center gap-1 px-1 py-0.5">
                <button
                  type="button"
                  disabled={contextMenu.idx <= 0 || saving}
                  onClick={() => {
                    const i = contextMenu.idx
                    setContextMenu(null)
                    handleMoveSlide(i, -1)
                  }}
                  className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#F7F5F0] py-1 text-[11px] font-bold text-[#57534E] hover:bg-[#EFECE4] disabled:opacity-35"
                >
                  <ChevronLeft className="h-3 w-3" /> ซ้าย
                </button>
                <button
                  type="button"
                  disabled={contextMenu.idx >= activeDeck.slides.length - 1 || saving}
                  onClick={() => {
                    const i = contextMenu.idx
                    setContextMenu(null)
                    handleMoveSlide(i, 1)
                  }}
                  className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#F7F5F0] py-1 text-[11px] font-bold text-[#57534E] hover:bg-[#EFECE4] disabled:opacity-35"
                >
                  ขวา <ChevronRight className="h-3 w-3" />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                const sl = contextMenu.slide
                setContextMenu(null)
                handleToggleSlideHideFromShare(sl)
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-[#1C1917] hover:bg-[#F7F5F0]"
            >
              {contextMenu.slide.hiddenFromShare ? (
                <>
                  <Eye className="h-3.5 w-3.5 shrink-0 text-[#1B4332]" />
                  แสดงในแชร์สาธารณะ
                </>
              ) : (
                <>
                  <EyeOff className="h-3.5 w-3.5 shrink-0 text-[#57534E]" />
                  ซ่อนจากการแชร์
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setRenameTarget(contextMenu.slide)
                setRenameValue(contextMenu.slide.title || '')
                setContextMenu(null)
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-[#1C1917] hover:bg-[#F7F5F0]"
            >
              <Pencil className="h-3.5 w-3.5 shrink-0 text-[#57534E]" />
              เปลี่ยนชื่อ
            </button>
            <button
              type="button"
              onClick={() => {
                const sl = contextMenu.slide
                setContextMenu(null)
                handleDownloadSlide(sl)
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-[#1C1917] hover:bg-[#F7F5F0]"
            >
              <Download className="h-3.5 w-3.5 shrink-0 text-[#1B4332]" />
              ดาวน์โหลด
            </button>
            <div className="my-1 border-t border-[#EFECE4]" />
            <button
              type="button"
              onClick={() => {
                const id = contextMenu.slide.id
                setContextMenu(null)
                handleDeleteSlide(id)
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-[#991B1B] hover:bg-[#FEE2E2]"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" />
              ลบสไลด์
            </button>
          </div>,
          document.body
        )}

      {/* Modal: Rename Slide */}
      {renameTarget && (
        <div
          onClick={() => setRenameTarget(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleRenameSlideSubmit}
            className="w-full max-w-sm space-y-4 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-[#1B4332]">เปลี่ยนชื่อสไลด์</h3>
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="text-[#78716C]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">ชื่อใหม่ *</label>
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
                onClick={() => setRenameTarget(null)}
                className="rounded-xl border border-[#D6D0C4] px-4 py-2 text-xs font-bold text-[#57534E]"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving || !renameValue.trim()}
                className="rounded-xl bg-[#1B4332] px-5 py-2 text-xs font-extrabold text-[#FFFDF9] disabled:opacity-50"
              >
                บันทึกชื่อใหม่
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Fullscreen Presenter Overlay (render ผ่าน Portal เพื่อไม่ให้ซ้อนทับกับ TopBar) */}
      {presenting &&
        activeSlide &&
        createPortal(
          <div className="fixed inset-0 z-[200] flex flex-col bg-[#0F172A] text-white">
            <div className="flex shrink-0 items-center justify-between border-b border-white/10 bg-slate-950/90 px-4 py-2 text-xs">
              <div className="flex min-w-0 items-center gap-2 font-bold">
                <span className="truncate">{activeDeck.title}</span>
                {activeDeck.slides.length > 1 && (
                  <div className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-1.5 py-0.5">
                    <button
                      type="button"
                      disabled={presentIdx <= 0}
                      onClick={() => setPresentIdx((i) => Math.max(0, i - 1))}
                      className="rounded-full p-0.5 hover:bg-white/20 disabled:opacity-30"
                      title="สไลด์ก่อนหน้า"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </button>
                    <span className="px-1 font-mono text-[11px]">
                      {presentIdx + 1} / {activeDeck.slides.length}
                    </span>
                    <button
                      type="button"
                      disabled={presentIdx >= activeDeck.slides.length - 1}
                      onClick={() => setPresentIdx((i) => Math.min(activeDeck.slides.length - 1, i + 1))}
                      className="rounded-full p-0.5 hover:bg-white/20 disabled:opacity-30"
                      title="สไลด์ถัดไป"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {voiceAccess.visible && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!voiceAccess.allowed) {
                        onToast?.(voiceAccess.reason || 'ไม่มีสิทธิ์ใช้งานตั้งค่าเสียงสไลด์')
                        return
                      }
                      setDraftVoiceSettings(voiceSlideSettings)
                      setShowVoiceSettingsModal(true)
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-bold transition ${
                      !voiceAccess.allowed
                        ? 'border-white/15 bg-white/5 text-slate-400 opacity-75 hover:bg-white/10'
                        : voiceSlideSettings.enabled
                        ? 'border-sky-400/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                        : 'border-white/15 bg-white/10 text-slate-300 hover:bg-white/20'
                    }`}
                    title={
                      voiceAccess.allowed
                        ? 'ตั้งค่าคำสั่งเสียงสำหรับเปลี่ยนสไลด์'
                        : voiceAccess.reason || 'จำกัดสิทธิ์การใช้งาน'
                    }
                  >
                    {voiceAccess.allowed ? <Mic className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                    ตั้งค่าเสียงสไลด์
                    {voiceAccess.allowed && (
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          voiceSlideSettings.enabled ? 'bg-emerald-400' : 'bg-slate-500'
                        }`}
                      />
                    )}
                  </button>
                )}
                {aiAccess.visible && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!aiAccess.allowed) {
                        onToast?.(aiAccess.reason || 'ไม่มีสิทธิ์ใช้งานแว่นใหญ่ AI')
                        return
                      }
                      setShowAiChat((v) => !v)
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-bold transition ${
                      !aiAccess.allowed
                        ? 'border-white/15 bg-white/5 text-slate-400 opacity-75 hover:bg-white/10'
                        : showAiChat
                        ? 'border-emerald-400 bg-emerald-500 text-slate-950 shadow-[0_0_16px_rgba(16,185,129,0.45)]'
                        : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                    }`}
                    title={
                      aiAccess.allowed
                        ? 'เปิด/ปิดแผงแชทแว่นใหญ่ AI (หรือพูด "สวัสดีแว่นใหญ่" ได้เลย)'
                        : aiAccess.reason || 'จำกัดสิทธิ์การใช้งาน'
                    }
                  >
                    {aiAccess.allowed ? <Sparkles className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                    แว่นใหญ่ AI
                  </button>
                )}
                {activeSlide.kind === 'embed' && (
                  <a
                    href={activeSlide.rawUrl || activeSlide.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 hover:bg-white/20"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> เปิดแท็บใหม่
                  </a>
                )}
                {activeSlide.kind === 'html' && (activeSlide.htmlContent || remoteHtmlCache[activeSlide.id]) && (
                  <button
                    type="button"
                    onClick={() => openHtmlInNewTab(activeSlide)}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 hover:bg-white/20"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> เปิดแท็บใหม่
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.()
                    else document.exitFullscreen?.()
                  }}
                  className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20"
                  title="เต็มจอ"
                >
                  <Maximize className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAiChat(false)
                    setPresenting(false)
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1 font-bold hover:bg-rose-700"
                >
                  <X className="h-3.5 w-3.5" /> ออก (Esc)
                </button>
              </div>
            </div>

            <div className="flex flex-1 overflow-hidden">
            <div
              className={`relative flex min-w-0 flex-1 items-center justify-center overflow-hidden ${
                activeSlide.kind === 'html' || activeSlide.kind === 'embed' ? 'p-0' : 'p-4 sm:p-8'
              }`}
            >
              {activeSlide.kind === 'image' ? (
                <img
                  src={activeSlide.url}
                  alt={activeSlide.title}
                  className="max-h-full max-w-full rounded-xl object-contain shadow-2xl"
                />
              ) : activeSlide.kind === 'html' ? (
                activeSlide.htmlContent || remoteHtmlCache[activeSlide.id] ? (
                  <iframe
                    ref={htmlIframeRef}
                    key={activeSlide.id}
                    srcDoc={activeSlide.htmlContent || remoteHtmlCache[activeSlide.id]}
                    title={activeSlide.title}
                    sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
                    className="h-full w-full border-0 bg-white"
                    allowFullScreen
                  />
                ) : (
                  <div className="text-sm font-bold text-slate-300">กำลังโหลดหน้า HTML...</div>
                )
              ) : activeSlide.kind === 'file' ? (
                activeSlide.embedUrl ? (
                  <iframe
                    key={activeSlide.id}
                    src={activeSlide.embedUrl}
                    title={activeSlide.title}
                    className="h-full w-full rounded-xl border border-white/15 bg-white shadow-2xl"
                    allowFullScreen
                  />
                ) : (
                  <div className="max-w-md space-y-4 rounded-2xl border border-white/15 bg-white/10 p-8 text-center backdrop-blur-md">
                    <FileText className="mx-auto h-12 w-12 text-emerald-300" />
                    <div className="text-lg font-extrabold">{activeSlide.filename || activeSlide.title}</div>
                    {activeSlide.bytes > 0 && (
                      <div className="font-mono text-xs text-slate-300">{formatBytes(activeSlide.bytes)}</div>
                    )}
                    <button
                      type="button"
                      onClick={() => downloadAndReassembleFileAsync(activeSlide).catch(() => {})}
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-extrabold text-white hover:bg-emerald-600"
                    >
                      <Download className="h-4 w-4" />
                      ดาวน์โหลดไฟล์สไลด์
                    </button>
                  </div>
                )
              ) : activeSlide.kind === 'embed' ? (
                <iframe
                  key={activeSlide.id}
                  src={activeSlide.url}
                  title={activeSlide.title}
                  className="h-full w-full border-0 bg-white"
                  allowFullScreen
                />
              ) : (
                (() => {
                  const tm = SLIDE_THEMES.find((t) => t.id === activeSlide.theme) || SLIDE_THEMES[0]
                  return (
                    <div
                      className={`flex h-full max-h-[82vh] w-full max-w-5xl flex-col justify-center rounded-3xl p-8 shadow-2xl sm:p-16 ${tm.bg}`}
                    >
                      <h2 className="text-3xl font-black leading-tight sm:text-5xl">{activeSlide.title}</h2>
                      {activeSlide.body && (
                        <p className="mt-6 whitespace-pre-line text-lg leading-relaxed opacity-90 sm:text-2xl">
                          {activeSlide.body}
                        </p>
                      )}
                    </div>
                  )
                })()
              )}

            </div>

            {(voiceAccess.allowed || aiAccess.allowed) && (
              <SlideAiChatPanel
                showChatPanel={aiAccess.allowed && showAiChat}
                onOpenChatPanel={() => {
                  if (aiAccess.allowed) setShowAiChat(true)
                }}
                onClose={() => setShowAiChat(false)}
                onVoiceSlideCommand={voiceAccess.allowed ? handleVoiceSlideCommand : undefined}
                voiceSlideSettings={
                  voiceAccess.allowed
                    ? voiceSlideSettings
                    : { ...voiceSlideSettings, enabled: false }
                }
                currentUser={currentUser}
                activeDeck={activeDeck}
                activeSlide={activeSlide}
                presentIdx={presentIdx}
                remoteHtmlCache={remoteHtmlCache}
                onToast={onToast}
              />
            )}
            </div>

            {/* Modal ตั้งค่าคำสั่งเสียงเปลี่ยนสไลด์ */}
            {showVoiceSettingsModal && (
              <div
                onClick={() => setShowVoiceSettingsModal(false)}
                className="fixed inset-0 z-[240] flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
              >
                <form
                  onClick={(e) => e.stopPropagation()}
                  onSubmit={(e) => {
                    e.preventDefault()
                    saveVoiceSlideSettings(draftVoiceSettings)
                    setShowVoiceSettingsModal(false)
                    onToast?.('บันทึกการตั้งค่าเสียงเปลี่ยนสไลด์แล้ว')
                  }}
                  className="w-full max-w-md space-y-4 rounded-2xl border border-white/15 bg-[#0F172A] p-5 text-white shadow-2xl"
                >
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <div className="flex items-center gap-2">
                      <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300">
                        <Mic className="h-4 w-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-extrabold text-white">ตั้งค่าเสียงเปลี่ยนสไลด์</h3>
                        <p className="text-[11px] text-slate-400">กำหนดคำสั่งเสียงสำหรับเลื่อนสไลด์ (0 โควตา AI)</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowVoiceSettingsModal(false)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Enable toggle */}
                  <div className="space-y-2.5">
                    <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5">
                      <div>
                        <div className="text-xs font-bold text-white">เปิดสั่งเลื่อนสไลด์ด้วยเสียง</div>
                        <div className="text-[10px] text-slate-400">พูดคำสั่งด้านล่างเพื่อเปลี่ยนหน้าสไลด์ทันที</div>
                      </div>
                      <input
                        type="checkbox"
                        checked={draftVoiceSettings.enabled}
                        onChange={(e) =>
                          setDraftVoiceSettings((prev) => ({ ...prev, enabled: e.target.checked }))
                        }
                        className="h-4 w-4 accent-emerald-500"
                      />
                    </label>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2">
                        <span className="text-[11px] font-bold text-slate-200">เสียงติ๊งยืนยัน</span>
                        <input
                          type="checkbox"
                          checked={draftVoiceSettings.playChime}
                          onChange={(e) =>
                            setDraftVoiceSettings((prev) => ({ ...prev, playChime: e.target.checked }))
                          }
                          className="h-4 w-4 accent-emerald-500"
                        />
                      </label>
                      <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2">
                        <span className="text-[11px] font-bold text-slate-200">สั่ง &quot;หน้าที่ N&quot; / &quot;ไปหน้าที่ N&quot;</span>
                        <input
                          type="checkbox"
                          checked={draftVoiceSettings.allowGotoPage}
                          onChange={(e) =>
                            setDraftVoiceSettings((prev) => ({ ...prev, allowGotoPage: e.target.checked }))
                          }
                          className="h-4 w-4 accent-emerald-500"
                        />
                      </label>
                    </div>
                  </div>

                  {/* Custom Keywords */}
                  <div className="space-y-3">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-emerald-300">
                        คำสั่งไปหน้าถัดไป (คั่นด้วยลูกน้ำ ,)
                      </label>
                      <textarea
                        rows={2}
                        value={draftVoiceSettings.nextKeywords}
                        onChange={(e) =>
                          setDraftVoiceSettings((prev) => ({ ...prev, nextKeywords: e.target.value }))
                        }
                        placeholder="เช่น สไลด์ต่อไป, หน้าต่อไป, ถัดไป"
                        className="w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-400"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-amber-300">
                        คำสั่งย้อนกลับหน้าก่อน (คั่นด้วยลูกน้ำ ,)
                      </label>
                      <textarea
                        rows={2}
                        value={draftVoiceSettings.prevKeywords}
                        onChange={(e) =>
                          setDraftVoiceSettings((prev) => ({ ...prev, prevKeywords: e.target.value }))
                        }
                        placeholder="เช่น สไลด์ก่อนหน้า, หน้าก่อนหน้า, ย้อนกลับ"
                        className="w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-amber-400"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-sky-300">
                        คำสั่งกระโดดไปหน้าที่ N (คั่นด้วยลูกน้ำ ,) — ตามด้วยเลขหน้า เช่น หน้าที่ 8
                      </label>
                      <textarea
                        rows={2}
                        value={draftVoiceSettings.gotoKeywords ?? DEFAULT_VOICE_SLIDE_SETTINGS.gotoKeywords}
                        onChange={(e) =>
                          setDraftVoiceSettings((prev) => ({ ...prev, gotoKeywords: e.target.value }))
                        }
                        placeholder="เช่น หน้าที่, หน้า, สไลด์ที่, สไลด์, ไปหน้าที่, เปิดหน้า"
                        className="w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-sky-400"
                      />
                    </div>
                  </div>

                  {/* Footer Actions */}
                  <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-3">
                    <button
                      type="button"
                      onClick={() => setDraftVoiceSettings({ ...DEFAULT_VOICE_SLIDE_SETTINGS })}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-300 hover:bg-white/10 hover:text-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> ค่าเริ่มต้น
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowVoiceSettingsModal(false)}
                        className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-bold text-slate-300 hover:bg-white/10"
                      >
                        ยกเลิก
                      </button>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                      >
                        <Save className="h-3.5 w-3.5" /> บันทึก
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  )
}
