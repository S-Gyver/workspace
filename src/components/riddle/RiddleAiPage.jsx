import { useEffect, useMemo, useState } from 'react'
import { uiConfirm } from '../../lib/uiDialog'
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileUp,
  Flame,
  Globe,
  KeyRound,
  Lightbulb,
  Lock,
  Play,
  Plus,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings,
  Share2,
  Shuffle,
  Smile,
  Sparkles,
  Tag,
  Trash2,
  Trophy,
  X,
  XCircle,
} from 'lucide-react'
import {
  AI_RIDDLE_PROMPT,
  GEMINI_MODELS,
  GEMINI_QUOTA_EVENT,
  STARTER_RIDDLES,
  cloneRiddleSetAsync,
  createRiddleSetAsync,
  deleteRiddleSetAsync,
  generateRiddleShareCode,
  generateRiddleWithGemini,
  getGeminiQuotaStatus,
  getSavedGeminiKey,
  getSavedGeminiModel,
  judgeRiddleWithGemini,
  loadRiddleSetsAsync,
  loadUserGeminiConfigAsync,
  parseBulkRiddleText,
  resetGeminiQuotaStatus,
  saveGeminiKey,
  saveGeminiModel,
  saveUserGeminiConfigAsync,
  updateRiddleSetAsync,
} from '../../lib/geminiRiddle'
import RiddleLobbyModal from './RiddleLobbyModal'

const EMPTY_RIDDLE = () => ({
  id: `r-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  question: '',
  answer: '',
  keywords: [],
  hint: '',
})

export default function RiddleAiPage({ currentUser, onBackToBoard, onToast }) {
  // Bank state (เหมือนหน้า Gyver Quiz)
  const [allSets, setAllSets] = useState([])
  const [loading, setLoading] = useState(true)
  const [bankTab, setBankTab] = useState('mine') // 'mine' | 'community'
  const [selectedId, setSelectedId] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [codeInput, setCodeInput] = useState('')
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)

  // Editable draft of currently selected set
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('')
  const [isPublic, setIsPublic] = useState(false)
  const [shareCode, setShareCode] = useState('')
  const [items, setItems] = useState([])
  const [saving, setSaving] = useState(false)
  const [generating, setGenerating] = useState(false)

  // Modals: Create / Import / AI Key
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newCategory, setNewCategory] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [newIsPublic, setNewIsPublic] = useState(false)
  const [withStarter, setWithStarter] = useState(true)

  const [showImportModal, setShowImportModal] = useState(false)
  const [importText, setImportText] = useState('')
  const [copiedPrompt, setCopiedPrompt] = useState(false)

  // Google AI Studio config
  const [apiKey, setApiKey] = useState(() => getSavedGeminiKey())
  const [model, setModel] = useState(() => getSavedGeminiModel())
  const [quotaInfo, setQuotaInfo] = useState(() => getGeminiQuotaStatus(getSavedGeminiModel()))
  const [showKeyModal, setShowKeyModal] = useState(false)
  const [draftKey, setDraftKey] = useState(() => getSavedGeminiKey())
  const [draftModel, setDraftModel] = useState(() => getSavedGeminiModel())

  // Play Mode (Solo) & Live Multiplayer Lobby
  const [showLobbyModal, setShowLobbyModal] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)
  const [playIndex, setPlayIndex] = useState(0)
  const [userAnswer, setUserAnswer] = useState('')
  const [checking, setChecking] = useState(false)
  const [verdict, setVerdict] = useState(null)
  const [showHint, setShowHint] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const [score, setScore] = useState(0)
  const [streak, setStreak] = useState(0)

  const ownerId = currentUser?.id || 'guest'
  const authorName = currentUser?.name || 'ผู้ใช้งาน'

  // ซิงก์ API Key + โมเดลจากฐานข้อมูล (ดึงส่วนตัวก่อน ถ้าไม่มีดึงค่ารวมของระบบ)
  useEffect(() => {
    let active = true
    loadUserGeminiConfigAsync(ownerId).then((cfg) => {
      if (!active || !cfg) return
      if (cfg.apiKey && !getSavedGeminiKey()) {
        saveGeminiKey(cfg.apiKey)
        setApiKey(cfg.apiKey)
        setDraftKey(cfg.apiKey)
      }
      if (cfg.model) {
        saveGeminiModel(cfg.model)
        setModel(cfg.model)
        setDraftModel(cfg.model)
      }
    })
    return () => {
      active = false
    }
  }, [ownerId])

  const selectSet = (s) => {
    setSelectedId(s.id)
    setMobileSidebarOpen(false)
    setTitle(s.title || '')
    setDescription(s.description || '')
    setCategory(s.category || '')
    setIsPublic(Boolean(s.isPublic))
    setShareCode(s.shareCode || '')
    setItems(Array.isArray(s.items) ? s.items : [])
    setIsPlaying(false)
  }

  useEffect(() => {
    loadRiddleSetsAsync()
      .then((list) => {
        setAllSets(list)
        const mine = list.filter((s) => !currentUser?.id || s.ownerId === currentUser.id)
        if (mine.length > 0) selectSet(mine[0])
      })
      .finally(() => setLoading(false))
  }, [currentUser?.id])

  const mySets = useMemo(
    () => allSets.filter((s) => !currentUser?.id || s.ownerId === currentUser.id),
    [allSets, currentUser?.id]
  )
  const publicSets = useMemo(() => allSets.filter((s) => s.isPublic), [allSets])

  const activeList = useMemo(() => {
    const src = bankTab === 'mine' ? mySets : publicSets
    const q = searchQuery.trim().toLowerCase()
    if (!q) return src
    return src.filter(
      (s) =>
        (s.title || '').toLowerCase().includes(q) ||
        (s.category || '').toLowerCase().includes(q) ||
        (s.shareCode || '').toLowerCase().includes(q) ||
        (s.authorName || '').toLowerCase().includes(q)
    )
  }, [bankTab, mySets, publicSets, searchQuery])

  const selectedMySet = useMemo(() => mySets.find((s) => s.id === selectedId) || null, [mySets, selectedId])
  const selectedPublicSet = useMemo(
    () => publicSets.find((s) => s.id === selectedId) || allSets.find((s) => s.id === selectedId) || null,
    [publicSets, allSets, selectedId]
  )
  const isEditingOwn = bankTab === 'mine' && Boolean(selectedMySet)

  const importPreview = useMemo(() => parseBulkRiddleText(importText), [importText])

  const handleCreateSet = async (e) => {
    e.preventDefault()
    if (!newTitle.trim()) return
    try {
      const created = await createRiddleSetAsync({
        ownerId: currentUser?.id || null,
        authorName,
        title: newTitle.trim(),
        description: newDesc.trim(),
        category: newCategory.trim(),
        isPublic: newIsPublic,
        items: withStarter ? STARTER_RIDDLES.map((r) => ({ ...r, id: `r-${Date.now()}-${r.id}` })) : [],
      })
      setAllSets((prev) => [created, ...prev])
      setBankTab('mine')
      selectSet(created)
      setNewTitle('')
      setNewCategory('')
      setNewDesc('')
      setNewIsPublic(false)
      setShowCreateModal(false)
      onToast?.(`สร้างชุดคำถามกวนๆ "${created.title}" เรียบร้อยแล้ว`)
    } catch (err) {
      onToast?.(err?.message || 'สร้างชุดคำถามไม่สำเร็จ')
    }
  }

  const handleSaveSet = async (overrideItems = null) => {
    if (!selectedId || !isEditingOwn) return
    setSaving(true)
    try {
      const nextCode = shareCode || generateRiddleShareCode()
      const finalItems = overrideItems ?? items
      const updated = await updateRiddleSetAsync(selectedId, {
        title: title.trim() || 'ชุดคำถามกวนๆ',
        description: description.trim(),
        category: category.trim(),
        isPublic,
        shareCode: nextCode,
        items: finalItems,
      })
      setShareCode(updated.shareCode)
      setAllSets((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
      onToast?.('บันทึกชุดคำถามเรียบร้อยแล้ว')
    } catch (err) {
      onToast?.(err?.message || 'บันทึกไม่สำเร็จ')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteSet = async (target) => {
    if (!(await uiConfirm(`ยืนยันการลบชุดคำถาม "${target.title}"?`))) return
    try {
      await deleteRiddleSetAsync(target.id)
      const next = allSets.filter((s) => s.id !== target.id)
      setAllSets(next)
      if (selectedId === target.id) {
        const remaining = next.filter((s) => !currentUser?.id || s.ownerId === currentUser.id)
        if (remaining.length > 0) selectSet(remaining[0])
        else setSelectedId('')
      }
      onToast?.(`ลบชุด "${target.title}" แล้ว`)
    } catch (err) {
      onToast?.(err?.message || 'ลบไม่สำเร็จ')
    }
  }

  const handleLookupShareCode = (e) => {
    e.preventDefault()
    const clean = codeInput.trim()
    if (!clean) return
    const found = allSets.find((s) => String(s.shareCode || '') === clean)
    if (!found) {
      onToast?.(`ไม่พบชุดคำถามรหัส ${clean}`)
      return
    }
    setBankTab('community')
    selectSet(found)
    setCodeInput('')
    onToast?.(`พบชุดคำถาม "${found.title}" แล้ว`)
  }

  const handleCloneSet = async (source) => {
    if (!source) return
    try {
      const cloned = await cloneRiddleSetAsync(source, {
        ownerId: currentUser?.id || null,
        authorName,
      })
      setAllSets((prev) => [
        cloned,
        ...prev.map((s) => (s.id === source.id ? { ...s, cloneCount: (s.cloneCount || 0) + 1 } : s)),
      ])
      setBankTab('mine')
      selectSet(cloned)
      onToast?.(`คัดลอก "${source.title}" มาไว้ในคลังของคุณแล้ว`)
    } catch (err) {
      onToast?.(err?.message || 'คัดลอกไม่สำเร็จ')
    }
  }

  const handleAiGenerateOne = async () => {
    if (!apiKey) {
      setShowKeyModal(true)
      onToast?.('กรุณาใส่ Google AI Studio Key ก่อนเพื่อให้ AI คิดโจทย์เพิ่ม')
      return
    }
    setGenerating(true)
    try {
      const created = await generateRiddleWithGemini({
        apiKey,
        model,
        existingQuestions: items.map((i) => i.question),
      })
      const nextItems = [...items, created]
      setItems(nextItems)
      if (isEditingOwn) await handleSaveSet(nextItems)
      onToast?.('AI คิดคำถามกวนๆ เพิ่มให้ 1 ข้อและบันทึกแล้ว!')
    } catch (err) {
      onToast?.(err?.message || 'AI คิดโจทย์ไม่สำเร็จ')
    } finally {
      setGenerating(false)
    }
  }

  const handleBulkImportAndSave = async () => {
    if (importPreview.length === 0) return
    const nextItems = [...items, ...importPreview]
    setItems(nextItems)
    setImportText('')
    setShowImportModal(false)
    if (isEditingOwn) await handleSaveSet(nextItems)
  }

  const handleSaveApiSettings = async (e) => {
    e.preventDefault()
    const cleanKey = draftKey.trim()
    const keyChanged = cleanKey !== apiKey
    saveGeminiKey(cleanKey)
    saveGeminiModel(draftModel)
    setApiKey(cleanKey)
    setModel(draftModel)
    if (keyChanged) {
      resetGeminiQuotaStatus(draftModel)
    }
    setQuotaInfo(getGeminiQuotaStatus(draftModel))
    await saveUserGeminiConfigAsync(ownerId, {
      apiKey: cleanKey,
      model: draftModel,
      saveAsGlobal: currentUser?.role === 'admin',
    })
    setShowKeyModal(false)
    onToast?.(cleanKey ? 'บันทึก Google AI Studio API Key แล้ว (ซิงก์ข้ามอุปกรณ์อัตโนมัติ)' : 'ล้าง API Key แล้ว')
  }

  useEffect(() => {
    const syncQuota = () => setQuotaInfo(getGeminiQuotaStatus(model))
    syncQuota()
    window.addEventListener(GEMINI_QUOTA_EVENT, syncQuota)
    const timer = window.setInterval(syncQuota, 5000)
    return () => {
      window.removeEventListener(GEMINI_QUOTA_EVENT, syncQuota)
      window.clearInterval(timer)
    }
  }, [model])

  // Play Mode helpers (กรองเฉพาะข้อที่มีข้อความคำถามจริง)
  const activePlayItems = (isEditingOwn ? items : selectedPublicSet?.items || []).filter((r) =>
    String(r?.question || '').trim()
  )
  const currentPlayRiddle = activePlayItems[playIndex] || activePlayItems[0]

  const startPlayMode = () => {
    if (activePlayItems.length === 0) {
      onToast?.('ยังไม่มีคำถามในชุดนี้ กรุณาเพิ่มคำถามอย่างน้อย 1 ข้อก่อนเล่น')
      return
    }
    setShowLobbyModal(true)
  }

  const startSoloPlayMode = () => {
    setShowLobbyModal(false)
    setPlayIndex(0)
    setScore(0)
    setStreak(0)
    setUserAnswer('')
    setVerdict(null)
    setShowHint(false)
    setRevealed(false)
    setIsPlaying(true)
  }

  const handleSubmitPlayAnswer = async (e) => {
    e.preventDefault()
    if (!currentPlayRiddle || !userAnswer.trim() || checking) return
    setChecking(true)
    try {
      const res = await judgeRiddleWithGemini({
        riddle: currentPlayRiddle,
        userAnswer: userAnswer.trim(),
        apiKey,
        model,
      })
      setVerdict(res)
      if (res.correct) {
        if (!revealed) {
          setScore((s) => s + 1)
          setStreak((st) => st + 1)
        }
      } else {
        setStreak(0)
      }
    } catch (err) {
      onToast?.(err?.message || 'ตรวจคำตอบไม่สำเร็จ')
    } finally {
      setChecking(false)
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
            คำถามกวนๆ AI
          </span>
        </div>

        {/* Mine vs Community */}
        <div className="p-3 pb-2">
          <div className="grid grid-cols-2 rounded-xl border border-[#D6D0C4] bg-[#E6E2D8] p-1">
            <button
              type="button"
              onClick={() => {
                setBankTab('mine')
                if (mySets.length > 0) selectSet(mySets[0])
                else setSelectedId('')
              }}
              className={`rounded-lg py-1.5 text-xs font-bold transition ${
                bankTab === 'mine' ? 'bg-[#FFFDF9] text-[#1B4332] shadow-xs' : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              คลังของฉัน ({mySets.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setBankTab('community')
                if (publicSets.length > 0) selectSet(publicSets[0])
                else setSelectedId('')
              }}
              className={`rounded-lg py-1.5 text-xs font-bold transition ${
                bankTab === 'community' ? 'bg-[#FFFDF9] text-[#1B4332] shadow-xs' : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              คลังแบ่งปัน ({publicSets.length})
            </button>
          </div>
        </div>

        {/* Search + Create / Share Code */}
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
              สร้างชุดคำถามกวนๆ ใหม่
            </button>
          ) : (
            <form onSubmit={handleLookupShareCode} className="flex gap-1.5">
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="กรอกรหัสแชร์ 4 หลัก..."
                className="flex-1 rounded-lg border border-[#D6D0C4] bg-[#FFFDF9] px-2.5 py-1.5 font-mono text-xs outline-none focus:border-[#1B4332]"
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

        {/* Sets List */}
        <div className="flex-1 space-y-1.5 overflow-y-auto px-3 pb-4">
          {loading ? (
            <div className="px-2 py-6 text-center text-xs text-[#78716C]">กำลังโหลดคลังคำถาม...</div>
          ) : activeList.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#D6D0C4] bg-[#F7F5F0] p-4 text-center text-xs text-[#78716C]">
              {bankTab === 'mine'
                ? 'ยังไม่มีชุดคำถามกวนๆ กด "+ สร้างชุดคำถามกวนๆ ใหม่" ด้านบน'
                : 'ยังไม่มีชุดคำถามสาธารณะ หรือลองกรอกรหัสแชร์ 4 หลัก'}
            </div>
          ) : (
            activeList.map((s) => {
              const active = s.id === selectedId
              return (
                <div
                  key={s.id}
                  onClick={() => selectSet(s)}
                  className={`group flex cursor-pointer items-start justify-between gap-2 rounded-xl border p-3 transition ${
                    active
                      ? 'border-[#1B4332] bg-[#FFFDF9] shadow-xs'
                      : 'border-transparent hover:border-[#D6D0C4] hover:bg-[#F7F5F0]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {s.isPublic ? (
                        <Globe className="h-3 w-3 shrink-0 text-[#1B4332]" />
                      ) : (
                        <Lock className="h-3 w-3 shrink-0 text-[#A8A29E]" />
                      )}
                      <span className="truncate text-xs font-extrabold text-[#1C1917]">{s.title}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-[#78716C]">
                      <span>{(s.items || []).length} ข้อ</span>
                      {s.category && (
                        <>
                          <span>•</span>
                          <span className="rounded bg-[#EFECE4] px-1.5 py-0.5 font-semibold text-[#57534E]">
                            {s.category}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {bankTab === 'mine' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleDeleteSet(s)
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

        {/* Bottom AI Studio Quota Meter + Key Button */}
        <div className="space-y-2 border-t border-[#E2DDD2] p-3">
          {apiKey && (() => {
            const isDanger = quotaInfo.status === 'exhausted' || quotaInfo.status === 'invalid_key'
            const isWarn = quotaInfo.status === 'low' || quotaInfo.status === 'rate_limited'
            const statusText =
              quotaInfo.status === 'invalid_key'
                ? 'API Key ไม่ถูกต้อง'
                : quotaInfo.status === 'exhausted'
                ? 'โควตา AI วันนี้หมดแล้ว'
                : quotaInfo.status === 'rate_limited'
                ? `ติดลิมิตชั่วคราว${quotaInfo.cooldownSeconds ? ` (${quotaInfo.cooldownSeconds}s)` : ''}`
                : quotaInfo.status === 'low'
                ? 'โควตา AI ใกล้หมด'
                : 'โควตา AI คงเหลือ'
            const barColor = isDanger
              ? 'bg-[#DC2626]'
              : isWarn
              ? 'bg-[#D97706]'
              : 'bg-[#1B4332]'
            const dotColor = isDanger
              ? 'bg-[#DC2626]'
              : isWarn
              ? 'bg-[#D97706]'
              : 'bg-[#10B981]'
            const pctColor = isDanger
              ? 'text-[#B91C1C]'
              : isWarn
              ? 'text-[#B45309]'
              : 'text-[#1B4332]'

            return (
              <div className="rounded-xl border border-[#D6D0C4] bg-[#FFFDF9] p-2.5 shadow-2xs">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`} />
                    <span className="truncate text-[11px] font-extrabold text-[#1C1917]">
                      {statusText}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className={`font-mono text-[11px] font-extrabold ${pctColor}`}>
                      {quotaInfo.remainingPercent}%
                    </span>
                    <button
                      type="button"
                      title="รีเซ็ตตัวนับโควตาวันนี้"
                      onClick={() => {
                        resetGeminiQuotaStatus(model)
                        setQuotaInfo(getGeminiQuotaStatus(model))
                        onToast?.('รีเซ็ตตัวนับโควตา AI แล้ว')
                      }}
                      className="rounded p-0.5 text-[#78716C] transition hover:bg-[#EFECE4] hover:text-[#1C1917]"
                    >
                      <RotateCcw className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#EFECE4]">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                    style={{ width: `${quotaInfo.remainingPercent}%` }}
                  />
                </div>

                <div className="mt-1.5 flex items-center justify-between text-[10px] font-semibold text-[#78716C]">
                  <span>
                    วันนี้ {quotaInfo.usedToday.toLocaleString()} / {quotaInfo.rpdLimit.toLocaleString()} ครั้ง
                  </span>
                  <span>
                    นาทีนี้ {quotaInfo.usedLastMinute}/{quotaInfo.rpmLimit}
                  </span>
                </div>
              </div>
            )
          })()}

          <button
            type="button"
            onClick={() => {
              setDraftKey(apiKey)
              setDraftModel(model)
              setShowKeyModal(true)
            }}
            className={`flex w-full items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold transition ${
              apiKey
                ? 'border-[#C6DDD0] bg-[#E6F0EA] text-[#1B4332] hover:bg-[#1B4332] hover:text-[#FFFDF9]'
                : 'border-[#E7D39F] bg-[#FEF3C7] text-[#92400E] hover:border-[#92400E]'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" />
            {apiKey ? `AI Studio พร้อมใช้ (${model})` : 'ใส่ Google AI Studio Key'}
          </button>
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
              <Smile className="h-3.5 w-3.5" />
              ชุดคำถาม ({mySets.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftKey(apiKey)
                setDraftModel(model)
                setShowKeyModal(true)
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-[#D6D0C4] bg-[#FFFDF9] px-2.5 py-1.5 text-xs font-bold text-[#57534E]"
              title="ตั้งค่า AI"
            >
              <KeyRound className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        {!selectedId ? (
          <div className="mx-auto flex max-w-md flex-col items-center justify-center rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] px-6 py-14 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E6F0EA] text-[#1B4332]">
              <Smile className="h-6 w-6" />
            </div>
            <h2 className="text-lg font-extrabold text-[#1C1917]">คลังคำถามกวนๆ AI</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#78716C]">
              สร้างชุดคำถามปลายเปิดแบบไม่มีช้อยส์ เก็บเป็นคลัง แบ่งปันได้ และให้ Google AI Studio ตรวจคำตอบตามความหมาย
            </p>
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-5 py-2.5 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326]"
            >
              <Plus className="h-4 w-4" />
              สร้างชุดคำถามกวนๆ แรก
            </button>
          </div>
        ) : isPlaying && currentPlayRiddle ? (
          /* ==================== PLAY MODE ==================== */
          <div className="mx-auto max-w-3xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setIsPlaying(false)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6D0C4] bg-[#FFFDF9] px-3 py-1.5 text-xs font-bold text-[#57534E] hover:border-[#1B4332] hover:text-[#1B4332]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                กลับหน้าคลังคำถาม
              </button>

              <div className="flex flex-wrap items-center gap-4 text-xs font-bold">
                <span className="inline-flex items-center gap-1 text-[#1B4332]">
                  <Trophy className="h-4 w-4" />
                  ถูก {score} ข้อ
                </span>
                <span className="inline-flex items-center gap-1 text-[#B45309]">
                  <Flame className="h-4 w-4" />
                  ต่อเนื่อง {streak}
                </span>
                <span className="font-mono text-[#78716C]">
                  ข้อ {playIndex + 1}/{activePlayItems.length}
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 shadow-xs sm:p-8">
              <div className="mb-3 flex items-center justify-between">
                <span className="rounded-full bg-[#E6F0EA] px-3 py-0.5 text-[11px] font-extrabold text-[#1B4332]">
                  {isEditingOwn ? title : selectedPublicSet?.title} • ข้อที่ {playIndex + 1}
                </span>
                <span className="text-[11px] font-semibold text-[#78716C]">
                  {apiKey ? `ตรวจด้วย ${model}` : 'โหมดตรวจคำพื้นฐาน'}
                </span>
              </div>

              <div className="py-5 text-center text-2xl font-extrabold leading-relaxed text-[#1C1917] sm:text-3xl">
                “{currentPlayRiddle.question}”
              </div>

              {showHint && currentPlayRiddle.hint && (
                <div className="mx-auto mb-4 max-w-lg rounded-xl border border-[#E7D39F] bg-[#FEF3C7]/70 px-4 py-2.5 text-center text-xs font-semibold text-[#92400E]">
                  💡 คำใบ้: {currentPlayRiddle.hint}
                </div>
              )}

              {revealed && (
                <div className="mx-auto mb-4 max-w-lg rounded-xl border border-[#C6DDD0] bg-[#E6F0EA] px-4 py-2.5 text-center text-sm font-extrabold text-[#1B4332]">
                  เฉลย: {currentPlayRiddle.answer}
                </div>
              )}

              <form onSubmit={handleSubmitPlayAnswer} className="mx-auto mt-4 max-w-xl space-y-3">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={userAnswer}
                    onChange={(e) => setUserAnswer(e.target.value)}
                    placeholder="พิมพ์คำตอบของคุณตรงนี้... (เช่น แผล, น่าจะเป็นแผล)"
                    className="flex-1 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-4 py-3 text-sm font-semibold outline-none focus:border-[#1B4332] focus:bg-white"
                  />
                  <button
                    type="submit"
                    disabled={checking || !userAnswer.trim()}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#1B4332] px-5 py-3 text-sm font-extrabold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-45"
                  >
                    <Send className="h-4 w-4" />
                    {checking ? 'AI กำลังตรวจ...' : 'ส่งคำตอบ'}
                  </button>
                </div>

                {verdict && (
                  <div
                    className={`flex items-start gap-3 rounded-xl border p-4 text-sm font-bold ${
                      verdict.correct
                        ? 'border-[#C6DDD0] bg-[#E6F0EA] text-[#1B4332]'
                        : 'border-[#EAB8B8] bg-[#FEE2E2] text-[#991B1B]'
                    }`}
                  >
                    {verdict.correct ? (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                    ) : (
                      <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
                    )}
                    <div className="flex-1">
                      <div>{verdict.reaction}</div>
                      {verdict.correct && (
                        <div className="mt-1 text-xs font-semibold opacity-80">
                          เฉลยหลัก: {currentPlayRiddle.answer}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <div className="flex gap-2">
                    {currentPlayRiddle.hint && (
                      <button
                        type="button"
                        onClick={() => setShowHint((v) => !v)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-1.5 text-xs font-bold text-[#57534E] hover:border-[#1B4332]"
                      >
                        <Lightbulb className="h-3.5 w-3.5 text-[#B45309]" />
                        {showHint ? 'ซ่อนคำใบ้' : 'ขอคำใบ้'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setRevealed(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-1.5 text-xs font-bold text-[#57534E] hover:border-[#1B4332]"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      ดูเฉลย
                    </button>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (activePlayItems.length <= 1) return
                        let next = playIndex
                        while (next === playIndex) next = Math.floor(Math.random() * activePlayItems.length)
                        setPlayIndex(next)
                        setUserAnswer('')
                        setVerdict(null)
                        setShowHint(false)
                        setRevealed(false)
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-1.5 text-xs font-bold text-[#57534E] hover:border-[#1B4332]"
                    >
                      <Shuffle className="h-3.5 w-3.5" />
                      สุ่มข้อ
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPlayIndex((p) => (p + 1) % activePlayItems.length)
                        setUserAnswer('')
                        setVerdict(null)
                        setShowHint(false)
                        setRevealed(false)
                      }}
                      className="rounded-lg bg-[#1B4332] px-4 py-1.5 text-xs font-extrabold text-[#FFFDF9] hover:bg-[#143326]"
                    >
                      ข้อถัดไป →
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        ) : !isEditingOwn && selectedPublicSet ? (
          /* ==================== COMMUNITY READ-ONLY PREVIEW ==================== */
          <div className="mx-auto max-w-4xl space-y-6 pb-16">
            <div className="rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#E6F0EA] px-2.5 py-0.5 text-[10px] font-bold text-[#1B4332]">
                      <Globe className="h-3 w-3" />
                      คลังแบ่งปันสาธารณะ
                    </span>
                    {selectedPublicSet.category && (
                      <span className="rounded-full bg-[#EFECE4] px-2.5 py-0.5 text-[10px] font-bold text-[#57534E]">
                        {selectedPublicSet.category}
                      </span>
                    )}
                    {selectedPublicSet.shareCode && (
                      <span className="font-mono text-[11px] font-bold text-[#78716C]">
                        รหัส: {selectedPublicSet.shareCode}
                      </span>
                    )}
                  </div>
                  <h1 className="mt-2 text-xl font-extrabold text-[#1C1917]">{selectedPublicSet.title}</h1>
                  {selectedPublicSet.description && (
                    <p className="mt-1 text-xs text-[#78716C]">{selectedPublicSet.description}</p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={startPlayMode}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#1B4332] bg-[#E6F0EA] px-4 py-2 text-xs font-extrabold text-[#1B4332] hover:bg-[#1B4332] hover:text-[#FFFDF9]"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    ลองเล่นชุดนี้
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCloneSet(selectedPublicSet)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    คัดลอกไปใช้ในคลังของฉัน
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              {(selectedPublicSet.items || []).map((r, idx) => (
                <div key={r.id || idx} className="rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5">
                  <div className="text-xs font-extrabold text-[#1B4332]">ข้อที่ {idx + 1}</div>
                  <div className="mt-1 text-sm font-bold text-[#1C1917]">{r.question}</div>
                  <div className="mt-2 text-xs font-bold text-[#1B4332]">เฉลย: {r.answer}</div>
                  {r.hint && <div className="mt-1 text-[11px] text-[#78716C]">คำใบ้: {r.hint}</div>}
                </div>
              ))}
            </div>
          </div>
        ) : (
          /* ==================== OWNER BANK EDITOR (เหมือน Gyver Quiz) ==================== */
          <div className="mx-auto max-w-4xl space-y-6 pb-16">
            {/* Header Card */}
            <div className="rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1 space-y-2">
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="ชื่อชุดคำถามกวนๆ..."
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
                    onClick={startPlayMode}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#1B4332] bg-[#E6F0EA] px-3.5 py-2 text-xs font-extrabold text-[#1B4332] transition hover:bg-[#1B4332] hover:text-[#FFFDF9]"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    เล่นชุดนี้เลย
                  </button>
                  <button
                    type="button"
                    disabled={generating}
                    onClick={handleAiGenerateOne}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold text-[#1C1917] hover:border-[#1B4332] disabled:opacity-50"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#1B4332]" />
                    {generating ? 'AI กำลังคิด...' : 'AI คิดเพิ่ม 1 ข้อ'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowImportModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold text-[#1C1917] hover:border-[#1B4332]"
                  >
                    <FileUp className="h-3.5 w-3.5 text-[#1B4332]" />
                    วางข้อความนำเข้า
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveSet()}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {saving ? 'กำลังบันทึก...' : 'บันทึก'}
                  </button>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[#EFECE4] pt-4 text-xs text-[#57534E]">
                <label className="inline-flex items-center gap-1.5">
                  <Tag className="h-3.5 w-3.5 text-[#1B4332]" />
                  <input
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="หมวดหมู่ (เช่น กวนๆ, ปัญหาเชาวน์)"
                    className="w-44 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-2.5 py-1 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
                  />
                </label>

                <span className="font-mono text-xs font-bold text-[#1B4332]">ทั้งหมด {items.length} ข้อ</span>

                <div className="ml-auto flex flex-wrap items-center gap-2">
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
                      onClick={() => {
                        navigator.clipboard?.writeText(shareCode)
                        onToast?.(`คัดลอกรหัสแชร์ ${shareCode} แล้ว`)
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6D0C4] bg-[#FFFDF9] px-2.5 py-1.5 font-mono text-xs font-bold text-[#1C1917] hover:border-[#1B4332]"
                    >
                      <Share2 className="h-3.5 w-3.5 text-[#1B4332]" />
                      {shareCode}
                      <Copy className="h-3 w-3 text-[#78716C]" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Riddle Items Editor */}
            <div className="space-y-4">
              {items.map((item, idx) => (
                <div key={item.id || idx} className="rounded-2xl border border-[#E2DDD2] bg-[#FFFDF9] p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-lg bg-[#EFECE4] px-2.5 py-1 text-xs font-extrabold text-[#1B4332]">
                      ข้อที่ {idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-[#991B1B] hover:bg-[#FEE2E2]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      ลบข้อนี้
                    </button>
                  </div>

                  <input
                    type="text"
                    value={item.question}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, question: e.target.value } : x))
                      )
                    }
                    placeholder="พิมพ์คำถามกวนๆ เช่น จระเข้หางขาดจะเป็นอะไร?"
                    className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3.5 py-2 text-sm font-semibold outline-none focus:border-[#1B4332] focus:bg-white"
                  />

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-[#1B4332]">เฉลยหลัก *</label>
                      <input
                        type="text"
                        value={item.answer}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, answer: e.target.value } : x))
                          )
                        }
                        placeholder="เช่น เป็นแผล"
                        className="w-full rounded-lg border border-[#C6DDD0] bg-[#E6F0EA]/40 px-3 py-2 text-xs font-bold outline-none focus:border-[#1B4332] focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold text-[#57534E]">
                        คำสำคัญเพิ่มเติม (คั่นด้วยลูกน้ำ ,)
                      </label>
                      <input
                        type="text"
                        value={Array.isArray(item.keywords) ? item.keywords.join(', ') : ''}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? {
                                    ...x,
                                    keywords: e.target.value
                                      .split(',')
                                      .map((k) => k.trim())
                                      .filter(Boolean),
                                  }
                                : x
                            )
                          )
                        }
                        placeholder="เช่น แผล, เจ็บ, เลือดออก"
                        className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
                      />
                    </div>
                  </div>

                  <input
                    type="text"
                    value={item.hint || ''}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, hint: e.target.value } : x))
                      )
                    }
                    placeholder="คำใบ้สั้นๆ (ไม่บังคับ)"
                    className="w-full rounded-lg border border-[#EFECE4] bg-[#F7F5F0]/70 px-3 py-1.5 text-xs text-[#57534E] outline-none focus:border-[#1B4332] focus:bg-white"
                  />
                </div>
              ))}

              <button
                type="button"
                onClick={() => setItems((prev) => [...prev, EMPTY_RIDDLE()])}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#D6D0C4] bg-[#FFFDF9]/60 py-4 text-xs font-extrabold text-[#1B4332] transition hover:border-[#1B4332] hover:bg-[#FFFDF9]"
              >
                <Plus className="h-4 w-4" />
                เพิ่มคำถามข้อใหม่
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Create New Set Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateSet}
            className="w-full max-w-sm space-y-3.5 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-[#1B4332]">สร้างชุดคำถามกวนๆ ใหม่</h3>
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
                placeholder="เช่น คำถามกวนๆ คลายเครียด"
                className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">หมวดหมู่ (ไม่บังคับ)</label>
              <input
                type="text"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="เช่น กวนๆ, ปัญหาเชาวน์, เกมห้องเรียน"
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
                checked={withStarter}
                onChange={(e) => setWithStarter(e.target.checked)}
                className="h-4 w-4 accent-[#1B4332]"
              />
              <span>ใส่โจทย์ตัวอย่างเริ่มต้น 6 ข้อให้ด้วย</span>
            </label>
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
              <h3 className="text-sm font-extrabold text-[#1B4332]">วางข้อความนำเข้าคำถามกวนๆ เป็นชุด</h3>
              <button type="button" onClick={() => setShowImportModal(false)} className="text-[#78716C] hover:text-[#1C1917]">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] px-3.5 py-2.5">
              <div className="text-[11px] text-[#57534E]">
                คัดลอก Prompt ไปสั่ง Gemini / ChatGPT ให้สร้างโจทย์กวนๆ ตรงแพทเทิร์นได้เลย
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(AI_RIDDLE_PROMPT)
                  setCopiedPrompt(true)
                  onToast?.('คัดลอก Prompt แล้ว!')
                  setTimeout(() => setCopiedPrompt(false), 2200)
                }}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#1B4332] bg-[#FFFDF9] px-3 py-1.5 text-xs font-bold text-[#1B4332] hover:bg-[#1B4332] hover:text-[#FFFDF9]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {copiedPrompt ? 'คัดลอกแล้ว ✓' : 'คัดลอก Prompt สั่ง AI'}
              </button>
            </div>

            <textarea
              rows={9}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder={'ข้อ 1. จระเข้หางขาดจะเป็นอะไร?\nเฉลย: เป็นแผล\nคำสำคัญ: แผล, เจ็บ\nคำใบ้: คิดตามความเป็นจริง'}
              className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] p-3 font-mono text-xs outline-none focus:border-[#1B4332] focus:bg-white"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#1B4332]">
                {importText.trim()
                  ? importPreview.length > 0
                    ? `ตรวจพบ ${importPreview.length} ข้อ พร้อมนำเข้า`
                    : 'ยังไม่พบรูปแบบโจทย์ + เฉลย:'
                  : 'วางข้อความด้านบนเพื่อตรวจสอบอัตโนมัติ'}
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
                  onClick={handleBulkImportAndSave}
                  className="rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-45"
                >
                  นำเข้า &amp; บันทึกเลย ({importPreview.length} ข้อ)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Live Multiplayer Riddle Lobby Modal */}
      {showLobbyModal && (
        <RiddleLobbyModal
          title={isEditingOwn ? title : selectedPublicSet?.title || 'คำถามกวนๆ AI'}
          items={activePlayItems}
          apiKey={apiKey}
          model={model}
          onClose={() => setShowLobbyModal(false)}
          onPlaySolo={startSoloPlayMode}
          onToast={onToast}
        />
      )}

      {/* Google AI Studio Settings Modal */}
      {showKeyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveApiSettings}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 text-[#1C1917] shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#1B4332]">
                <Settings className="h-4 w-4" />
                ตั้งค่า Google AI Studio (Gemini API)
              </h3>
              <button type="button" onClick={() => setShowKeyModal(false)} className="text-[#78716C] hover:text-[#1C1917]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-[#78716C]">
              นำ API Key ฟรีจาก{' '}
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="font-bold text-[#1B4332] underline"
              >
                aistudio.google.com/apikey
              </a>{' '}
              มาวางด้านล่าง คีย์จะถูกเก็บไว้เฉพาะในเบราว์เซอร์เครื่องนี้เท่านั้น
            </p>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">Gemini API Key</label>
              <input
                type="password"
                value={draftKey}
                onChange={(e) => setDraftKey(e.target.value)}
                placeholder="AIzaSy..."
                className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">เลือกโมเดล Gemini</label>
              <select
                value={draftModel}
                onChange={(e) => setDraftModel(e.target.value)}
                className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold outline-none focus:border-[#1B4332] focus:bg-white"
              >
                {GEMINI_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowKeyModal(false)}
                className="rounded-xl border border-[#D6D0C4] px-4 py-2 text-xs font-bold text-[#57534E]"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326]"
              >
                บันทึกการตั้งค่า AI
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
