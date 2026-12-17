import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeft,
  CloudUpload,
  Code2,
  Download,
  ExternalLink,
  Globe,
  Hash,
  Link2,
  Lock,
  Maximize,
  Pencil,
  Play,
  Plus,
  Search,
  Tag,
  Terminal,
  Trash2,
  X,
} from 'lucide-react'
import {
  CLOUDINARY_CONFIG,
  formatBytes,
  getUserFolderSlug,
  uploadFileToCloudAsync,
} from '../../lib/scloudStore'
import {
  generateProgramShareCode,
  loadMyProgramsAsync,
  saveMyProgramsAsync,
} from '../../lib/programsStore'

export default function MyProgramsPage({ currentUser, onBackToBoard, onToast }) {
  const userId = currentUser?.id || ''
  const userSlug = useMemo(() => getUserFolderSlug(currentUser), [currentUser])
  const fileInputRef = useRef(null)

  const [programs, setPrograms] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('ALL')

  // Add Program Modal
  const [showAddModal, setShowAddModal] = useState(false)
  const [addMode, setAddMode] = useState('file') // 'file' | 'code' | 'link'
  const [newTitle, setNewTitle] = useState('')
  const [newCategory, setNewCategory] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [pickedFile, setPickedFile] = useState(null)
  const [pastedCode, setPastedCode] = useState('')
  const [linkUrl, setLinkUrl] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Context Menu & Rename
  const [contextMenu, setContextMenu] = useState(null) // { x, y, prog }
  const [renameTarget, setRenameTarget] = useState(null)
  const [renameValue, setRenameValue] = useState('')

  // Runner Overlay
  const [runningProg, setRunningProg] = useState(null)
  const [remoteHtmlCache, setRemoteHtmlCache] = useState({})

  useEffect(() => {
    let active = true
    setLoading(true)
    loadMyProgramsAsync(userId)
      .then((list) => {
        if (!active) return
        setPrograms(list)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [userId])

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

  useEffect(() => {
    if (!runningProg) return
    const onKey = (e) => {
      if (e.key === 'Escape') setRunningProg(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [runningProg])

  // โหลดโค้ด HTML ขนาดใหญ่จากคลาวด์เมื่อเปิดรัน
  useEffect(() => {
    if (!runningProg || runningProg.kind !== 'html') return
    if (runningProg.htmlContent || remoteHtmlCache[runningProg.id]) return
    if (!runningProg.url && !runningProg.parts?.length) return
    let cancelled = false
    const loadHtml = async () => {
      try {
        if (runningProg.isMultiPart && runningProg.parts?.length) {
          const texts = []
          for (const p of runningProg.parts) {
            const r = await fetch(p.url)
            texts.push(await r.text())
          }
          if (!cancelled) {
            setRemoteHtmlCache((prev) => ({ ...prev, [runningProg.id]: texts.join('') }))
          }
        } else if (runningProg.url) {
          const r = await fetch(runningProg.url)
          const txt = await r.text()
          if (!cancelled) {
            setRemoteHtmlCache((prev) => ({ ...prev, [runningProg.id]: txt }))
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
  }, [runningProg, remoteHtmlCache])

  const persistPrograms = async (nextList, toastMsg) => {
    setSaving(true)
    try {
      const saved = await saveMyProgramsAsync(userId, nextList)
      setPrograms(saved)
      if (toastMsg) onToast?.(toastMsg)
    } catch (err) {
      onToast?.(err?.message || 'บันทึกโปรแกรมไม่สำเร็จ')
    } finally {
      setSaving(false)
    }
  }

  const categories = useMemo(() => {
    const set = new Set()
    programs.forEach((p) => {
      if (p.category?.trim()) set.add(p.category.trim())
    })
    return Array.from(set)
  }, [programs])

  const filteredPrograms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return programs.filter((p) => {
      if (selectedCategory !== 'ALL' && (p.category || '').trim() !== selectedCategory) {
        return false
      }
      if (!q) return true
      return (
        (p.title || '').toLowerCase().includes(q) ||
        (p.filename || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (p.shareCode || '').toLowerCase().includes(q)
      )
    })
  }, [programs, searchQuery, selectedCategory])

  const resetAddForm = () => {
    setNewTitle('')
    setNewCategory('')
    setNewDesc('')
    setPickedFile(null)
    setPastedCode('')
    setLinkUrl('')
    setAddMode('file')
  }

  const handleAddProgram = async (e) => {
    e.preventDefault()
    if (!newTitle.trim() || submitting) return
    setSubmitting(true)
    try {
      const id = `prog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      const folder = `${CLOUDINARY_CONFIG.baseFolder}/${userSlug}/programs`
      let item = null

      if (addMode === 'file') {
        if (!pickedFile) throw new Error('กรุณาเลือกไฟล์โปรแกรม (.html / .htm)')
        const htmlText = await pickedFile.text()
        const bytes = pickedFile.size || htmlText.length
        if (htmlText.length <= 400 * 1024) {
          item = {
            id,
            kind: 'html',
            ownerId: userId,
            authorName: currentUser?.name || 'ผู้ใช้งาน',
            title: newTitle.trim(),
            filename: pickedFile.name,
            category: newCategory.trim(),
            description: newDesc.trim(),
            htmlContent: htmlText,
            bytes,
            isPublic: false,
            shareCode: generateProgramShareCode(),
            cloneCount: 0,
            updatedAt: new Date().toISOString(),
          }
        } else {
          const txtBlob = new File([htmlText], `${pickedFile.name.replace(/\.[^/.]+$/, '')}.txt`, {
            type: 'text/plain;charset=utf-8',
          })
          const uploaded = await uploadFileToCloudAsync(txtBlob, { folder })
          item = {
            id,
            kind: 'html',
            ownerId: userId,
            authorName: currentUser?.name || 'ผู้ใช้งาน',
            title: newTitle.trim(),
            filename: pickedFile.name,
            category: newCategory.trim(),
            description: newDesc.trim(),
            url: uploaded.url,
            isMultiPart: Boolean(uploaded.isMultiPart),
            parts: uploaded.parts || [],
            bytes,
            isPublic: false,
            shareCode: generateProgramShareCode(),
            cloneCount: 0,
            updatedAt: new Date().toISOString(),
          }
        }
      } else if (addMode === 'code') {
        if (!pastedCode.trim()) throw new Error('กรุณาวางโค้ด HTML / CSS / JS')
        const htmlText = pastedCode
        const bytes = new Blob([htmlText]).size
        if (htmlText.length <= 400 * 1024) {
          item = {
            id,
            kind: 'html',
            ownerId: userId,
            authorName: currentUser?.name || 'ผู้ใช้งาน',
            title: newTitle.trim(),
            filename: `${newTitle.trim().replace(/\s+/g, '_')}.html`,
            category: newCategory.trim(),
            description: newDesc.trim(),
            htmlContent: htmlText,
            bytes,
            isPublic: false,
            shareCode: generateProgramShareCode(),
            cloneCount: 0,
            updatedAt: new Date().toISOString(),
          }
        } else {
          const txtBlob = new File([htmlText], 'program.txt', { type: 'text/plain;charset=utf-8' })
          const uploaded = await uploadFileToCloudAsync(txtBlob, { folder })
          item = {
            id,
            kind: 'html',
            ownerId: userId,
            authorName: currentUser?.name || 'ผู้ใช้งาน',
            title: newTitle.trim(),
            filename: `${newTitle.trim().replace(/\s+/g, '_')}.html`,
            category: newCategory.trim(),
            description: newDesc.trim(),
            url: uploaded.url,
            isMultiPart: Boolean(uploaded.isMultiPart),
            parts: uploaded.parts || [],
            bytes,
            isPublic: false,
            shareCode: generateProgramShareCode(),
            cloneCount: 0,
            updatedAt: new Date().toISOString(),
          }
        }
      } else {
        if (!linkUrl.trim()) throw new Error('กรุณาวางลิงก์เว็บโปรแกรม')
        const cleanUrl = /^https?:\/\//i.test(linkUrl.trim())
          ? linkUrl.trim()
          : `https://${linkUrl.trim()}`
        item = {
          id,
          kind: 'link',
          ownerId: userId,
          authorName: currentUser?.name || 'ผู้ใช้งาน',
          title: newTitle.trim(),
          category: newCategory.trim(),
          description: newDesc.trim(),
          url: cleanUrl,
          isPublic: false,
          shareCode: generateProgramShareCode(),
          cloneCount: 0,
          updatedAt: new Date().toISOString(),
        }
      }

      await persistPrograms([item, ...programs], `เพิ่มโปรแกรม "${item.title}" เรียบร้อยแล้ว`)
      resetAddForm()
      setShowAddModal(false)
    } catch (err) {
      onToast?.(err?.message || 'เพิ่มโปรแกรมไม่สำเร็จ')
    } finally {
      setSubmitting(false)
    }
  }

  const handleTogglePublic = async (prog) => {
    const nextPublic = !prog.isPublic
    const next = programs.map((p) =>
      p.id === prog.id
        ? {
            ...p,
            isPublic: nextPublic,
            shareCode: p.shareCode || generateProgramShareCode(),
            authorName: p.authorName || currentUser?.name || 'ผู้ใช้งาน',
            updatedAt: new Date().toISOString(),
          }
        : p
    )
    await persistPrograms(
      next,
      nextPublic
        ? `เปิดแบ่งปัน "${prog.title}" ไปยังคลังโปรแกรมแบ่งปันแล้ว!`
        : `เปลี่ยน "${prog.title}" เป็นส่วนตัวแล้ว`
    )
  }

  const handleDeleteProgram = async (prog) => {
    if (!window.confirm(`ลบโปรแกรม "${prog.title}"?`)) return
    const next = programs.filter((p) => p.id !== prog.id)
    await persistPrograms(next, `ลบโปรแกรม "${prog.title}" แล้ว`)
  }

  const handleRenameSubmit = async (e) => {
    e.preventDefault()
    if (!renameTarget || !renameValue.trim()) return
    const nextTitle = renameValue.trim()
    const next = programs.map((p) =>
      p.id === renameTarget.id ? { ...p, title: nextTitle, updatedAt: new Date().toISOString() } : p
    )
    await persistPrograms(next, `เปลี่ยนชื่อเป็น "${nextTitle}" แล้ว`)
    setRenameTarget(null)
    setRenameValue('')
  }

  const getProgramHtmlAsync = async (prog) => {
    let html = prog.htmlContent || remoteHtmlCache[prog.id] || ''
    if (!html && prog.isMultiPart && prog.parts?.length) {
      const texts = []
      for (const p of prog.parts) {
        const r = await fetch(p.url)
        texts.push(await r.text())
      }
      html = texts.join('')
    } else if (!html && prog.url) {
      const r = await fetch(prog.url)
      html = await r.text()
    }
    return html
  }

  const handleDownloadProgram = async (prog) => {
    try {
      if (prog.kind === 'link') {
        window.open(prog.url, '_blank', 'noopener,noreferrer')
        return
      }
      const html = await getProgramHtmlAsync(prog)
      if (!html) throw new Error('ไม่พบโค้ดโปรแกรม')
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = prog.filename || `${prog.title || 'program'}.html`
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 5000)
      onToast?.(`ดาวน์โหลด ${a.download} แล้ว`)
    } catch (err) {
      onToast?.(err?.message || 'ดาวน์โหลดไม่สำเร็จ')
    }
  }

  const openHtmlInNewTab = (prog) => {
    const html = prog?.htmlContent || remoteHtmlCache[prog?.id] || ''
    if (!html) return
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    const blobUrl = URL.createObjectURL(blob)
    window.open(blobUrl, '_blank', 'noopener,noreferrer')
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60000)
  }

  const handleOpenContextMenu = (e, prog) => {
    e.preventDefault()
    e.stopPropagation()
    const menuW = 195
    const menuH = 195
    const x = Math.min(Math.max(8, e.clientX), window.innerWidth - menuW - 8)
    const y = Math.min(Math.max(8, e.clientY), window.innerHeight - menuH - 8)
    setContextMenu({ x, y, prog })
  }

  return (
    <div className="fixed inset-0 top-14 z-30 overflow-y-auto bg-[#F7F5F0] text-[#1C1917] select-text">
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-8">
        {/* Header */}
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
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#1B4332] text-[#FFFDF9] shadow-sm">
                <Code2 className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold tracking-tight text-[#1C1917] sm:text-2xl">
                  โปรแกรมของฉัน
                </h1>
                <p className="text-xs text-[#78716C]">
                  เก็บและเปิดรันโปรแกรมที่เขียนไว้ (เช่น หน้าจำลอง VS Code, เว็บแอป HTML/JS, หรือลิงก์โปรแกรม) พร้อมกดแบ่งปันได้ทันที
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-4 py-2.5 text-xs font-extrabold text-[#FFFDF9] shadow-sm transition hover:bg-[#143326]"
          >
            <Plus className="h-4 w-4" />
            เพิ่มโปรแกรมใหม่
          </button>
        </div>

        {/* Search & Category Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCategory('ALL')}
              className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                selectedCategory === 'ALL'
                  ? 'bg-[#1B4332] text-[#FFFDF9]'
                  : 'border border-[#D6D0C4] bg-[#FFFDF9] text-[#57534E] hover:border-[#1B4332]'
              }`}
            >
              ทั้งหมด ({programs.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold transition ${
                  selectedCategory === cat
                    ? 'bg-[#1B4332] text-[#FFFDF9]'
                    : 'border border-[#D6D0C4] bg-[#FFFDF9] text-[#57534E] hover:border-[#1B4332]'
                }`}
              >
                <Tag className="h-3 w-3" />
                {cat}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78716C]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาชื่อโปรแกรม, หมวดหมู่, รหัส..."
              className="w-full rounded-xl border border-[#D6D0C4] bg-[#FFFDF9] py-2 pl-9 pr-3 text-xs font-semibold outline-none focus:border-[#1B4332]"
            />
          </div>
        </div>

        {/* Grid */}
        {loading ? (
          <div className="py-20 text-center text-xs font-bold text-[#78716C]">กำลังโหลดโปรแกรม...</div>
        ) : filteredPrograms.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#D6D0C4] bg-[#FFFDF9] py-16 text-center">
            <Terminal className="mx-auto mb-2.5 h-9 w-9 text-[#A8A29E]" />
            <div className="text-sm font-extrabold text-[#1C1917]">
              {programs.length === 0 ? 'ยังไม่มีโปรแกรมในคลังของคุณ' : 'ไม่พบโปรแกรมที่ตรงกับการค้นหา'}
            </div>
            <p className="mt-1 text-xs text-[#78716C]">
              กด "+ เพิ่มโปรแกรมใหม่" เพื่ออัปโหลดไฟล์ .html วางโค้ด หรือวางลิงก์เว็บแอปที่เขียนไว้ได้เลย
            </p>
            {programs.length === 0 && (
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-5 py-2.5 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326]"
              >
                <Plus className="h-4 w-4" />
                เพิ่มโปรแกรมแรก
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredPrograms.map((p) => (
              <div
                key={p.id}
                onContextMenu={(e) => handleOpenContextMenu(e, p)}
                className="flex flex-col overflow-hidden rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] shadow-xs transition hover:border-[#1B4332]/50 hover:shadow-sm"
              >
                {/* Card Visual Banner */}
                <button
                  type="button"
                  onClick={() => setRunningProg(p)}
                  title="คลิกเพื่อเปิดรันโปรแกรม (หรือคลิกขวาเพื่อจัดการ)"
                  className={`relative flex aspect-[16/8] w-full flex-col items-center justify-center p-4 text-center transition ${
                    p.kind === 'link'
                      ? 'bg-[#E6F0EA] text-[#1B4332] hover:bg-[#D6E8DD]'
                      : 'bg-[#0F172A] text-white hover:bg-[#1E293B]'
                  }`}
                >
                  {p.kind === 'link' ? (
                    <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1B4332] text-[#FFFDF9] shadow-md">
                      <Link2 className="h-6 w-6" />
                    </div>
                  ) : (
                    <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#F97316] to-[#DC2626] shadow-md ring-2 ring-white/20">
                      <svg viewBox="0 0 32 32" className="h-7 w-7" fill="none" aria-hidden="true">
                        <path d="M5 3h22l-2 22-9 3-9-3L5 3z" fill="#E34F26" />
                        <path d="M16 5h9l-1.6 18.2L16 25.5V5z" fill="#EF652A" />
                        <path
                          d="M16 11.5h-4.7l.3 3.2H16v3.1h-4.1l.3 2.5 3.8 1.1v3.2l-6.6-1.9-.5-6.2h-.1l-.4-5.1L8 8.4h8v3.1zm0 0h5.4l.3-3.1H16v3.1zm0 6.3v3.2l3.8-1.1.4-4.2H16v2.1h2.1l-.2 2.1-1.9.5v-2.6z"
                          fill="#FFFFFF"
                        />
                      </svg>
                    </div>
                  )}
                  <div className="line-clamp-1 text-sm font-extrabold">{p.title}</div>
                  {p.filename && (
                    <div className="mt-0.5 font-mono text-[10px] opacity-75">{p.filename}</div>
                  )}
                  <span
                    className={`absolute left-2.5 top-2.5 rounded-full px-2 py-0.5 font-mono text-[9px] font-extrabold ${
                      p.kind === 'link'
                        ? 'bg-[#1B4332] text-[#FFFDF9]'
                        : 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
                    }`}
                  >
                    {p.kind === 'link' ? 'WEB APP' : 'HTML / JS'}
                  </span>
                  {p.bytes > 0 && (
                    <span className="absolute right-2.5 top-2.5 rounded-full bg-black/50 px-2 py-0.5 font-mono text-[9px] text-white/90">
                      {formatBytes(p.bytes)}
                    </span>
                  )}
                </button>

                {/* Body */}
                <div className="flex flex-1 flex-col justify-between p-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-extrabold text-[#1C1917]">{p.title}</h3>
                      {p.category && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#E2DDD2] bg-[#F7F5F0] px-2 py-0.5 text-[10px] font-bold text-[#57534E]">
                          <Tag className="h-2.5 w-2.5" />
                          {p.category}
                        </span>
                      )}
                    </div>
                    {p.description && (
                      <p className="mt-1 line-clamp-2 text-xs text-[#78716C]">{p.description}</p>
                    )}

                    {/* Share Row */}
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleTogglePublic(p)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition ${
                          p.isPublic
                            ? 'border-[#1B4332] bg-[#E6F0EA] text-[#1B4332]'
                            : 'border-[#D6D0C4] bg-[#F7F5F0] text-[#57534E] hover:border-[#1B4332]'
                        }`}
                      >
                        {p.isPublic ? (
                          <>
                            <Globe className="h-3 w-3" />
                            แบ่งปันสาธารณะ
                          </>
                        ) : (
                          <>
                            <Lock className="h-3 w-3" />
                            ส่วนตัว (แชร์)
                          </>
                        )}
                      </button>

                      {p.shareCode && (
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(p.shareCode)
                            onToast?.(`คัดลอกรหัสแชร์ #${p.shareCode} แล้ว`)
                          }}
                          className="inline-flex items-center gap-0.5 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-2 py-1 font-mono text-[10px] font-extrabold text-[#57534E] hover:border-[#1B4332]"
                          title="คลิกเพื่อคัดลอกรหัสแชร์"
                        >
                          <Hash className="h-2.5 w-2.5" />
                          {p.shareCode}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Footer Actions */}
                  <div className="mt-4 flex items-center gap-2 border-t border-[#EFECE4] pt-3">
                    <button
                      type="button"
                      onClick={() => setRunningProg(p)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1B4332] py-2 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326]"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      เปิดรันโปรแกรม
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadProgram(p)}
                      className="rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] p-2 text-[#57534E] hover:border-[#1B4332] hover:text-[#1B4332]"
                      title="ดาวน์โหลด"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteProgram(p)}
                      className="rounded-xl border border-[#FEE2E2] bg-[#FEF2F2] p-2 text-[#991B1B] hover:bg-[#FEE2E2]"
                      title="ลบโปรแกรม"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal: Add Program */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleAddProgram}
            className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-[#1B4332]">เพิ่มโปรแกรมใหม่</h3>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowAddModal(false)}
                className="text-[#78716C]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Mode Tabs */}
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#EFECE4] p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setAddMode('file')}
                className={`rounded-lg py-1.5 transition ${
                  addMode === 'file' ? 'bg-[#1B4332] text-[#FFFDF9]' : 'text-[#57534E]'
                }`}
              >
                อัปโหลดไฟล์ .html
              </button>
              <button
                type="button"
                onClick={() => setAddMode('code')}
                className={`rounded-lg py-1.5 transition ${
                  addMode === 'code' ? 'bg-[#1B4332] text-[#FFFDF9]' : 'text-[#57534E]'
                }`}
              >
                วางโค้ด HTML/JS
              </button>
              <button
                type="button"
                onClick={() => setAddMode('link')}
                className={`rounded-lg py-1.5 transition ${
                  addMode === 'link' ? 'bg-[#1B4332] text-[#FFFDF9]' : 'text-[#57534E]'
                }`}
              >
                วางลิงก์เว็บแอป
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#57534E]">ชื่อโปรแกรม *</label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="เช่น จำลอง VS Code เขียนเว็บ"
                  className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold outline-none focus:border-[#1B4332] focus:bg-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#57534E]">หมวดหมู่ (ไม่บังคับ)</label>
                <input
                  type="text"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  placeholder="เช่น เขียนโค้ด, เกม, เครื่องมือ"
                  className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
                />
              </div>
            </div>

            {addMode === 'file' && (
              <div>
                <label className="mb-1 block text-xs font-bold text-[#57534E]">
                  เลือกไฟล์โปรแกรม (.html / .htm) *
                </label>
                <div
                  onClick={() => !submitting && fileInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault()
                    const f = e.dataTransfer?.files?.[0]
                    if (f) {
                      setPickedFile(f)
                      if (!newTitle.trim()) setNewTitle(f.name.replace(/\.[^/.]+$/, ''))
                    }
                  }}
                  className="cursor-pointer rounded-xl border-2 border-dashed border-[#C6DDD0] bg-[#F7F5F0] p-5 text-center transition hover:border-[#1B4332]"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".html,.htm,text/html"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) {
                        setPickedFile(f)
                        if (!newTitle.trim()) setNewTitle(f.name.replace(/\.[^/.]+$/, ''))
                      }
                    }}
                    className="hidden"
                  />
                  <CloudUpload className="mx-auto mb-1.5 h-7 w-7 text-[#1B4332]" />
                  {pickedFile ? (
                    <div className="text-xs font-extrabold text-[#1B4332]">
                      {pickedFile.name} ({formatBytes(pickedFile.size)})
                    </div>
                  ) : (
                    <div className="text-xs font-bold text-[#57534E]">
                      ลากไฟล์ .html มาวาง หรือคลิกเลือกไฟล์
                    </div>
                  )}
                </div>
              </div>
            )}

            {addMode === 'code' && (
              <div>
                <label className="mb-1 block text-xs font-bold text-[#57534E]">โค้ด HTML / CSS / JS *</label>
                <textarea
                  rows={8}
                  value={pastedCode}
                  onChange={(e) => setPastedCode(e.target.value)}
                  placeholder="<!DOCTYPE html>..."
                  className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] p-3 font-mono text-[11px] outline-none focus:border-[#1B4332] focus:bg-white"
                />
              </div>
            )}

            {addMode === 'link' && (
              <div>
                <label className="mb-1 block text-xs font-bold text-[#57534E]">ลิงก์เว็บแอป (URL) *</label>
                <input
                  type="text"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 font-mono text-xs outline-none focus:border-[#1B4332] focus:bg-white"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">คำอธิบายสั้นๆ (ไม่บังคับ)</label>
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="อธิบายการใช้งานโปรแกรม..."
                className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowAddModal(false)}
                className="rounded-xl border border-[#D6D0C4] px-4 py-2 text-xs font-bold text-[#57534E]"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={submitting || !newTitle.trim()}
                className="rounded-xl bg-[#1B4332] px-5 py-2 text-xs font-extrabold text-[#FFFDF9] disabled:opacity-50"
              >
                {submitting ? 'กำลังบันทึก...' : 'เพิ่มโปรแกรม'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Right-click Context Menu */}
      {contextMenu &&
        createPortal(
          <div
            style={{ left: contextMenu.x, top: contextMenu.y }}
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed z-[180] w-[195px] overflow-hidden rounded-xl border border-[#D6D0C4] bg-[#FFFDF9] p-1.5 text-[#1C1917] shadow-2xl"
          >
            <div className="truncate border-b border-[#EFECE4] px-2.5 py-1.5 text-[11px] font-extrabold text-[#57534E]">
              {contextMenu.prog.title}
            </div>
            <button
              type="button"
              onClick={() => {
                const target = contextMenu.prog
                setContextMenu(null)
                setRunningProg(target)
              }}
              className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-[#1B4332] hover:bg-[#E6F0EA]"
            >
              <Play className="h-3.5 w-3.5 shrink-0 fill-current" />
              เปิดรันโปรแกรม
            </button>
            <button
              type="button"
              onClick={() => {
                setRenameTarget(contextMenu.prog)
                setRenameValue(contextMenu.prog.title || '')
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
                const target = contextMenu.prog
                setContextMenu(null)
                handleDownloadProgram(target)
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
                const target = contextMenu.prog
                setContextMenu(null)
                handleDeleteProgram(target)
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-[#991B1B] hover:bg-[#FEE2E2]"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" />
              ลบโปรแกรม
            </button>
          </div>,
          document.body
        )}

      {/* Rename Modal */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleRenameSubmit}
            className="w-full max-w-sm space-y-4 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-[#1B4332]">เปลี่ยนชื่อโปรแกรม</h3>
              <button type="button" onClick={() => setRenameTarget(null)} className="text-[#78716C]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              required
              autoFocus
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold outline-none focus:border-[#1B4332] focus:bg-white"
            />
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
                บันทึก
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Fullscreen Program Runner (Portal z-[200]) */}
      {runningProg &&
        createPortal(
          <div className="fixed inset-0 z-[200] flex flex-col bg-[#0F172A] text-white">
            <div className="flex shrink-0 items-center justify-between border-b border-white/10 bg-slate-950/95 px-4 py-2 text-xs">
              <div className="flex min-w-0 items-center gap-2 font-bold">
                <Code2 className="h-4 w-4 shrink-0 text-emerald-400" />
                <span className="truncate">{runningProg.title}</span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {runningProg.kind === 'link' ? (
                  <a
                    href={runningProg.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 hover:bg-white/20"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> เปิดแท็บใหม่
                  </a>
                ) : (
                  (runningProg.htmlContent || remoteHtmlCache[runningProg.id]) && (
                    <button
                      type="button"
                      onClick={() => openHtmlInNewTab(runningProg)}
                      className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 hover:bg-white/20"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> เปิดแท็บใหม่
                    </button>
                  )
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
                  onClick={() => setRunningProg(null)}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1 font-bold hover:bg-rose-700"
                >
                  <X className="h-3.5 w-3.5" /> ปิด (Esc)
                </button>
              </div>
            </div>

            <div className="flex flex-1 items-center justify-center overflow-hidden">
              {runningProg.kind === 'link' ? (
                <iframe
                  key={runningProg.id}
                  src={runningProg.url}
                  title={runningProg.title}
                  className="h-full w-full border-0 bg-white"
                  allowFullScreen
                />
              ) : runningProg.htmlContent || remoteHtmlCache[runningProg.id] ? (
                <iframe
                  key={runningProg.id}
                  srcDoc={runningProg.htmlContent || remoteHtmlCache[runningProg.id]}
                  title={runningProg.title}
                  sandbox="allow-scripts allow-forms allow-popups allow-modals"
                  className="h-full w-full border-0 bg-white"
                  allowFullScreen
                />
              ) : (
                <div className="text-sm font-bold text-slate-300">กำลังโหลดโปรแกรม...</div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  )
}
