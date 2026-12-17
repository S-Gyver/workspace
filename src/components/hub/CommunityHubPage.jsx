import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Code2,
  Download,
  ExternalLink,
  Eye,
  FileText,
  FolderPlus,
  Globe,
  Hash,
  Link2,
  Maximize,
  Presentation,
  Search,
  Smile,
  Sparkles,
  Tag,
  Type,
  User,
  X,
} from 'lucide-react'
import { listAllUsersAsync } from '../../lib/authStore'
import { cloneQuizToMyBankAsync, fetchPublicQuizzesAsync } from '../../lib/quizStore'
import { cloneRiddleSetAsync, loadRiddleSetsAsync } from '../../lib/geminiRiddle'
import {
  cloneSingleSlideToMyBankAsync,
  cloneSlideSubjectToMyBankAsync,
  fetchPublicSlideSubjectsAsync,
} from '../../lib/slidesStore'
import {
  cloneProgramToMyBankAsync,
  fetchPublicProgramsAsync,
} from '../../lib/programsStore'
import { downloadAndReassembleFileAsync } from '../../lib/scloudStore'

function getUsernameFromUser(u, fallbackName = '') {
  if (u?.email) {
    return u.email.includes('@') ? u.email.split('@')[0] : u.email
  }
  return fallbackName || 'member'
}

export default function CommunityHubPage({
  initialTab = 'quiz', // 'quiz' | 'riddle' | 'slides' | 'programs'
  currentUser,
  onBackToBoard,
  onNavigate,
  onToast,
}) {
  const isRiddle = initialTab === 'riddle'
  const isSlides = initialTab === 'slides'
  const isPrograms = initialTab === 'programs'
  const activeTab = isPrograms ? 'programs' : isSlides ? 'slides' : isRiddle ? 'riddle' : 'quiz'
  const [loading, setLoading] = useState(true)
  const [publicQuizzes, setPublicQuizzes] = useState([])
  const [publicRiddles, setPublicRiddles] = useState([])
  const [publicSlides, setPublicSlides] = useState([])
  const [publicPrograms, setPublicPrograms] = useState([])
  const [usersMap, setUsersMap] = useState({})
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState('ALL')
  const [cloningId, setCloningId] = useState('')
  const [savedIds, setSavedIds] = useState({})
  const [previewItem, setPreviewItem] = useState(null) // { kind: 'quiz' | 'riddle' | 'slides' | 'programs', item }
  const [previewHtmlCache, setPreviewHtmlCache] = useState({})
  const [slideCtxMenu, setSlideCtxMenu] = useState(null) // { x, y, slide, subject, creditUsername }
  const [selectedSlideIds, setSelectedSlideIds] = useState([])
  const [viewingSlide, setViewingSlide] = useState(null) // { subjectTitle, slides, idx }

  useEffect(() => {
    setSelectedSlideIds([])
    setViewingSlide(null)
  }, [previewItem])

  useEffect(() => {
    if (!previewItem) return
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (viewingSlide) setViewingSlide(null)
        else if (!slideCtxMenu) setPreviewItem(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [previewItem, slideCtxMenu, viewingSlide])

  // โหลด HTML ขนาดใหญ่เมื่อกดเปิดดูสไลด์ในคลังแบ่งปัน
  useEffect(() => {
    if (!viewingSlide) return
    const sl = viewingSlide.slides?.[viewingSlide.idx]
    if (!sl || sl.kind !== 'html' || sl.htmlContent || previewHtmlCache[sl.id]) return
    if (!sl.url && !sl.parts?.length) return
    let cancelled = false
    const loadHtml = async () => {
      try {
        if (sl.isMultiPart && sl.parts?.length) {
          const texts = []
          for (const p of sl.parts) {
            const r = await fetch(p.url)
            texts.push(await r.text())
          }
          if (!cancelled) setPreviewHtmlCache((prev) => ({ ...prev, [sl.id]: texts.join('') }))
        } else if (sl.url) {
          const r = await fetch(sl.url)
          const txt = await r.text()
          if (!cancelled) setPreviewHtmlCache((prev) => ({ ...prev, [sl.id]: txt }))
        }
      } catch {
        // ignore
      }
    }
    loadHtml()
    return () => {
      cancelled = true
    }
  }, [viewingSlide, previewHtmlCache])

  const openSharedHtmlInNewTab = (sl) => {
    const html = sl?.htmlContent || previewHtmlCache[sl?.id] || ''
    if (!html) return
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
    const blobUrl = URL.createObjectURL(blob)
    window.open(blobUrl, '_blank', 'noopener,noreferrer')
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60000)
  }

  const toggleSelectSlide = (slideId) => {
    setSelectedSlideIds((prev) =>
      prev.includes(slideId) ? prev.filter((id) => id !== slideId) : [...prev, slideId]
    )
  }

  const handleSaveSelectedSlidesToMyBank = async (subject, creditUsername) => {
    if (!currentUser) {
      onToast?.('กรุณาเข้าสู่ระบบก่อนบันทึกสไลด์เข้าคลังของคุณ')
      return
    }
    const chosen = (subject.slides || []).filter((s) => selectedSlideIds.includes(s.id))
    if (!chosen.length) return
    setCloningId(subject.id)
    try {
      const creditTag = `เครดิตจาก @${creditUsername}`
      const nextDesc = subject.description
        ? subject.description.includes(creditTag)
          ? subject.description
          : `${subject.description} (${creditTag})`
        : creditTag
      await cloneSlideSubjectToMyBankAsync(
        { ...subject, slides: chosen, description: nextDesc },
        { ownerId: currentUser.id, authorName: currentUser.name || 'ผู้ใช้งาน' }
      )
      setPublicSlides((prev) =>
        prev.map((s) => (s.id === subject.id ? { ...s, cloneCount: (s.cloneCount || 0) + 1 } : s))
      )
      onToast?.(`บันทึกเฉพาะ ${chosen.length} ไฟล์ที่เลือก เข้าคลังของคุณเรียบร้อยแล้ว! (${creditTag})`)
      setSelectedSlideIds([])
    } catch (err) {
      onToast?.(err?.message || 'บันทึกไฟล์ที่เลือกไม่สำเร็จ')
    } finally {
      setCloningId('')
    }
  }

  useEffect(() => {
    if (!slideCtxMenu) return
    const close = () => setSlideCtxMenu(null)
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
  }, [slideCtxMenu])

  const handleDownloadSharedSlide = async (sl) => {
    if (!sl) return
    try {
      if (sl.kind === 'html') {
        let html = sl.htmlContent || ''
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

  const handleSaveSingleSlideToMyBank = async (sl, subject, creditUsername) => {
    if (!currentUser) {
      onToast?.('กรุณาเข้าสู่ระบบก่อนบันทึกสไลด์เข้าคลังของคุณ')
      return
    }
    try {
      await cloneSingleSlideToMyBankAsync(sl, subject, {
        ownerId: currentUser.id,
        authorName: currentUser.name || 'ผู้ใช้งาน',
        creditUsername,
      })
      onToast?.(`เก็บ "${sl.title || sl.filename}" เข้าคลังสไลด์ของคุณแล้ว! (เครดิตจาก @${creditUsername})`)
    } catch (err) {
      onToast?.(err?.message || 'เก็บเข้าคลังไม่สำเร็จ')
    }
  }

  useEffect(() => {
    setSelectedCategory('ALL')
    setSearchQuery('')
  }, [activeTab])

  // โหลด HTML ของโปรแกรมขนาดใหญ่เวลาเปิดดูตัวอย่างในคลังโปรแกรมแบ่งปัน
  useEffect(() => {
    if (!previewItem || previewItem.kind !== 'programs') return
    const prog = previewItem.item
    if (!prog || prog.kind !== 'html' || prog.htmlContent || previewHtmlCache[prog.id]) return
    if (!prog.url && !prog.parts?.length) return
    let cancelled = false
    const loadHtml = async () => {
      try {
        if (prog.isMultiPart && prog.parts?.length) {
          const texts = []
          for (const p of prog.parts) {
            const r = await fetch(p.url)
            texts.push(await r.text())
          }
          if (!cancelled) setPreviewHtmlCache((prev) => ({ ...prev, [prog.id]: texts.join('') }))
        } else if (prog.url) {
          const r = await fetch(prog.url)
          const txt = await r.text()
          if (!cancelled) setPreviewHtmlCache((prev) => ({ ...prev, [prog.id]: txt }))
        }
      } catch {
        // ignore
      }
    }
    loadHtml()
    return () => {
      cancelled = true
    }
  }, [previewItem, previewHtmlCache])

  useEffect(() => {
    let active = true
    setLoading(true)
    Promise.all([
      activeTab === 'quiz' ? fetchPublicQuizzesAsync().catch(() => []) : Promise.resolve([]),
      activeTab === 'riddle' ? loadRiddleSetsAsync().catch(() => []) : Promise.resolve([]),
      activeTab === 'slides' ? fetchPublicSlideSubjectsAsync().catch(() => []) : Promise.resolve([]),
      activeTab === 'programs' ? fetchPublicProgramsAsync().catch(() => []) : Promise.resolve([]),
      listAllUsersAsync().catch(() => []),
    ])
      .then(([quizzes, allRiddles, slides, programs, users]) => {
        if (!active) return
        if (activeTab === 'quiz') setPublicQuizzes(quizzes)
        else if (activeTab === 'riddle') setPublicRiddles(allRiddles.filter((r) => r.isPublic))
        else if (activeTab === 'slides') setPublicSlides(slides)
        else setPublicPrograms(programs)
        const uMap = {}
        users.forEach((u) => {
          uMap[u.id] = u
        })
        setUsersMap(uMap)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [activeTab])

  const currentList =
    activeTab === 'programs'
      ? publicPrograms
      : activeTab === 'slides'
      ? publicSlides
      : activeTab === 'riddle'
      ? publicRiddles
      : publicQuizzes

  const categories = useMemo(() => {
    const set = new Set()
    currentList.forEach((item) => {
      if (item.category?.trim()) set.add(item.category.trim())
    })
    return Array.from(set)
  }, [currentList])

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase().replace(/^@/, '')
    return currentList.filter((item) => {
      if (selectedCategory !== 'ALL' && (item.category || '').trim() !== selectedCategory) {
        return false
      }
      if (!q) return true
      const owner = usersMap[item.ownerId]
      const uname = getUsernameFromUser(owner, item.authorName).toLowerCase()
      return (
        (item.title || '').toLowerCase().includes(q) ||
        (item.subjectCode || '').toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q) ||
        (item.category || '').toLowerCase().includes(q) ||
        (item.shareCode || '').toLowerCase().includes(q) ||
        (item.authorName || '').toLowerCase().includes(q) ||
        uname.includes(q)
      )
    })
  }, [currentList, searchQuery, selectedCategory, usersMap])

  const handleSaveToMyBank = async (kind, item) => {
    if (!currentUser) {
      onToast?.('กรุณาเข้าสู่ระบบก่อนบันทึกชุดคำถามเข้าคลังของคุณ')
      return
    }
    setCloningId(item.id)
    try {
      const owner = usersMap[item.ownerId]
      const creditUsername = getUsernameFromUser(owner, item.authorName)
      const creditTag = `เครดิตจาก @${creditUsername}`
      const nextDesc = item.description
        ? item.description.includes(creditTag)
          ? item.description
          : `${item.description} (${creditTag})`
        : creditTag

      if (kind === 'quiz') {
        await cloneQuizToMyBankAsync(
          { ...item, description: nextDesc },
          { ownerId: currentUser.id, authorName: currentUser.name || 'ผู้ใช้งาน' }
        )
        setPublicQuizzes((prev) =>
          prev.map((q) => (q.id === item.id ? { ...q, cloneCount: (q.cloneCount || 0) + 1 } : q))
        )
      } else if (kind === 'slides') {
        await cloneSlideSubjectToMyBankAsync(
          { ...item, description: nextDesc },
          { ownerId: currentUser.id, authorName: currentUser.name || 'ผู้ใช้งาน' }
        )
        setPublicSlides((prev) =>
          prev.map((s) => (s.id === item.id ? { ...s, cloneCount: (s.cloneCount || 0) + 1 } : s))
        )
      } else if (kind === 'programs') {
        await cloneProgramToMyBankAsync(
          { ...item, description: nextDesc },
          { ownerId: currentUser.id, authorName: currentUser.name || 'ผู้ใช้งาน' }
        )
        setPublicPrograms((prev) =>
          prev.map((p) => (p.id === item.id ? { ...p, cloneCount: (p.cloneCount || 0) + 1 } : p))
        )
      } else {
        await cloneRiddleSetAsync(
          { ...item, description: nextDesc },
          { ownerId: currentUser.id, authorName: currentUser.name || 'ผู้ใช้งาน' }
        )
        setPublicRiddles((prev) =>
          prev.map((r) => (r.id === item.id ? { ...r, cloneCount: (r.cloneCount || 0) + 1 } : r))
        )
      }
      setSavedIds((prev) => ({ ...prev, [item.id]: true }))
      onToast?.(`บันทึก "${item.title}" เข้าคลังของคุณเรียบร้อยแล้ว! (${creditTag})`)
    } catch (err) {
      onToast?.(err?.message || 'บันทึกเข้าคลังไม่สำเร็จ')
    } finally {
      setCloningId('')
    }
  }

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
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#1B4332] text-[#FFFDF9] shadow-sm">
                {isPrograms ? (
                  <Code2 className="h-5 w-5" />
                ) : isSlides ? (
                  <Presentation className="h-5 w-5" />
                ) : isRiddle ? (
                  <Smile className="h-5 w-5" />
                ) : (
                  <BookOpen className="h-5 w-5" />
                )}
              </div>
              <div>
                <h1 className="text-xl font-extrabold tracking-tight text-[#1C1917] sm:text-2xl">
                  {isPrograms
                    ? 'คลังโปรแกรม แบ่งปัน'
                    : isSlides
                    ? 'คลังสไลด์ แบ่งปัน'
                    : isRiddle
                    ? 'คลังคำถามกวนๆ แบ่งปัน'
                    : 'คลัง Quiz แบ่งปัน'}
                </h1>
                <p className="text-xs text-[#78716C]">
                  {isPrograms
                    ? 'รวมโปรแกรมและเว็บแอปที่ทุกคนเปิดแบ่งปัน — กดทดลองรันและบันทึกเข้าคลังโปรแกรมของตัวเองได้ทันที พร้อมเครดิตผู้สร้าง'
                    : isSlides
                    ? 'รวมสไลด์รายวิชาที่ทุกคนเปิดแบ่งปัน — กดดูตัวอย่างและบันทึกเข้าคลังสไลด์ของตัวเองได้ทันที พร้อมเครดิตผู้สร้าง'
                    : isRiddle
                    ? 'รวมชุดคำถามกวนๆ AI ที่ทุกคนเปิดแบ่งปัน — กดดูตัวอย่างและบันทึกเข้าคลังของตัวเองได้ทันที พร้อมเครดิตผู้สร้าง'
                    : 'รวมชุดคำถาม Gyver Quiz ที่ทุกคนเปิดแบ่งปัน — กดดูตัวอย่างและบันทึกเข้าคลังของตัวเองได้ทันที พร้อมเครดิตผู้สร้าง'}
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              onNavigate(isPrograms ? '/programs' : isSlides ? '/slides' : isRiddle ? '/riddle' : '/quiz')
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#1B4332] bg-[#FFFDF9] px-4 py-2 text-xs font-bold text-[#1B4332] transition hover:bg-[#1B4332] hover:text-[#FFFDF9]"
          >
            {isPrograms ? (
              <Code2 className="h-3.5 w-3.5" />
            ) : isSlides ? (
              <Presentation className="h-3.5 w-3.5" />
            ) : isRiddle ? (
              <Smile className="h-3.5 w-3.5" />
            ) : (
              <BookOpen className="h-3.5 w-3.5" />
            )}
            {isPrograms
              ? 'ไปที่โปรแกรมของฉัน'
              : isSlides
              ? 'ไปที่สไลด์ของฉัน'
              : isRiddle
              ? 'ไปที่คลังคำถามกวนๆ ของฉัน'
              : 'ไปที่คลัง Quiz ของฉัน'}
          </button>
        </div>

        {/* Count Badge + Search */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 rounded-xl border border-[#C6DDD0] bg-[#E6F0EA] px-3.5 py-2 text-xs font-extrabold text-[#1B4332]">
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              {isPrograms
                ? `โปรแกรมที่เปิดแบ่งปันทั้งหมด (${currentList.length} โปรแกรม)`
                : isSlides
                ? `รายวิชาสไลด์ที่เปิดแบ่งปันทั้งหมด (${currentList.length} รายวิชา)`
                : isRiddle
                ? `ชุดคำถามกวนๆ ที่เปิดแบ่งปันทั้งหมด (${currentList.length} ชุด)`
                : `ชุด Quiz ที่เปิดแบ่งปันทั้งหมด (${currentList.length} ชุด)`}
            </span>
          </div>

          <div className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78716C]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาชื่อชุด, หมวดหมู่, @username, รหัส..."
              className="w-full rounded-xl border border-[#D6D0C4] bg-[#FFFDF9] py-2 pl-9 pr-3 text-xs font-semibold outline-none focus:border-[#1B4332]"
            />
          </div>
        </div>

        {/* Category Filter Pills */}
        {categories.length > 0 && (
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
              ทั้งหมด ({currentList.length})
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
        )}

        {/* Cards Grid */}
        {loading ? (
          <div className="py-20 text-center text-xs font-bold text-[#78716C]">กำลังโหลดคลังแบ่งปัน...</div>
        ) : filteredList.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#D6D0C4] bg-[#FFFDF9] py-16 text-center">
            <Globe className="mx-auto mb-2 h-8 w-8 text-[#A8A29E]" />
            <div className="text-sm font-extrabold text-[#1C1917]">
              {isPrograms
                ? 'ยังไม่มีโปรแกรมที่ตรงกับการค้นหา'
                : isSlides
                ? 'ยังไม่มีสไลด์รายวิชาที่ตรงกับการค้นหา'
                : 'ยังไม่มีชุดคำถามที่ตรงกับการค้นหา'}
            </div>
            <p className="mt-1 text-xs text-[#78716C]">
              {isPrograms
                ? 'ลองเปิดปุ่ม "แบ่งปันสาธารณะ" ในโปรแกรมของคุณเพื่อให้ทุกคนนำไปทดลองรันได้'
                : isSlides
                ? 'ลองเปิดปุ่ม "แบ่งปันสาธารณะ" ในรายวิชาสไลด์ของคุณเพื่อให้ทุกคนนำไปใช้ได้'
                : 'ลองเปิดปุ่ม "แบ่งปันสาธารณะ" ในชุดคำถามของคุณเพื่อให้ทุกคนนำไปใช้ได้'}
            </p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredList.map((item) => {
              const owner = usersMap[item.ownerId]
              const creditUsername = getUsernameFromUser(owner, item.authorName)
              const count =
                activeTab === 'slides'
                  ? item.slides?.length || 0
                  : activeTab === 'quiz'
                  ? item.questions?.length || 0
                  : item.items?.length || 0
              const unitLabel = activeTab === 'slides' ? 'สไลด์' : 'ข้อ'
              const badgeText =
                activeTab === 'programs'
                  ? item.kind === 'link'
                    ? 'WEB APP'
                    : 'HTML/JS'
                  : `${count} ${unitLabel}`
              const isSaved = Boolean(savedIds[item.id])
              const isMine = currentUser?.id && item.ownerId === currentUser.id

              return (
                <div
                  key={item.id}
                  onClick={() => setPreviewItem({ kind: activeTab, item })}
                  className="flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] shadow-xs transition hover:border-[#1B4332]/50 hover:shadow-sm"
                >
                  {/* Credit Header Bar: โชว์เครดิต Username ผู้สร้างชัดเจน */}
                  <div className="flex items-center justify-between gap-2 border-b border-[#EFECE4] bg-[#F7F5F0] px-4 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      {owner?.avatar ? (
                        <img
                          src={owner.avatar}
                          alt={creditUsername}
                          className="h-6 w-6 shrink-0 rounded-full border border-[#D6D0C4] object-cover"
                        />
                      ) : (
                        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E6F0EA] text-[#1B4332]">
                          <User className="h-3.5 w-3.5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="truncate font-mono text-[11px] font-extrabold text-[#1B4332]">
                          @{creditUsername}
                        </div>
                        {owner?.name && owner.name !== creditUsername && (
                          <div className="truncate text-[10px] text-[#78716C]">โดย {owner.name}</div>
                        )}
                      </div>
                    </div>

                    {item.shareCode && (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-[#D6D0C4] bg-white px-2 py-0.5 font-mono text-[10px] font-extrabold text-[#57534E]">
                        <Hash className="h-2.5 w-2.5" />
                        {item.shareCode}
                      </span>
                    )}
                  </div>

                  {/* Body */}
                  <div className="flex flex-1 flex-col justify-between p-4">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          {item.subjectCode && (
                            <span className="mb-1 inline-block rounded bg-[#E6F0EA] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#1B4332]">
                              {item.subjectCode}
                            </span>
                          )}
                          <h3 className="text-sm font-extrabold leading-snug text-[#1C1917]">{item.title}</h3>
                        </div>
                        <span className="shrink-0 rounded-full bg-[#E6F0EA] px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-[#1B4332]">
                          {badgeText}
                        </span>
                      </div>

                      {item.description && (
                        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#78716C]">
                          {item.description}
                        </p>
                      )}

                      <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                        {item.category && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#E2DDD2] bg-[#F7F5F0] px-2 py-0.5 text-[#57534E]">
                            <Tag className="h-2.5 w-2.5" />
                            {item.category}
                          </span>
                        )}
                        <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[#92400E]">
                          บันทึกไปใช้แล้ว {item.cloneCount || 0} ครั้ง
                        </span>
                        {isMine && (
                          <span className="rounded-full bg-[#DBEAFE] px-2 py-0.5 text-[#1E40AF]">
                            ของคุณ
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Footer Actions */}
                    <div className="mt-4 flex items-center gap-2 border-t border-[#EFECE4] pt-3">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          setPreviewItem({ kind: activeTab, item })
                        }}
                        className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold text-[#57534E] transition hover:border-[#1B4332] hover:text-[#1B4332]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {activeTab === 'programs' ? 'ทดลองรัน' : 'ดูตัวอย่าง'}
                      </button>

                      <button
                        type="button"
                        disabled={cloningId === item.id || isSaved}
                        onClick={(e) => {
                          e.stopPropagation()
                          handleSaveToMyBank(activeTab, item)
                        }}
                        className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold transition ${
                          isSaved
                            ? 'border border-[#C6DDD0] bg-[#E6F0EA] text-[#1B4332]'
                            : 'bg-[#1B4332] text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-50'
                        }`}
                      >
                        {isSaved ? <Check className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
                        {cloningId === item.id
                          ? 'กำลังบันทึก...'
                          : isSaved
                          ? 'บันทึกเข้าคลังแล้ว'
                          : 'บันทึกเข้าคลังฉัน'}
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Preview Modal */}
      {previewItem && (() => {
        const { kind, item } = previewItem
        const owner = usersMap[item.ownerId]
        const creditUsername = getUsernameFromUser(owner, item.authorName)
        const list =
          kind === 'slides'
            ? item.slides || []
            : kind === 'quiz'
            ? item.questions || []
            : item.items || []
        const isSaved = Boolean(savedIds[item.id])

        return (
          <div
            onClick={() => setPreviewItem(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] text-[#1C1917] shadow-2xl"
            >
              {/* Credit Header */}
              <div className="flex items-center justify-between gap-3 border-b border-[#EFECE4] bg-[#F7F5F0] px-5 py-3.5">
                <div>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-[#E6F0EA] px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-[#1B4332]">
                    <User className="h-3 w-3" />
                    เครดิตจาก @{creditUsername}
                    {owner?.name && owner.name !== creditUsername ? ` (${owner.name})` : ''}
                  </div>
                  <h3 className="mt-1 text-base font-extrabold text-[#1C1917]">
                    {item.subjectCode ? `[${item.subjectCode}] ` : ''}
                    {item.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="rounded-lg p-1.5 text-[#78716C] hover:bg-[#EFECE4] hover:text-[#1C1917]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Preview List */}
              <div className="flex-1 space-y-2.5 overflow-y-auto p-5">
                {kind === 'programs' ? (
                  <div className="h-[60vh] w-full overflow-hidden rounded-xl border border-[#D6D0C4] bg-white">
                    {item.kind === 'link' ? (
                      <iframe
                        key={item.id}
                        src={item.url}
                        title={item.title}
                        className="h-full w-full border-0"
                        allowFullScreen
                      />
                    ) : item.htmlContent || previewHtmlCache[item.id] ? (
                      <iframe
                        key={item.id}
                        srcDoc={item.htmlContent || previewHtmlCache[item.id]}
                        title={item.title}
                        sandbox="allow-scripts allow-forms allow-popups allow-modals"
                        className="h-full w-full border-0"
                        allowFullScreen
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs font-bold text-[#78716C]">
                        กำลังโหลดโปรแกรม...
                      </div>
                    )}
                  </div>
                ) : list.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[#78716C]">
                    {kind === 'slides' ? 'ยังไม่มีสไลด์ในรายวิชานี้' : 'ยังไม่มีรายการคำถามในชุดนี้'}
                  </div>
                ) : kind === 'slides' ? (
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
                    {list.map((sl, idx) => {
                      const isPicked = selectedSlideIds.includes(sl.id)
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
                          key={sl.id || idx}
                          type="button"
                          onClick={() => {
                            if (selectedSlideIds.length > 0) toggleSelectSlide(sl.id)
                            else setViewingSlide({ subjectTitle: item.title, slides: list, idx })
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault()
                            e.stopPropagation()
                            const menuW = 205
                            const menuH = 160
                            const x = Math.min(Math.max(8, e.clientX), window.innerWidth - menuW - 8)
                            const y = Math.min(Math.max(8, e.clientY), window.innerHeight - menuH - 8)
                            setSlideCtxMenu({ x, y, slide: sl, subject: item, creditUsername })
                          }}
                          className={`group relative flex flex-col items-center gap-2.5 rounded-2xl border p-3.5 text-center transition ${
                            isPicked
                              ? 'border-[#1B4332] bg-[#E6F0EA]/60 ring-2 ring-[#1B4332]/30'
                              : 'border-transparent bg-transparent hover:border-[#E2DDD2] hover:bg-[#F7F5F0]'
                          }`}
                        >
                          <span className="absolute left-2.5 top-2.5 z-10 rounded-full bg-[#1C1917]/80 px-1.5 py-0.5 font-mono text-[9px] font-extrabold text-white shadow">
                            #{idx + 1}
                          </span>
                          {isPicked && (
                            <span className="absolute right-2 top-2 z-10 inline-flex items-center gap-0.5 rounded-full bg-[#1B4332] px-1.5 py-0.5 text-[9px] font-extrabold text-[#FFFDF9] shadow">
                              <Check className="h-2.5 w-2.5" />
                              เลือก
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
                              {sl.title || sl.filename || `สไลด์ ${idx + 1}`}
                            </div>
                            <div className="mt-0.5 truncate font-mono text-[10px] text-[#78716C]">
                              {sl.kind === 'html'
                                ? 'HTML'
                                : sl.kind === 'file'
                                ? 'ไฟล์'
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
                ) : (
                  list.map((q, idx) => (
                    <div key={q.id || idx} className="rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] p-3.5 text-xs">
                      <div className="font-extrabold text-[#1C1917]">
                        ข้อ {idx + 1}. {q.question || q.text}
                      </div>
                      {kind === 'quiz' && Array.isArray(q.choices) && (
                        <div className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
                          {q.choices.map((c, ci) => (
                            <div
                              key={ci}
                              className={`rounded-lg px-2.5 py-1 text-[11px] ${
                                ci === q.correctIndex
                                  ? 'bg-[#E6F0EA] font-extrabold text-[#1B4332]'
                                  : 'bg-white text-[#57534E]'
                              }`}
                            >
                              {['A', 'B', 'C', 'D'][ci] || ci + 1}. {c}
                            </div>
                          ))}
                        </div>
                      )}
                      {kind === 'riddle' && (
                        <div className="mt-1.5 text-[11px] font-bold text-[#1B4332]">
                          เฉลยหลัก: {q.answer}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Modal Footer */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EFECE4] bg-[#F7F5F0] px-5 py-3.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[#78716C]">
                    {kind === 'programs'
                      ? item.filename || 'เว็บโปรแกรม'
                      : kind === 'slides' && selectedSlideIds.length > 0
                      ? `เลือกแล้ว ${selectedSlideIds.length} / ${list.length} สไลด์`
                      : `ทั้งหมด ${list.length} ${kind === 'slides' ? 'สไลด์' : 'ข้อ'}`}
                  </span>
                  {kind === 'slides' && selectedSlideIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedSlideIds([])}
                      className="rounded-lg border border-[#D6D0C4] bg-white px-2 py-0.5 text-[10px] font-bold text-[#57534E] hover:border-[#1B4332]"
                    >
                      ล้างการเลือก
                    </button>
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewItem(null)}
                    className="rounded-xl border border-[#D6D0C4] bg-white px-4 py-2 text-xs font-bold text-[#57534E]"
                  >
                    ปิด
                  </button>
                  {kind === 'slides' && selectedSlideIds.length > 0 ? (
                    <button
                      type="button"
                      disabled={cloningId === item.id}
                      onClick={() => handleSaveSelectedSlidesToMyBank(item, creditUsername)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-5 py-2 text-xs font-extrabold text-[#FFFDF9] transition hover:bg-[#143326] disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {cloningId === item.id
                        ? 'กำลังบันทึก...'
                        : `บันทึกเฉพาะไฟล์ที่เลือก (${selectedSlideIds.length})`}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={cloningId === item.id || isSaved}
                      onClick={() => handleSaveToMyBank(kind, item)}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-extrabold transition ${
                        isSaved
                          ? 'border border-[#C6DDD0] bg-[#E6F0EA] text-[#1B4332]'
                          : 'bg-[#1B4332] text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-50'
                      }`}
                    >
                      {isSaved ? <Check className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
                      {cloningId === item.id
                        ? 'กำลังบันทึก...'
                        : isSaved
                        ? 'บันทึกเข้าคลังแล้ว'
                        : 'บันทึกเข้าคลังฉัน'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )
      })()}

      {/* Right-click Context Menu for Individual Shared Slide */}
      {slideCtxMenu &&
        createPortal(
          <div
            style={{ left: slideCtxMenu.x, top: slideCtxMenu.y }}
            onClick={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed z-[210] w-[205px] overflow-hidden rounded-xl border border-[#D6D0C4] bg-[#FFFDF9] p-1.5 text-[#1C1917] shadow-2xl"
          >
            <div className="truncate border-b border-[#EFECE4] px-2.5 py-1.5 text-[11px] font-extrabold text-[#57534E]">
              {slideCtxMenu.slide.title || slideCtxMenu.slide.filename}
            </div>
            <button
              type="button"
              onClick={() => {
                const sid = slideCtxMenu.slide.id
                setSlideCtxMenu(null)
                toggleSelectSlide(sid)
              }}
              className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-[#1B4332] hover:bg-[#E6F0EA]"
            >
              <Check className="h-3.5 w-3.5 shrink-0" />
              {selectedSlideIds.includes(slideCtxMenu.slide.id) ? 'ยกเลิกการเลือก' : 'เลือก'}
            </button>
            <button
              type="button"
              onClick={() => {
                const sl = slideCtxMenu.slide
                setSlideCtxMenu(null)
                handleDownloadSharedSlide(sl)
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-[#1C1917] hover:bg-[#F7F5F0]"
            >
              <Download className="h-3.5 w-3.5 shrink-0 text-[#1B4332]" />
              ดาวน์โหลด
            </button>
            <button
              type="button"
              onClick={() => {
                const { slide, subject, creditUsername } = slideCtxMenu
                setSlideCtxMenu(null)
                handleSaveSingleSlideToMyBank(slide, subject, creditUsername)
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-bold text-[#1B4332] hover:bg-[#E6F0EA]"
            >
              <FolderPlus className="h-3.5 w-3.5 shrink-0" />
              เก็บเข้าคลัง (ไฟล์นี้)
            </button>
          </div>,
          document.body
        )}

      {/* Popup Shared Slide Viewer (Portal z-[220]) */}
      {viewingSlide &&
        (() => {
          const sl = viewingSlide.slides?.[viewingSlide.idx]
          if (!sl) return null
          return createPortal(
            <div
              onClick={() => setViewingSlide(null)}
              className="fixed inset-0 z-[220] flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs sm:p-6"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="flex h-[82vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] text-[#1C1917] shadow-2xl"
              >
                <div className="flex shrink-0 items-center justify-between border-b border-[#EFECE4] bg-[#F7F5F0] px-4 py-2.5 text-xs">
                  <div className="flex min-w-0 items-center gap-2 font-extrabold">
                    <span className="truncate text-[#1C1917]">
                      {sl.title || sl.filename || viewingSlide.subjectTitle}
                    </span>
                    {viewingSlide.slides.length > 1 && (
                      <div className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#D6D0C4] bg-white px-1.5 py-0.5">
                        <button
                          type="button"
                          disabled={viewingSlide.idx <= 0}
                          onClick={() =>
                            setViewingSlide((v) => ({ ...v, idx: Math.max(0, v.idx - 1) }))
                          }
                          className="rounded-full p-0.5 text-[#57534E] hover:bg-[#EFECE4] disabled:opacity-30"
                          title="สไลด์ก่อนหน้า"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </button>
                        <span className="px-1 font-mono text-[11px] font-bold text-[#1B4332]">
                          {viewingSlide.idx + 1} / {viewingSlide.slides.length}
                        </span>
                        <button
                          type="button"
                          disabled={viewingSlide.idx >= viewingSlide.slides.length - 1}
                          onClick={() =>
                            setViewingSlide((v) => ({
                              ...v,
                              idx: Math.min(v.slides.length - 1, v.idx + 1),
                            }))
                          }
                          className="rounded-full p-0.5 text-[#57534E] hover:bg-[#EFECE4] disabled:opacity-30"
                          title="สไลด์ถัดไป"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {sl.kind === 'embed' && (
                      <a
                        href={sl.rawUrl || sl.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-[#D6D0C4] bg-white px-2.5 py-1 font-bold text-[#57534E] hover:border-[#1B4332] hover:text-[#1B4332]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> แท็บใหม่
                      </a>
                    )}
                    {sl.kind === 'html' && (sl.htmlContent || previewHtmlCache[sl.id]) && (
                      <button
                        type="button"
                        onClick={() => openSharedHtmlInNewTab(sl)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#D6D0C4] bg-white px-2.5 py-1 font-bold text-[#57534E] hover:border-[#1B4332] hover:text-[#1B4332]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> แท็บใหม่
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setViewingSlide(null)}
                      className="rounded-lg p-1.5 text-[#78716C] hover:bg-[#EFECE4] hover:text-[#1C1917]"
                      title="ปิด (Esc)"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div
                  className={`relative flex flex-1 items-center justify-center overflow-hidden bg-[#F7F5F0] ${
                    sl.kind === 'html' || sl.kind === 'embed' ? 'p-0' : 'p-4 sm:p-6'
                  }`}
                >
                  {sl.kind === 'image' ? (
                    <img
                      src={sl.url}
                      alt={sl.title}
                      className="max-h-full max-w-full rounded-xl object-contain shadow-lg"
                    />
                  ) : sl.kind === 'html' ? (
                    sl.htmlContent || previewHtmlCache[sl.id] ? (
                      <iframe
                        key={sl.id}
                        srcDoc={sl.htmlContent || previewHtmlCache[sl.id]}
                        title={sl.title}
                        sandbox="allow-scripts allow-forms allow-popups allow-modals"
                        className="h-full w-full border-0 bg-white"
                        allowFullScreen
                      />
                    ) : (
                      <div className="text-xs font-bold text-[#78716C]">กำลังโหลดหน้า HTML...</div>
                    )
                  ) : sl.kind === 'file' ? (
                    sl.embedUrl ? (
                      <iframe
                        key={sl.id}
                        src={sl.embedUrl}
                        title={sl.title}
                        className="h-full w-full rounded-xl border border-[#D6D0C4] bg-white shadow-sm"
                        allowFullScreen
                      />
                    ) : (
                      <div className="max-w-md space-y-4 rounded-2xl border border-[#E2DDD2] bg-white p-8 text-center shadow-sm">
                        <FileText className="mx-auto h-12 w-12 text-[#1B4332]" />
                        <div className="text-base font-extrabold text-[#1C1917]">{sl.filename || sl.title}</div>
                        <button
                          type="button"
                          onClick={() => handleDownloadSharedSlide(sl)}
                          className="inline-flex items-center gap-2 rounded-xl bg-[#1B4332] px-5 py-2.5 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326]"
                        >
                          <Download className="h-4 w-4" />
                          ดาวน์โหลดไฟล์สไลด์
                        </button>
                      </div>
                    )
                  ) : sl.kind === 'embed' ? (
                    <iframe
                      key={sl.id}
                      src={sl.url}
                      title={sl.title}
                      className="h-full w-full border-0 bg-white"
                      allowFullScreen
                    />
                  ) : (
                    <div className="flex h-full max-h-[68vh] w-full max-w-3xl flex-col justify-center rounded-2xl bg-[#1B4332] p-8 text-[#FFFDF9] shadow-lg sm:p-12">
                      <h2 className="text-2xl font-black leading-tight sm:text-4xl">{sl.title}</h2>
                      {sl.body && (
                        <p className="mt-4 whitespace-pre-line text-base leading-relaxed opacity-90 sm:text-xl">
                          {sl.body}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>,
            document.body
          )
        })()}
    </div>
  )
}
