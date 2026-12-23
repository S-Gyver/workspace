import { useEffect, useMemo, useState } from 'react'
import { uiConfirm } from '../../lib/uiDialog'
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileUp,
  Globe,
  Lock,
  Play,
  Plus,
  Save,
  Search,
  Share2,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react'
import {
  cleanupStaleQuickPlaySessionsAsync,
  cloneQuizToMyBankAsync,
  createClassroomSessionAsync,
  createQuizAsync,
  deleteQuizAsync,
  fetchMyQuizzesAsync,
  fetchPublicQuizzesAsync,
  findQuizByShareCodeAsync,
  generateShareCode,
  parseBulkQuizText,
  updateQuizAsync,
} from '../../lib/quizStore'
import ScoringLobbyModal from '../classroom/ScoringLobbyModal'

const LETTERS = ['A', 'B', 'C', 'D']

const AI_QUIZ_PROMPT = `ช่วยสร้างชุดคำถามปรนัย 4 ตัวเลือก จำนวน [ใส่จำนวนข้อ เช่น 20] ข้อ
หัวข้อ/เรื่อง: [ระบุหัวข้อ หรือวางเนื้อหาที่ต้องการออกคำถามตรงนี้]
ระดับความยาก: [ง่าย / ปานกลาง / ยาก]

ข้อกำหนดสำคัญมาก: กรุณาจัดรูปแบบคำตอบตามแพทเทิร์นด้านล่างนี้เท่านั้น (ห้ามใส่คำนำหรือข้อความอื่นปน) เพื่อให้คัดลอกไปวางในระบบ Gyver Quiz ได้ทันที:

ข้อ 1. [คำถามข้อที่ 1]
A. [ตัวเลือก A]
B. [ตัวเลือก B]
C. [ตัวเลือก C]
D. [ตัวเลือก D]
คำตอบ [A/B/C/D]

ข้อ 2. [คำถามข้อที่ 2]
A. [ตัวเลือก A]
B. [ตัวเลือก B]
C. [ตัวเลือก C]
D. [ตัวเลือก D]
คำตอบ [A/B/C/D]

(ทำต่อเนื่องจนครบตามจำนวนข้อที่ระบุ)`

const EMPTY_QUESTION = () => ({
  id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  prompt: '',
  choices: ['', '', '', ''],
  answerIndex: 0,
  explanation: '',
})

export default function GyverQuizPage({ currentUser, onBackToBoard, onToast }) {
  const [bankTab, setBankTab] = useState('mine') // 'mine' | 'community'
  const [myQuizzes, setMyQuizzes] = useState([])
  const [publicQuizzes, setPublicQuizzes] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [codeInput, setCodeInput] = useState('')
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)

  // Editable draft of currently selected quiz (when in 'mine')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('')
  const [isPublic, setIsPublic] = useState(false)
  const [shareCode, setShareCode] = useState('')
  const [timeMinutes, setTimeMinutes] = useState(15)
  const [passingPercent, setPassingPercent] = useState(70)
  const [questions, setQuestions] = useState([])
  const [saving, setSaving] = useState(false)
  const [cloning, setCloning] = useState(false)

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newCategory, setNewCategory] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [newIsPublic, setNewIsPublic] = useState(false)
  const [showImportModal, setShowImportModal] = useState(false)
  const [importText, setImportText] = useState('')
  const [quickLobbySession, setQuickLobbySession] = useState(null)
  const [launchingLobby, setLaunchingLobby] = useState(false)

  const handleQuickPlayQuiz = async (quizOverride = null) => {
    if (launchingLobby) return
    const targetQuizId = quizOverride ? quizOverride.id : selectedId
    const targetTitle = quizOverride ? quizOverride.title : title.trim() || 'Gyver Quiz'
    const targetQuestions = quizOverride ? quizOverride.questions || [] : questions
    const targetTime = quizOverride ? quizOverride.timeMinutes || 15 : Number(timeMinutes) || 15
    const targetPass = quizOverride ? quizOverride.passingPercent || 70 : Number(passingPercent) || 70

    if (!targetQuizId) return
    if (!targetQuestions.length) {
      onToast?.('กรุณาเพิ่มคำถามอย่างน้อย 1 ข้อก่อนเปิดห้องเล่น')
      return
    }

    setLaunchingLobby(true)
    try {
      // ถ้าเป็นชุดของตัวเอง บันทึกล่าสุดให้ก่อนเปิด Lobby
      if (!quizOverride && isEditingOwn) {
        const updated = await updateQuizAsync(selectedId, {
          title: title.trim() || 'ชุดคำถามไม่มีชื่อ',
          description,
          category,
          timeMinutes: targetTime,
          passingPercent: targetPass,
          isPublic,
          shareCode: shareCode || generateShareCode(),
          questions,
        })
        setMyQuizzes((prev) => prev.map((q) => (q.id === updated.id ? updated : q)))
      }

      // กวาดล้างห้องเล่นสดเก่าที่ถูกปิดแท็บทิ้งไว้เกิน 24 ชม. อัตโนมัติ
      cleanupStaleQuickPlaySessionsAsync(24).catch(() => {})

      const session = await createClassroomSessionAsync({
        classroomId: null,
        quizId: targetQuizId,
        title: targetTitle,
        questionCount: Math.min(10, targetQuestions.length),
        timeMinutes: targetTime,
        passingPercent: targetPass,
        maxScore: 10,
      })
      setQuickLobbySession(session)
    } catch (err) {
      onToast?.(err?.message || 'เปิดห้อง Lobby ไม่สำเร็จ')
    } finally {
      setLaunchingLobby(false)
    }
  }
  const [copiedPrompt, setCopiedPrompt] = useState(false)

  const handleCopyAiPrompt = () => {
    navigator.clipboard?.writeText(AI_QUIZ_PROMPT)
    setCopiedPrompt(true)
    onToast?.('คัดลอก Prompt แล้ว นำไปวางสั่ง Gemini / ChatGPT ได้เลย!')
    setTimeout(() => setCopiedPrompt(false), 2200)
  }

  const loadAll = async () => {
    setLoading(true)
    try {
      const [mine, pub] = await Promise.all([
        fetchMyQuizzesAsync(currentUser?.id),
        fetchPublicQuizzesAsync(),
      ])
      setMyQuizzes(mine)
      setPublicQuizzes(pub)
      if (mine.length > 0 && !selectedId) {
        selectQuiz(mine[0])
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [currentUser?.id])

  const selectQuiz = (q) => {
    setSelectedId(q.id)
    setMobileSidebarOpen(false)
    setTitle(q.title || '')
    setDescription(q.description || '')
    setCategory(q.category || '')
    setIsPublic(Boolean(q.isPublic))
    setShareCode(q.shareCode || '')
    setTimeMinutes(q.defaultTimeMinutes || 15)
    setPassingPercent(q.passingPercent || 70)
    setQuestions(Array.isArray(q.questions) ? q.questions : [])
  }

  const activeList = useMemo(() => {
    const src = bankTab === 'mine' ? myQuizzes : publicQuizzes
    const q = searchQuery.trim().toLowerCase()
    if (!q) return src
    return src.filter(
      (item) =>
        (item.title || '').toLowerCase().includes(q) ||
        (item.category || '').toLowerCase().includes(q) ||
        (item.shareCode || '').toLowerCase().includes(q) ||
        (item.authorName || '').toLowerCase().includes(q)
    )
  }, [bankTab, myQuizzes, publicQuizzes, searchQuery])

  const selectedPublicQuiz = useMemo(
    () => publicQuizzes.find((q) => q.id === selectedId) || null,
    [publicQuizzes, selectedId]
  )

  const selectedMyQuiz = useMemo(
    () => myQuizzes.find((q) => q.id === selectedId) || null,
    [myQuizzes, selectedId]
  )

  const isEditingOwn = bankTab === 'mine' && Boolean(selectedMyQuiz)

  const handleCreateQuiz = async (e) => {
    e.preventDefault()
    if (!newTitle.trim()) return
    try {
      const created = await createQuizAsync({
        ownerId: currentUser?.id || null,
        authorName: currentUser?.name || '',
        title: newTitle,
        description: newDesc,
        category: newCategory,
        isPublic: newIsPublic,
        questions: [],
      })
      setMyQuizzes((prev) => [created, ...prev])
      if (created.isPublic) {
        setPublicQuizzes((prev) => [created, ...prev])
      }
      setBankTab('mine')
      selectQuiz(created)
      setNewTitle('')
      setNewCategory('')
      setNewDesc('')
      setNewIsPublic(false)
      setShowCreateModal(false)
      onToast?.(`สร้างชุดคำถาม "${created.title}" เรียบร้อยแล้ว`)
    } catch (err) {
      onToast?.(err?.message || 'สร้างชุดคำถามไม่สำเร็จ (ตรวจสอบว่ารัน SQL เพิ่มคอลัมน์ใน quizzes แล้ว)')
    }
  }

  const handleSaveQuiz = async () => {
    if (!selectedId || !isEditingOwn) return
    setSaving(true)
    try {
      const nextCode = shareCode || generateShareCode()
      const updated = await updateQuizAsync(selectedId, {
        title: title.trim() || 'ชุดคำถามไม่มีชื่อ',
        description,
        category,
        authorName: currentUser?.name || '',
        isPublic,
        shareCode: nextCode,
        defaultTimeMinutes: timeMinutes,
        passingPercent,
        questions,
      })
      setShareCode(updated.shareCode)
      setMyQuizzes((prev) => prev.map((q) => (q.id === updated.id ? updated : q)))
      setPublicQuizzes((prev) => {
        const without = prev.filter((q) => q.id !== updated.id)
        return updated.isPublic ? [updated, ...without] : without
      })
      onToast?.('บันทึกชุดคำถามเรียบร้อยแล้ว')
    } catch (err) {
      onToast?.(err?.message || 'บันทึกไม่สำเร็จ')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteQuiz = async (quiz) => {
    if (!(await uiConfirm(`ยืนยันการลบชุดคำถาม "${quiz.title}" ออกจากระบบ?`))) return
    try {
      await deleteQuizAsync(quiz.id)
      const remaining = myQuizzes.filter((q) => q.id !== quiz.id)
      setMyQuizzes(remaining)
      setPublicQuizzes((prev) => prev.filter((q) => q.id !== quiz.id))
      if (selectedId === quiz.id) {
        if (remaining.length > 0) selectQuiz(remaining[0])
        else {
          setSelectedId('')
          setTitle('')
          setDescription('')
          setCategory('')
          setQuestions([])
        }
      }
      onToast?.(`ลบชุดคำถาม "${quiz.title}" แล้ว`)
    } catch (err) {
      onToast?.(err?.message || 'ลบไม่สำเร็จ')
    }
  }

  const handleLookupCode = async (e) => {
    e.preventDefault()
    const clean = codeInput.trim().toUpperCase()
    if (!clean) return
    const found = await findQuizByShareCodeAsync(clean)
    if (!found) {
      onToast?.(`ไม่พบชุดคำถามรหัส ${clean}`)
      return
    }
    setBankTab('community')
    setPublicQuizzes((prev) => (prev.some((x) => x.id === found.id) ? prev : [found, ...prev]))
    selectQuiz(found)
    setCodeInput('')
    onToast?.(`พบชุดคำถาม "${found.title}" แล้ว`)
  }

  const handleCloneQuiz = async (quiz) => {
    if (!quiz) return
    setCloning(true)
    try {
      const cloned = await cloneQuizToMyBankAsync(quiz, {
        ownerId: currentUser?.id || null,
        authorName: currentUser?.name || '',
      })
      setMyQuizzes((prev) => [cloned, ...prev])
      setPublicQuizzes((prev) =>
        prev.map((q) => (q.id === quiz.id ? { ...q, cloneCount: (q.cloneCount || 0) + 1 } : q))
      )
      setBankTab('mine')
      selectQuiz(cloned)
      onToast?.(`คัดลอก "${quiz.title}" มาไว้ในคลังของคุณแล้ว!`)
    } catch (err) {
      onToast?.(err?.message || 'คัดลอกไม่สำเร็จ')
    } finally {
      setCloning(false)
    }
  }

  const handleCopyShareCode = () => {
    if (!shareCode) return
    navigator.clipboard?.writeText(shareCode)
    onToast?.(`คัดลอกรหัสแชร์ ${shareCode} แล้ว`)
  }

  const handleAddQuestion = () => {
    setQuestions((prev) => [...prev, EMPTY_QUESTION()])
  }

  const handleUpdateQuestion = (index, patch) => {
    setQuestions((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)))
  }

  const handleUpdateChoice = (qIndex, cIndex, val) => {
    setQuestions((prev) =>
      prev.map((item, i) => {
        if (i !== qIndex) return item
        const nextChoices = [...(item.choices || ['', '', '', ''])]
        nextChoices[cIndex] = val
        return { ...item, choices: nextChoices }
      })
    )
  }

  const handleRemoveQuestion = (index) => {
    setQuestions((prev) => prev.filter((_, i) => i !== index))
  }

  const importPreview = useMemo(() => parseBulkQuizText(importText), [importText])

  const handleBulkImport = async (saveImmediately = false) => {
    const parsed = importPreview
    if (!parsed.length) {
      onToast?.('ไม่พบคำถามในรูปแบบที่รองรับ กรุณาตรวจสอบข้อความอีกครั้ง')
      return
    }
    const nextQuestions = [...questions, ...parsed]
    setQuestions(nextQuestions)
    setImportText('')
    setShowImportModal(false)

    if (saveImmediately && selectedId && isEditingOwn) {
      setSaving(true)
      try {
        const nextCode = shareCode || generateShareCode()
        const updated = await updateQuizAsync(selectedId, {
          title: title.trim() || 'ชุดคำถามไม่มีชื่อ',
          description,
          category,
          authorName: currentUser?.name || '',
          isPublic,
          shareCode: nextCode,
          defaultTimeMinutes: timeMinutes,
          passingPercent,
          questions: nextQuestions,
        })
        setShareCode(updated.shareCode)
        setMyQuizzes((prev) => prev.map((q) => (q.id === updated.id ? updated : q)))
        setPublicQuizzes((prev) => {
          const without = prev.filter((q) => q.id !== updated.id)
          return updated.isPublic ? [updated, ...without] : without
        })
        onToast?.(`นำเข้า ${parsed.length} ข้อ และบันทึกเรียบร้อยแล้ว!`)
      } catch (err) {
        onToast?.(err?.message || 'นำเข้าแล้ว แต่บันทึกไม่สำเร็จ กรุณากดบันทึกอีกครั้ง')
      } finally {
        setSaving(false)
      }
    } else {
      onToast?.(`นำเข้าคำถามเพิ่ม ${parsed.length} ข้อแล้ว`)
    }
  }

  return (
    <div className="fixed inset-0 top-14 z-30 flex bg-[#F7F5F0] text-[#1C1917] select-text">
      {/* Mobile Sidebar Backdrop */}
      {mobileSidebarOpen && (
        <div
          onClick={() => setMobileSidebarOpen(false)}
          className="fixed inset-0 top-14 z-30 bg-black/45 backdrop-blur-xs md:hidden"
        />
      )}

      {/* Left Sidebar (Drawer on mobile, static on desktop) */}
      <aside
        className={`fixed inset-y-0 left-0 top-14 z-40 flex w-[85vw] max-w-xs shrink-0 flex-col border-r border-[#E2DDD2] bg-[#EFECE4] shadow-2xl transition-transform duration-200 md:static md:w-76 md:translate-x-0 md:shadow-none ${
          mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-[#E2DDD2] px-4 py-3.5">
          <button
            type="button"
            onClick={onBackToBoard}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534E] transition hover:text-[#1C1917]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            กลับหน้ากระดาน
          </button>
          <span className="rounded bg-[#1B4332] px-2 py-0.5 text-[10px] font-bold text-[#FFFDF9]">
            GYVER QUIZ
          </span>
        </div>

        {/* Bank Switcher: Mine vs Community */}
        <div className="p-3 pb-2">
          <div className="grid grid-cols-2 rounded-xl border border-[#D6D0C4] bg-[#E6E2D8] p-1">
            <button
              type="button"
              onClick={() => {
                setBankTab('mine')
                if (myQuizzes.length > 0) selectQuiz(myQuizzes[0])
                else setSelectedId('')
              }}
              className={`rounded-lg py-1.5 text-xs font-bold transition ${
                bankTab === 'mine'
                  ? 'bg-[#FFFDF9] text-[#1B4332] shadow-xs'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              คลังของฉัน ({myQuizzes.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setBankTab('community')
                if (publicQuizzes.length > 0) selectQuiz(publicQuizzes[0])
                else setSelectedId('')
              }}
              className={`rounded-lg py-1.5 text-xs font-bold transition ${
                bankTab === 'community'
                  ? 'bg-[#FFFDF9] text-[#1B4332] shadow-xs'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              คลังแบ่งปัน ({publicQuizzes.length})
            </button>
          </div>
        </div>

        {/* Search + Create / Code Lookup */}
        <div className="space-y-2 px-3 pb-3">
          <div className="flex items-center gap-2 rounded-lg border border-[#D6D0C4] bg-[#FFFDF9] px-2.5 py-1.5 focus-within:border-[#1B4332]">
            <Search className="h-3.5 w-3.5 text-[#78716C]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาชื่อ หมวดหมู่ รหัสแชร์..."
              className="w-full bg-transparent text-xs outline-none"
            />
          </div>

          {bankTab === 'mine' ? (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#1B4332] py-2 text-xs font-bold text-[#FFFDF9] transition hover:bg-[#143326]"
            >
              <Plus className="h-3.5 w-3.5" />
              สร้างชุดคำถามใหม่
            </button>
          ) : (
            <form onSubmit={handleLookupCode} className="flex gap-1.5">
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder="กรอกรหัสแชร์ 4 หลัก..."
                inputMode="numeric"
                maxLength={4}
                className="flex-1 rounded-lg border border-[#D6D0C4] bg-[#FFFDF9] px-2.5 py-1.5 font-mono text-xs uppercase outline-none focus:border-[#1B4332]"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#1B4332] px-3 py-1.5 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326]"
              >
                ค้นหา
              </button>
            </form>
          )}
        </div>

        {/* Quiz List */}
        <div className="flex-1 space-y-1.5 overflow-y-auto px-3 pb-4">
          {loading ? (
            <div className="px-2 py-6 text-center text-xs text-[#78716C]">กำลังโหลดคลังคำถาม...</div>
          ) : activeList.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D6D0C4] bg-[#F7F5F0] p-4 text-center text-xs text-[#78716C]">
              {bankTab === 'mine'
                ? 'ยังไม่มีชุดคำถาม กดปุ่ม "+ สร้างชุดคำถามใหม่" ด้านบน'
                : 'ยังไม่มีชุดคำถามสาธารณะ หรือลองกรอกรหัสแชร์ 4 หลัก'}
            </div>
          ) : (
            activeList.map((q) => {
              const active = q.id === selectedId
              return (
                <div
                  key={q.id}
                  onClick={() => selectQuiz(q)}
                  className={`group flex cursor-pointer items-start justify-between gap-2 rounded-xl border p-3 transition ${
                    active
                      ? 'border-[#1B4332] bg-[#FFFDF9] shadow-xs'
                      : 'border-transparent bg-transparent hover:border-[#D6D0C4] hover:bg-[#F7F5F0]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {q.isPublic ? (
                        <Globe className="h-3 w-3 shrink-0 text-[#1B4332]" title="แบ่งปันสาธารณะ" />
                      ) : (
                        <Lock className="h-3 w-3 shrink-0 text-[#A8A29E]" title="ส่วนตัว" />
                      )}
                      <span className="truncate text-xs font-extrabold text-[#1C1917]">{q.title}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-[#78716C]">
                      <span>{q.questions.length} ข้อ</span>
                      {q.category && (
                        <>
                          <span>•</span>
                          <span className="rounded bg-[#EFECE4] px-1.5 py-0.5 font-semibold text-[#57534E]">
                            {q.category}
                          </span>
                        </>
                      )}
                      {bankTab === 'community' && q.authorName && (
                        <>
                          <span>•</span>
                          <span>โดย {q.authorName}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {bankTab === 'mine' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleDeleteQuiz(q)
                      }}
                      className="rounded p-1 text-[#A8A29E] opacity-0 transition hover:bg-[#FEE2E2] hover:text-[#991B1B] group-hover:opacity-100"
                      title="ลบชุดคำถาม"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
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
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#D6D0C4] bg-[#FFFDF9] px-3 py-1.5 text-xs font-bold text-[#1B4332]"
            >
              <BookOpen className="h-3.5 w-3.5" />
              เลือกชุดคำถาม ({myQuizzes.length})
            </button>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center gap-1 rounded-lg bg-[#1B4332] px-2.5 py-1.5 text-xs font-bold text-[#FFFDF9]"
            >
              <Plus className="h-3.5 w-3.5" /> สร้าง
            </button>
          </div>
        </div>
        {!selectedId ? (
          <div className="mx-auto flex max-w-md flex-col items-center justify-center rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] px-6 py-14 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E6F0EA] text-[#1B4332]">
              <BookOpen className="h-6 w-6" />
            </div>
            <h2 className="text-lg font-extrabold text-[#1C1917]">คลังคำถามกลาง Gyver Quiz</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#78716C]">
              สร้างชุดคำถามไว้ที่เดียว ใช้ได้ทั้งจัดสอบ เล่นเกม และเปิดแบ่งปันให้ผู้อื่นคัดลอกไปใช้ได้
            </p>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-5 py-2.5 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326]"
            >
              <Plus className="h-4 w-4" />
              สร้างชุดคำถามแรก
            </button>
          </div>
        ) : !isEditingOwn && selectedPublicQuiz ? (
          /* READ-ONLY COMMUNITY PREVIEW + CLONE */
          <div className="mx-auto max-w-4xl space-y-6 pb-16">
            <div className="rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#E6F0EA] px-2.5 py-0.5 text-[10px] font-bold text-[#1B4332]">
                      <Globe className="h-3 w-3" />
                      คลังแบ่งปันสาธารณะ
                    </span>
                    {selectedPublicQuiz.category && (
                      <span className="rounded-full bg-[#EFECE4] px-2.5 py-0.5 text-[10px] font-bold text-[#57534E]">
                        {selectedPublicQuiz.category}
                      </span>
                    )}
                    {selectedPublicQuiz.shareCode && (
                      <span className="font-mono text-[11px] font-bold text-[#78716C]">
                        รหัส: {selectedPublicQuiz.shareCode}
                      </span>
                    )}
                  </div>
                  <h1 className="mt-2 text-xl font-extrabold text-[#1C1917]">
                    {selectedPublicQuiz.title}
                  </h1>
                  {selectedPublicQuiz.description && (
                    <p className="mt-1 text-xs text-[#78716C]">{selectedPublicQuiz.description}</p>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-[#78716C]">
                    <span>ผู้สร้าง: {selectedPublicQuiz.authorName || 'ไม่ระบุ'}</span>
                    <span>•</span>
                    <span>{selectedPublicQuiz.questions.length} ข้อ</span>
                    <span>•</span>
                    <span>ถูกนำไปใช้แล้ว {selectedPublicQuiz.cloneCount} ครั้ง</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={launchingLobby}
                    onClick={() => handleQuickPlayQuiz(selectedPublicQuiz)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#D97706] px-4 py-2.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-[#B45309] disabled:opacity-50"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    {launchingLobby ? 'กำลังเปิดห้อง...' : 'ใช้คำถามชุดนี้'}
                  </button>
                  <button
                    type="button"
                    disabled={cloning}
                    onClick={() => handleCloneQuiz(selectedPublicQuiz)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-4 py-2.5 text-xs font-bold text-[#FFFDF9] transition hover:bg-[#143326] disabled:opacity-50"
                  >
                    <Download className="h-4 w-4" />
                    {cloning ? 'กำลังคัดลอก...' : 'คัดลอกไปใช้ในคลังของฉัน'}
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              {selectedPublicQuiz.questions.map((q, idx) => (
                <div key={q.id || idx} className="rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5">
                  <div className="mb-2 text-xs font-extrabold text-[#1B4332]">ข้อที่ {idx + 1}</div>
                  <div className="whitespace-pre-wrap text-sm font-semibold text-[#1C1917]">{q.prompt}</div>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {LETTERS.map((letter, cIdx) => {
                      const isCorrect = q.answerIndex === cIdx
                      return (
                        <div
                          key={letter}
                          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
                            isCorrect
                              ? 'border-[#1B4332] bg-[#E6F0EA]/60 font-bold text-[#1B4332]'
                              : 'border-[#E2DDD2] bg-[#F7F5F0] text-[#44403C]'
                          }`}
                        >
                          <span className="font-mono font-extrabold">{letter}.</span>
                          <span>{(q.choices || [])[cIdx] || '-'}</span>
                        </div>
                      )
                    })}
                  </div>
                  {q.explanation && (
                    <div className="mt-2.5 text-[11px] text-[#78716C]">เฉลย: {q.explanation}</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : (
          /* OWNER EDITOR */
          <div className="mx-auto max-w-4xl space-y-6 pb-16">
            {/* Quiz Header Card */}
            <div className="rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1 space-y-2.5">
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="ชื่อชุดคำถาม..."
                    className="w-full border-b border-transparent bg-transparent text-xl font-extrabold text-[#1C1917] outline-none focus:border-[#1B4332]"
                  />
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="คำอธิบายสั้นๆ (ไม่บังคับ)"
                    className="w-full bg-transparent text-xs text-[#78716C] outline-none focus:text-[#1C1917]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowImportModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3.5 py-2 text-xs font-bold text-[#1C1917] hover:border-[#1B4332]"
                  >
                    <FileUp className="h-3.5 w-3.5 text-[#1B4332]" />
                    วางข้อความนำเข้า
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveQuiz}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-bold text-[#FFFDF9] transition hover:bg-[#143326] disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {saving ? 'กำลังบันทึก...' : 'บันทึกชุดคำถาม'}
                  </button>
                </div>
              </div>

              {/* Metadata & Share Controls */}
              <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[#EFECE4] pt-4 text-xs text-[#57534E]">
                <label className="inline-flex items-center gap-1.5">
                  <Tag className="h-3.5 w-3.5 text-[#1B4332]" />
                  <input
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="หมวดหมู่ (เช่น คอมพิวเตอร์)"
                    className="w-40 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-2.5 py-1 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
                  />
                </label>

                <label className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-[#1B4332]" />
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={timeMinutes}
                    onChange={(e) => setTimeMinutes(Number(e.target.value) || 15)}
                    className="w-14 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-2 py-1 text-center font-mono text-xs font-bold outline-none focus:border-[#1B4332]"
                  />
                  <span>นาที</span>
                </label>

                <label className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#1B4332]" />
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={passingPercent}
                    onChange={(e) => setPassingPercent(Number(e.target.value) || 70)}
                    className="w-14 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-2 py-1 text-center font-mono text-xs font-bold outline-none focus:border-[#1B4332]"
                  />
                  <span>% ผ่าน</span>
                </label>

                <div className="ml-auto flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={launchingLobby}
                    onClick={() => handleQuickPlayQuiz()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B4332] px-3.5 py-1.5 text-xs font-extrabold text-[#FFFDF9] shadow-xs transition hover:bg-[#143326] disabled:opacity-50"
                    title="สร้างห้อง Lobby เล่นสดทันทีโดยไม่ต้องสร้างห้องเรียน (ไม่เก็บคะแนน)"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    {launchingLobby ? 'กำลังเปิดห้อง...' : 'ใช้คำถามชุดนี้'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsPublic((v) => !v)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                      isPublic
                        ? 'border-[#1B4332] bg-[#E6F0EA] text-[#1B4332]'
                        : 'border-[#D6D0C4] bg-[#F7F5F0] text-[#57534E]'
                    }`}
                  >
                    {isPublic ? <Globe className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                    {isPublic ? 'แบ่งปันสาธารณะ' : 'ส่วนตัว'}
                  </button>

                  {shareCode && (
                    <button
                      type="button"
                      onClick={handleCopyShareCode}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6D0C4] bg-[#FFFDF9] px-2.5 py-1.5 font-mono text-xs font-bold text-[#1C1917] hover:border-[#1B4332]"
                      title="คัดลอกรหัสแชร์ให้คนอื่นนำไปใช้"
                    >
                      <Share2 className="h-3.5 w-3.5 text-[#1B4332]" />
                      {shareCode}
                      <Copy className="h-3 w-3 text-[#78716C]" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Questions List */}
            <div className="space-y-4">
              {questions.map((q, qIdx) => (
                <div
                  key={q.id || qIdx}
                  className="rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5"
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <span className="rounded-lg bg-[#EFECE4] px-2.5 py-1 text-xs font-extrabold text-[#1B4332]">
                      ข้อที่ {qIdx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveQuestion(qIdx)}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-[#991B1B] hover:bg-[#FEE2E2]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      ลบข้อนี้
                    </button>
                  </div>

                  <textarea
                    rows={2}
                    value={q.prompt}
                    onChange={(e) => handleUpdateQuestion(qIdx, { prompt: e.target.value })}
                    placeholder="พิมพ์โจทย์คำถาม..."
                    className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-sm outline-none focus:border-[#1B4332] focus:bg-white"
                  />

                  <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                    {LETTERS.map((letter, cIdx) => {
                      const isCorrect = q.answerIndex === cIdx
                      return (
                        <div
                          key={letter}
                          className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 transition ${
                            isCorrect
                              ? 'border-[#1B4332] bg-[#E6F0EA]/60'
                              : 'border-[#E2DDD2] bg-[#F7F5F0]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleUpdateQuestion(qIdx, { answerIndex: cIdx })}
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-extrabold transition ${
                              isCorrect
                                ? 'bg-[#1B4332] text-[#FFFDF9]'
                                : 'bg-[#E2DDD2] text-[#57534E] hover:bg-[#D6D0C4]'
                            }`}
                            title="คลิกเพื่อตั้งเป็นคำตอบที่ถูก"
                          >
                            {letter}
                          </button>
                          <input
                            type="text"
                            value={(q.choices || [])[cIdx] || ''}
                            onChange={(e) => handleUpdateChoice(qIdx, cIdx, e.target.value)}
                            placeholder={`ตัวเลือก ${letter}`}
                            className="w-full bg-transparent text-xs outline-none"
                          />
                        </div>
                      )
                    })}
                  </div>

                  <div className="mt-3">
                    <input
                      type="text"
                      value={q.explanation || ''}
                      onChange={(e) => handleUpdateQuestion(qIdx, { explanation: e.target.value })}
                      placeholder="คำอธิบายเฉลยสั้นๆ (ไม่บังคับ)"
                      className="w-full rounded-lg border border-[#EFECE4] bg-[#F7F5F0]/70 px-3 py-1.5 text-xs text-[#57534E] outline-none focus:border-[#1B4332] focus:bg-white"
                    />
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={handleAddQuestion}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#D6D0C4] bg-[#FFFDF9]/60 py-4 text-xs font-extrabold text-[#1B4332] transition hover:border-[#1B4332] hover:bg-[#FFFDF9]"
              >
                <Plus className="h-4 w-4" />
                เพิ่มคำถามข้อใหม่
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Create Quiz Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateQuiz}
            className="w-full max-w-sm space-y-3.5 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-[#1B4332]">สร้างชุดคำถามใหม่</h3>
              <button type="button" onClick={() => setShowCreateModal(false)} className="text-[#78716C] hover:text-[#1C1917]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">ชื่อชุดคำถาม *</label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="เช่น คำถามพื้นฐาน HTML & CSS"
                className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">หมวดหมู่ (ไม่บังคับ)</label>
              <input
                type="text"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="เช่น คอมพิวเตอร์, อบรม, เกมตอบคำถาม"
                className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">คำอธิบาย (ไม่บังคับ)</label>
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="รายละเอียดสั้นๆ"
                className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#E2DDD2] bg-[#F7F5F0] px-3 py-2 text-xs font-bold text-[#1C1917]">
              <input
                type="checkbox"
                checked={newIsPublic}
                onChange={(e) => setNewIsPublic(e.target.checked)}
                className="h-4 w-4 accent-[#1B4332]"
              />
              <span>เปิดแบ่งปันสาธารณะให้คนอื่นคัดลอกไปใช้ได้</span>
            </label>
            <button
              type="submit"
              className="w-full rounded-xl bg-[#1B4332] py-2.5 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326]"
            >
              สร้างชุดคำถาม
            </button>
          </form>
        </div>
      )}

      {/* Bulk Paste Import Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
          <div className="w-full max-w-xl space-y-4 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-[#1B4332]">วางข้อความนำเข้าคำถามเป็นชุด</h3>
              <button type="button" onClick={() => setShowImportModal(false)} className="text-[#78716C] hover:text-[#1C1917]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] px-3.5 py-2.5">
              <div className="text-[11px] leading-relaxed text-[#57534E]">
                อยากให้ AI ช่วยออกข้อสอบให้ตรงแพทเทิร์น? กดคัดลอก Prompt ไปวางใน Gemini / ChatGPT ได้เลย
              </div>
              <button
                type="button"
                onClick={handleCopyAiPrompt}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#1B4332] bg-[#FFFDF9] px-3 py-1.5 text-xs font-bold text-[#1B4332] transition hover:bg-[#1B4332] hover:text-[#FFFDF9]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {copiedPrompt ? 'คัดลอก Prompt แล้ว ✓' : 'คัดลอก Prompt สั่ง AI'}
              </button>
            </div>

            <p className="text-xs leading-relaxed text-[#78716C]">
              ก๊อปวางจาก Gemini / ChatGPT ได้เลย รองรับทั้งตัวเลือกบรรทัดเดียว (<code className="rounded bg-[#EFECE4] px-1">A.a B.b C.c D.d</code> + <code className="rounded bg-[#EFECE4] px-1">คำตอบ C.c</code>) และแบบแยกบรรทัด / แยกส่วนเฉลย
            </p>
            <textarea
              rows={10}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder={'ข้อ 1. ข้อใดถูกที่สุด\nA.a B.b C.c D.d\nคำตอบ C.c\n\nข้อ 2. ข้อใดผิดที่สุด\nA.a B.b C.c D.d\nคำตอบ A.a'}
              className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] p-3 font-mono text-xs outline-none focus:border-[#1B4332] focus:bg-white"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#1B4332]">
                {importText.trim()
                  ? importPreview.length > 0
                    ? `ตรวจพบ ${importPreview.length} ข้อ พร้อมนำเข้า`
                    : 'ยังไม่พบรูปแบบคำถาม (ตรวจดูตัวเลือก A. B. C. D.)'
                  : 'วางข้อความด้านบนเพื่อตรวจสอบจำนวนข้ออัตโนมัติ'}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="rounded-xl border border-[#D6D0C4] px-3.5 py-2 text-xs font-bold text-[#57534E]"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={importPreview.length === 0}
                  onClick={() => handleBulkImport(true)}
                  className="rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-45"
                >
                  นำเข้า &amp; บันทึกเลย ({importPreview.length} ข้อ)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Quick-Play Live Lobby Modal (ไม่ต้องสร้างห้องเรียน ไม่เก็บคะแนน) */}
      {quickLobbySession && (
        <ScoringLobbyModal
          session={quickLobbySession}
          classroom={null}
          onSessionUpdated={(updated) => setQuickLobbySession(updated)}
          onClose={() => setQuickLobbySession(null)}
          onToast={onToast}
        />
      )}
    </div>
  )
}
