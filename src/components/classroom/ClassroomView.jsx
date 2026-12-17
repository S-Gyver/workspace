import { useCallback, useEffect, useMemo, useState } from 'react'
import { uiConfirm } from '../../lib/uiDialog'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  Camera,
  Check,
  ClipboardList,
  Clock,
  Copy,
  Download,
  ExternalLink,
  GraduationCap,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  Search,
  Settings,
  Smartphone,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import {
  addAttendancePointsToGradebookAsync,
  addGradebookColumnAsync,
  addStudentManualAsync,
  clearStudentDevicesAsync,
  closeCheckinRoundAsync,
  createClassroomAsync,
  deleteGradebookColumnAsync,
  deleteStudentAsync,
  fetchClassroomsAsync,
  getCheckinRoundAsync,
  getStudentDevices,
  importSessionScoresToColumnAsync,
  markAllPresentAsync,
  markStudentsStatusAsync,
  saveGradebookScoreAsync,
  setAttendanceAsync,
  startCheckinRoundAsync,
  updateGradebookColumnAsync,
} from '../../lib/classroomStore'
import { supabase } from '../../lib/supabase'
import { convertImageToWebP } from '../../lib/imageUtils'
import ScoringLobbyModal from './ScoringLobbyModal'
import {
  createClassroomSessionAsync,
  deleteClassroomSessionAsync,
  fetchClassroomSessionsAsync,
  fetchMyQuizzesAsync,
  findQuizByShareCodeAsync,
  generateShareCode,
  updateClassroomSessionAsync,
} from '../../lib/quizStore'

function calcGrade(percent) {
  if (percent >= 80) return { grade: '4', tone: 'text-[#1B4332] bg-[#E6F0EA] border-[#C6DDD0]' }
  if (percent >= 75) return { grade: '3.5', tone: 'text-[#1B4332] bg-[#EDF4F0] border-[#D2E3D9]' }
  if (percent >= 70) return { grade: '3', tone: 'text-[#2D4A3E] bg-[#F1F5F2] border-[#D9E2DC]' }
  if (percent >= 65) return { grade: '2.5', tone: 'text-[#57534E] bg-[#F2EFE9] border-[#DFDAD0]' }
  if (percent >= 60) return { grade: '2', tone: 'text-[#78350F] bg-[#FEF3C7]/70 border-[#E7D39F]' }
  if (percent >= 55) return { grade: '1.5', tone: 'text-[#78350F] bg-[#FEF3C7]/70 border-[#E7D39F]' }
  if (percent >= 50) return { grade: '1', tone: 'text-[#9A3412] bg-[#FFEDD5] border-[#F0C8A0]' }
  return { grade: '0', tone: 'text-[#991B1B] bg-[#FEE2E2] border-[#EAB8B8]' }
}

function genRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('')
}

function getFirstNameOnly(fullName = '') {
  const cleaned = String(fullName || '')
    .trim()
    .replace(/^(เด็กชาย|เด็กหญิง|ด\.ช\.|ด\.ญ\.|นาย|นางสาว|น\.ส\.|นาง)\s*/u, '')
    .trim()
  return cleaned.split(/\s+/)[0] || ''
}

function getLocalTodayIso() {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function formatThaiDate(isoDate) {
  if (!isoDate) return ''
  const [y, m, d] = isoDate.split('-').map(Number)
  if (!y || !m || !d) return isoDate
  const dateObj = new Date(y, m - 1, d)
  const days = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์']
  const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']
  return `วัน${days[dateObj.getDay()]}ที่ ${d} ${months[m - 1]} ${y + 543}`
}

function formatThaiTime(isoTs) {
  if (!isoTs) return ''
  const d = new Date(isoTs)
  if (Number.isNaN(d.getTime())) return ''
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} น.`
}

function parseClassSortKey(classLevel = '') {
  const m = String(classLevel || '').match(/(\d+)\s*\/\s*(\d+)/)
  if (m) return [Number(m[1]), Number(m[2]), String(classLevel)]
  const numOnly = String(classLevel || '').match(/(\d+)/)
  if (numOnly) return [Number(numOnly[1]), 0, String(classLevel)]
  return [9999, 9999, String(classLevel || 'zzz')]
}

function sortStudentsByClassAndNo(list = []) {
  return [...list].sort((a, b) => {
    const [ay, as, astr] = parseClassSortKey(a.classLevel)
    const [by, bs, bstr] = parseClassSortKey(b.classLevel)
    if (ay !== by) return ay - by
    if (as !== bs) return as - bs
    if (astr !== bstr) return astr.localeCompare(bstr, 'th')
    return (Number(a.no) || 0) - (Number(b.no) || 0)
  })
}

export default function ClassroomView({ currentUser, onBackToBoard, onToast }) {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [classrooms, setClassrooms] = useState([])
  const [quizzes, setQuizzes] = useState([])
  const [roomSessions, setRoomSessions] = useState([])
  const [loading, setLoading] = useState(true)

  // Modal: เพิ่ม / แก้ไขตั้งค่าชุดคำถามในห้องเรียนนี้
  const [showAssignQuizModal, setShowAssignQuizModal] = useState(false)
  const [editingSessionId, setEditingSessionId] = useState(null)
  const [selectedQuizId, setSelectedQuizId] = useState('')
  const [shareCodeLookup, setShareCodeLookup] = useState('')
  const [assignTitle, setAssignTitle] = useState('')
  const [assignQuestionCount, setAssignQuestionCount] = useState(20)
  const [assignTimeMinutes, setAssignTimeMinutes] = useState(15)
  const [assignMaxScore, setAssignMaxScore] = useState(10)
  const [assignPassingPercent, setAssignPassingPercent] = useState(70)
  const [assignStatus, setAssignStatus] = useState('WAITING')
  const [assignPinCode, setAssignPinCode] = useState('')
  const [assigning, setAssigning] = useState(false)
  const [activeId, setActiveId] = useState(() => searchParams.get('classId') || null)
  const [searchText, setSearchText] = useState('')
  const [attendDate, setAttendDate] = useState(() => getLocalTodayIso())

  const validTabs = ['students', 'attendance', 'quiz', 'gradebook']
  const tabFromUrl = searchParams.get('tab')
  const activeTab = validTabs.includes(tabFromUrl) ? tabFromUrl : 'students'
  const setActiveTab = (tab) => {
    const next = new URLSearchParams(searchParams)
    next.set('tab', tab)
    setSearchParams(next, { replace: true })
  }

  // Create Classroom Modal State
  const [showCreateClass, setShowCreateClass] = useState(false)
  const [newSubjectCode, setNewSubjectCode] = useState('')
  const [newClassName, setNewClassName] = useState('')
  const [newGradeYear, setNewGradeYear] = useState('4')
  const [newFirstSection, setNewFirstSection] = useState('4/1')
  const [newAcademicYear, setNewAcademicYear] = useState('2569')
  const [newSemester, setNewSemester] = useState('1')

  // Other Modals
  const [showQrModal, setShowQrModal] = useState(false)
  const [activeLobbySession, setActiveLobbySession] = useState(null)
  const [previewPhotoStudent, setPreviewPhotoStudent] = useState(null)
  const [showCheckinLobby, setShowCheckinLobby] = useState(false)
  const [checkinRound, setCheckinRound] = useState(null)
  const [lateMinutesInput, setLateMinutesInput] = useState(10)
  const [lobbyNow, setLobbyNow] = useState(() => Date.now())
  const [startingRound, setStartingRound] = useState(false)
  const [showAddStudent, setShowAddStudent] = useState(false)
  const [newStuNick, setNewStuNick] = useState('')
  const [newStuFull, setNewStuFull] = useState('')
  const [newStuClass, setNewStuClass] = useState('')
  const [newStuNo, setNewStuNo] = useState('')
  const [newStuAvatar, setNewStuAvatar] = useState('')

  const [showAddCol, setShowAddCol] = useState(false)
  const [editingColId, setEditingColId] = useState(null)
  const [newColTitle, setNewColTitle] = useState('')
  const [newColMax, setNewColMax] = useState('10')
  const [importSessionId, setImportSessionId] = useState('')
  const [importScoreMode, setImportScoreMode] = useState('single') // 'single' | 'best' | 'average' | 'latest'
  const [importingScores, setImportingScores] = useState(false)

  // Modal: บวกคะแนนเข้าเรียนลงสมุดคะแนน
  const [showExportAttModal, setShowExportAttModal] = useState(false)
  const [ptPresent, setPtPresent] = useState(1)
  const [ptLate, setPtLate] = useState(0.5)
  const [ptLeave, setPtLeave] = useState(0)
  const [ptAbsent, setPtAbsent] = useState(0)
  const [capAtMaxScore, setCapAtMaxScore] = useState(true)
  const [exportingAttScore, setExportingAttScore] = useState(false)
  const [exportedAttDates, setExportedAttDates] = useState({})

  const refreshClassrooms = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const list = await fetchClassroomsAsync(attendDate)
      setClassrooms(list)
      setActiveId((prev) => {
        if (prev && list.some((c) => c.id === prev)) return prev
        const fromUrl = searchParams.get('classId')
        if (fromUrl && list.some((c) => c.id === fromUrl)) return fromUrl
        return list[0]?.id || null
      })
    } catch (err) {
      onToast(err?.message || 'โหลดข้อมูลห้องเรียนไม่สำเร็จ')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [attendDate, onToast, searchParams])

  useEffect(() => {
    refreshClassrooms(false)
    fetchMyQuizzesAsync(currentUser?.id).then(setQuizzes).catch(() => {})
  }, [refreshClassrooms, currentUser?.id])

  useEffect(() => {
    if (!activeId) {
      setRoomSessions([])
      return
    }
    fetchClassroomSessionsAsync(activeId).then(setRoomSessions).catch(() => setRoomSessions([]))
  }, [activeId])

  const openAssignQuizModal = () => {
    const first = quizzes[0]
    setEditingSessionId(null)
    setSelectedQuizId(first?.id || '')
    setAssignTitle(first?.title || '')
    setAssignQuestionCount(first ? Math.min(first.questions.length || 10, 20) : 20)
    setAssignTimeMinutes(first?.defaultTimeMinutes || 15)
    setAssignMaxScore(10)
    setAssignPassingPercent(first?.passingPercent || 70)
    setAssignStatus('WAITING')
    setAssignPinCode('')
    setShareCodeLookup('')
    setShowAssignQuizModal(true)
  }

  const openEditSessionModal = (ses) => {
    setEditingSessionId(ses.id)
    setSelectedQuizId(ses.quizId || '')
    setAssignTitle(ses.title || '')
    setAssignQuestionCount(ses.questionCount || 20)
    setAssignTimeMinutes(ses.timeMinutes || 15)
    setAssignMaxScore(ses.maxScore || 10)
    setAssignPassingPercent(ses.passingPercent || 70)
    setAssignStatus(ses.status || 'WAITING')
    setAssignPinCode(ses.pinCode || '')
    setShareCodeLookup('')
    setShowAssignQuizModal(true)
  }

  const handleSelectQuizForAssign = (quizId) => {
    setSelectedQuizId(quizId)
    const found = quizzes.find((q) => q.id === quizId)
    if (found) {
      setAssignTitle(found.title)
      setAssignQuestionCount(Math.min(found.questions.length || 10, 20))
      setAssignTimeMinutes(found.defaultTimeMinutes || 15)
      setAssignPassingPercent(found.passingPercent || 70)
    }
  }

  const handleLookupShareCodeForAssign = async () => {
    const clean = shareCodeLookup.trim().toUpperCase()
    if (!clean) return
    const found = await findQuizByShareCodeAsync(clean)
    if (!found) {
      onToast(`ไม่พบชุดคำถามรหัส ${clean}`)
      return
    }
    setQuizzes((prev) => (prev.some((q) => q.id === found.id) ? prev : [found, ...prev]))
    setSelectedQuizId(found.id)
    setAssignTitle(found.title)
    setAssignQuestionCount(Math.min(found.questions.length || 10, 20))
    setAssignTimeMinutes(found.defaultTimeMinutes || 15)
    setAssignPassingPercent(found.passingPercent || 70)
    setShareCodeLookup('')
    onToast(`พบชุดคำถาม "${found.title}" (${found.questions.length} ข้อ)`)
  }

  const handleConfirmAssignQuiz = async (e) => {
    e.preventDefault()
    if (!activeClass || !selectedQuizId) {
      onToast('กรุณาเลือกชุดคำถามก่อน')
      return
    }
    setAssigning(true)
    try {
      if (editingSessionId) {
        const updated = await updateClassroomSessionAsync(editingSessionId, {
          quizId: selectedQuizId,
          title: assignTitle,
          questionCount: assignQuestionCount,
          timeMinutes: assignTimeMinutes,
          passingPercent: assignPassingPercent,
          maxScore: assignMaxScore,
          status: assignStatus,
          pinCode: assignPinCode,
        })
        setRoomSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
        setShowAssignQuizModal(false)
        setEditingSessionId(null)
        onToast(`บันทึกการตั้งค่า "${updated.title}" เรียบร้อยแล้ว`)
      } else {
        const created = await createClassroomSessionAsync({
          classroomId: activeClass.id,
          quizId: selectedQuizId,
          title: assignTitle,
          questionCount: assignQuestionCount,
          timeMinutes: assignTimeMinutes,
          passingPercent: assignPassingPercent,
          maxScore: assignMaxScore,
        })
        setRoomSessions((prev) => [created, ...prev])
        setShowAssignQuizModal(false)
        onToast(`เพิ่มชุด "${created.title}" เข้าห้อง ${activeClass.name} แล้ว`)
      }
    } catch (err) {
      onToast(err?.message || 'บันทึกชุดคำถามไม่สำเร็จ')
    } finally {
      setAssigning(false)
    }
  }

  const handleDeleteRoomSession = async (session) => {
    if (!(await uiConfirm(`นำชุดคำถาม "${session.title}" ออกจากห้อง ${activeClass?.name}?`))) return
    try {
      await deleteClassroomSessionAsync(session.id)
      setRoomSessions((prev) => prev.filter((s) => s.id !== session.id))
      onToast(`นำชุด "${session.title}" ออกจากห้องแล้ว`)
    } catch (err) {
      onToast(err?.message || 'ลบไม่สำเร็จ')
    }
  }

  // อัปเดตตัวนับเวลาสด + รีเฟรชรายชื่ออัตโนมัติระหว่างเปิด Lobby (ทั้งเช็กชื่อและสแกนเข้าห้อง)
  useEffect(() => {
    if (!showCheckinLobby && !showQrModal) return
    const tick = showCheckinLobby ? setInterval(() => setLobbyNow(Date.now()), 1000) : null
    const poll = setInterval(() => refreshClassrooms(true), 2500)
    return () => {
      if (tick) clearInterval(tick)
      clearInterval(poll)
    }
  }, [showCheckinLobby, showQrModal, refreshClassrooms])

  const handleOpenCheckinLobby = async () => {
    if (!activeClass) return
    setShowCheckinLobby(true)
    const existing = await getCheckinRoundAsync(activeClass.id)
    if (existing?.isOpen) {
      setCheckinRound(existing)
      setLateMinutesInput(existing.lateAfterMinutes || 10)
    } else {
      setStartingRound(true)
      try {
        const fresh = await startCheckinRoundAsync(activeClass.id, { lateAfterMinutes: lateMinutesInput })
        setCheckinRound(fresh)
        setLobbyNow(Date.now())
      } catch (err) {
        onToast(err?.message || 'เปิดรอบเช็กชื่อไม่สำเร็จ')
      } finally {
        setStartingRound(false)
      }
    }
  }

  const handleRestartCheckinRound = async (customMinutes) => {
    if (!activeClass) return
    const mins = Math.max(1, Number(customMinutes ?? lateMinutesInput) || 10)
    setLateMinutesInput(mins)
    setStartingRound(true)
    try {
      const fresh = await startCheckinRoundAsync(activeClass.id, { lateAfterMinutes: mins })
      setCheckinRound(fresh)
      setLobbyNow(Date.now())
      onToast(`สร้าง QR เช็กชื่อรอบใหม่แล้ว (มาสายหลัง ${mins} นาที)`)
    } catch (err) {
      onToast(err?.message || 'สร้าง QR รอบใหม่ไม่สำเร็จ')
    } finally {
      setStartingRound(false)
    }
  }

  const handleCloseCheckinRound = async () => {
    if (!activeClass) return
    try {
      const closed = await closeCheckinRoundAsync(activeClass.id, checkinRound)
      setCheckinRound(closed)
      onToast('ปิดรับสแกน QR รอบนี้แล้ว')
    } catch (err) {
      onToast(err?.message || 'ปิดรอบไม่สำเร็จ')
    }
  }

  const handleSaveCheckinLobby = async () => {
    if (!activeClass) return
    try {
      // ปิดรับสแกนรอบนี้ก่อน
      if (checkinRound?.isOpen) {
        const closed = await closeCheckinRoundAsync(activeClass.id, checkinRound)
        setCheckinRound(closed)
      }
      // บันทึกคนที่ไม่ได้สแกนให้เป็น "ขาด" (ไม่ทับคนที่สแกนมา/สาย หรือลาไว้แล้ว)
      const absentIds = activeClass.students
        .filter((s) => {
          const st = activeClass.attendance[s.id]
          return st !== 'present' && st !== 'late' && st !== 'leave'
        })
        .map((s) => s.id)

      if (absentIds.length > 0) {
        await markStudentsStatusAsync(activeClass.id, absentIds, 'absent', attendDate)
      }
      await refreshClassrooms(true)
      setShowCheckinLobby(false)
      onToast(
        `บันทึกผลเช็กชื่อแล้ว (มา ${attCounts.present} • สาย ${attCounts.late} • ลา ${attCounts.leave} • ขาด ${absentIds.length})`
      )
    } catch (err) {
      onToast(err?.message || 'บันทึกผลเช็กชื่อไม่สำเร็จ')
    }
  }

  // Supabase Realtime: อัปเดตรายชื่อทันทีเมื่อนักเรียนสแกน QR จากมือถือ/iPad
  useEffect(() => {
    if (!supabase) return
    const channel = supabase
      .channel('classroom_live_updates')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'classroom_students' },
        () => refreshClassrooms(true)
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [refreshClassrooms])

  const activeClass = useMemo(
    () => classrooms.find((c) => c.id === activeId) || classrooms[0] || null,
    [classrooms, activeId]
  )

  const updateActiveClassLocal = (updater) => {
    if (!activeClass) return
    setClassrooms((prev) => prev.map((cls) => (cls.id === activeClass.id ? updater(cls) : cls)))
  }

  const handleCreateClassroom = async (e) => {
    e.preventDefault()
    if (!newClassName.trim() || !newGradeYear.trim()) return
    const sectionLabel = newFirstSection.trim() || `${newGradeYear.trim()}/1`
    try {
      const created = await createClassroomAsync({
        teacherId: currentUser?.id || null,
        subjectCode: newSubjectCode.trim(),
        name: newClassName.trim(),
        gradeYear: newGradeYear.trim(),
        section: sectionLabel,
        gradeLevel: `ม.${sectionLabel}`,
        roomCode: genRoomCode(),
        academicYear: newAcademicYear.trim() || '2569',
        semester: newSemester,
      })
      setClassrooms((prev) => [created, ...prev])
      setNewSubjectCode('')
      setNewClassName('')
      setNewGradeYear('4')
      setNewFirstSection('4/1')
      setNewAcademicYear('2569')
      setNewSemester('1')
      setShowCreateClass(false)
      setActiveId(created.id)
      setActiveTab('students')
      onToast(`สร้างห้อง "${created.name}" (${created.gradeLevel} • ${created.roomCode}) เรียบร้อยแล้ว`)
    } catch (err) {
      onToast(err?.message || 'สร้างห้องเรียนไม่สำเร็จ')
    }
  }

  const openAddStudentModal = () => {
    setNewStuNick('')
    setNewStuFull('')
    setNewStuClass(activeClass?.gradeLevel || '')
    setNewStuNo(String((activeClass?.students?.length || 0) + 1))
    setNewStuAvatar('')
    setShowAddStudent(true)
  }

  const handlePickStudentAvatar = async (e) => {
    const f = e.target.files?.[0]
    if (!f) return
    try {
      const webpUrl = await convertImageToWebP(f, { maxSize: 256, quality: 0.82, cropSquare: true })
      setNewStuAvatar(webpUrl)
      onToast('แปลงรูปนักเรียนเป็น WebP เรียบร้อยแล้ว')
    } catch {
      onToast('ไม่สามารถอ่านไฟล์รูปภาพนี้ได้ กรุณาลองรูปอื่น')
    } finally {
      e.target.value = ''
    }
  }

  const handleAddStudent = async (e) => {
    e.preventDefault()
    if (!newStuNick.trim() || !activeClass) return
    try {
      const student = await addStudentManualAsync(activeClass.id, {
        no: Number(newStuNo) || activeClass.students.length + 1,
        classLevel: newStuClass.trim(),
        nickname: newStuNick.trim(),
        fullName: newStuFull.trim() || newStuNick.trim(),
        avatar:
          newStuAvatar ||
          `https://api.dicebear.com/7.x/big-smile/svg?seed=${encodeURIComponent(newStuNick.trim())}`,
      })
      updateActiveClassLocal((cls) => ({
        ...cls,
        students: [...cls.students, student],
      }))
      setNewStuNick('')
      setNewStuFull('')
      setNewStuClass('')
      setNewStuNo('')
      setNewStuAvatar('')
      setShowAddStudent(false)
      onToast(`เพิ่ม "${student.nickname}" เข้าห้องแล้ว`)
    } catch (err) {
      onToast(err?.message || 'เพิ่มนักเรียนไม่สำเร็จ')
    }
  }

  const handleSetAttendance = async (stuId, status) => {
    if (!activeClass) return
    updateActiveClassLocal((cls) => ({
      ...cls,
      attendance: { ...cls.attendance, [stuId]: status },
    }))
    try {
      await setAttendanceAsync(activeClass.id, stuId, status, null, attendDate)
    } catch (err) {
      onToast(err?.message || 'บันทึกเช็กชื่อไม่สำเร็จ')
    }
  }

  const handleMarkAllPresent = async () => {
    if (!activeClass) return
    const all = {}
    activeClass.students.forEach((s) => {
      all[s.id] = 'present'
    })
    updateActiveClassLocal((cls) => ({ ...cls, attendance: all }))
    try {
      await markAllPresentAsync(activeClass.id, activeClass.students.map((s) => s.id), attendDate)
      onToast('บันทึกเช็กชื่อมาเรียนครบทุกคนเรียบร้อยแล้ว')
    } catch (err) {
      onToast(err?.message || 'บันทึกไม่สำเร็จ')
    }
  }

  const handleConfirmExportAttendanceToGradebook = async (e) => {
    e.preventDefault()
    if (!activeClass) return
    setExportingAttScore(true)
    try {
      const res = await addAttendancePointsToGradebookAsync({
        classroom: activeClass,
        pointsByStatus: {
          present: Number(ptPresent) || 0,
          late: Number(ptLate) || 0,
          leave: Number(ptLeave) || 0,
          absent: Number(ptAbsent) || 0,
        },
        capAtMax: capAtMaxScore,
      })

      updateActiveClassLocal((cls) => {
        const nextCols = res.createdCol ? [res.createdCol, ...cls.columns] : cls.columns
        const nextScores = { ...cls.scores }
        Object.entries(res.nextScoresByStudent).forEach(([stuId, scoreVal]) => {
          nextScores[stuId] = { ...(nextScores[stuId] || {}), [res.column.id]: scoreVal }
        })
        return { ...cls, columns: nextCols, scores: nextScores }
      })

      const key = `${activeClass.id}_${attendDate}`
      setExportedAttDates((prev) => ({ ...prev, [key]: (prev[key] || 0) + 1 }))
      setShowExportAttModal(false)
      onToast(`บวกคะแนนลงช่อง "${res.column.title}" ในสมุดคะแนนเรียบร้อยแล้ว (${res.affectedCount} คนได้รับคะแนนเพิ่ม)`)
    } catch (err) {
      onToast(err?.message || 'บันทึกคะแนนลงสมุดคะแนนไม่สำเร็จ')
    } finally {
      setExportingAttScore(false)
    }
  }

  const handleScoreChange = async (stuId, colId, val) => {
    const num = val === '' ? '' : Number(val)
    updateActiveClassLocal((cls) => ({
      ...cls,
      scores: {
        ...cls.scores,
        [stuId]: {
          ...(cls.scores[stuId] || {}),
          [colId]: num,
        },
      },
    }))
    try {
      await saveGradebookScoreAsync(colId, stuId, num)
    } catch (err) {
      onToast(err?.message || 'บันทึกคะแนนไม่สำเร็จ')
    }
  }

  const openAddColumnModal = () => {
    setEditingColId(null)
    setNewColTitle('')
    setNewColMax('10')
    setImportSessionId('')
    setImportScoreMode('single')
    setShowAddCol(true)
  }

  const openEditColumnModal = (col) => {
    setEditingColId(col.id)
    setNewColTitle(col.title || '')
    setNewColMax(String(col.max ?? 10))
    setImportSessionId(roomSessions[0]?.id || '')
    setImportScoreMode('single')
    setShowAddCol(true)
  }

  const handleImportScoresFromSession = async () => {
    if (!activeClass || !importSessionId) {
      onToast('กรุณาเลือกชุดเก็บคะแนนที่ต้องการนำเข้า')
      return
    }
    setImportingScores(true)
    try {
      const ses = roomSessions.find((s) => s.id === importSessionId)
      const targetTitle = newColTitle.trim() || ses?.title || 'เก็บคะแนน'
      const targetMax = Number(newColMax) || ses?.maxScore || 10
      let targetColId = editingColId
      let createdCol = null

      // ถ้าอยู่ในโหมด "เพิ่มช่องคะแนนใหม่" -> สร้างช่องใหม่ก่อนแล้วดึงคะแนนใส่ทันที
      if (!targetColId) {
        createdCol = await addGradebookColumnAsync(
          activeClass.id,
          targetTitle,
          targetMax,
          activeClass.columns.length + 1
        )
        targetColId = createdCol.id
      }

      const sameQuizIds =
        importScoreMode !== 'single' && ses?.quizId
          ? roomSessions.filter((s) => s.quizId === ses.quizId).map((s) => s.id)
          : [importSessionId]

      const res = await importSessionScoresToColumnAsync({
        classroom: activeClass,
        sessionId: importSessionId,
        sessionIds: sameQuizIds,
        mode: importScoreMode,
        itemId: targetColId,
        targetMaxScore: targetMax,
      })

      updateActiveClassLocal((cls) => {
        const nextCols = createdCol ? [...cls.columns, createdCol] : cls.columns
        const nextScores = { ...cls.scores }
        Object.entries(res.nextScoresByStudent).forEach(([stuId, scoreVal]) => {
          nextScores[stuId] = { ...(nextScores[stuId] || {}), [targetColId]: scoreVal }
        })
        return { ...cls, columns: nextCols, scores: nextScores }
      })

      setShowAddCol(false)
      setEditingColId(null)
      setNewColTitle('')
      setNewColMax('10')
      setImportSessionId('')

      if (res.importedCount === 0) {
        onToast(
          createdCol
            ? `สร้างช่อง "${targetTitle}" แล้ว (ยังไม่มีผู้ส่งคำตอบในชุดเก็บคะแนนนี้)`
            : 'ยังไม่มีผลคะแนนของผู้เข้าสอบในชุดเก็บคะแนนนี้'
        )
      } else {
        onToast(
          `นำเข้าคะแนนจาก "${ses?.title || 'ชุดเก็บคะแนน'}" เข้าช่อง "${targetTitle}" แล้ว (${res.importedCount} คน)`
        )
      }
    } catch (err) {
      onToast(err?.message || 'นำเข้าคะแนนไม่สำเร็จ')
    } finally {
      setImportingScores(false)
    }
  }

  const handleAddColumn = async (e) => {
    e.preventDefault()
    if (!newColTitle.trim() || !activeClass) return
    try {
      if (editingColId) {
        const updated = await updateGradebookColumnAsync(editingColId, {
          title: newColTitle.trim(),
          maxScore: Number(newColMax) || 10,
        })
        updateActiveClassLocal((cls) => ({
          ...cls,
          columns: cls.columns.map((c) => (c.id === updated.id ? updated : c)),
        }))
        setEditingColId(null)
        setNewColTitle('')
        setNewColMax('10')
        setShowAddCol(false)
        onToast(`อัปเดตช่อง "${updated.title}" (เต็ม ${updated.max}) แล้ว`)
      } else {
        const col = await addGradebookColumnAsync(
          activeClass.id,
          newColTitle.trim(),
          Number(newColMax) || 10,
          activeClass.columns.length + 1
        )
        updateActiveClassLocal((cls) => ({
          ...cls,
          columns: [...cls.columns, col],
        }))
        setNewColTitle('')
        setNewColMax('10')
        setShowAddCol(false)
        onToast(`เพิ่มช่องคะแนน "${col.title}" เรียบร้อยแล้ว`)
      }
    } catch (err) {
      onToast(err?.message || 'บันทึกช่องคะแนนไม่สำเร็จ')
    }
  }

  const handleDeleteColumn = async () => {
    if (!editingColId || !activeClass) return
    if (!(await uiConfirm(`ยืนยันการลบช่องคะแนน "${newColTitle}" และคะแนนในช่องนี้ทั้งหมด?`))) return
    try {
      await deleteGradebookColumnAsync(editingColId)
      const targetId = editingColId
      updateActiveClassLocal((cls) => ({
        ...cls,
        columns: cls.columns.filter((c) => c.id !== targetId),
      }))
      setEditingColId(null)
      setShowAddCol(false)
      onToast(`ลบช่องคะแนน "${newColTitle}" แล้ว`)
    } catch (err) {
      onToast(err?.message || 'ลบช่องคะแนนไม่สำเร็จ')
    }
  }

  const filteredStudents = (activeClass?.students || []).filter(
    (s) =>
      s.nickname.toLowerCase().includes(searchText.toLowerCase()) ||
      s.fullName.toLowerCase().includes(searchText.toLowerCase())
  )

  const attCounts = (activeClass?.students || []).reduce(
    (acc, s) => {
      const st = activeClass.attendance[s.id] || 'absent'
      acc[st] = (acc[st] || 0) + 1
      return acc
    },
    { present: 0, late: 0, leave: 0, absent: 0 }
  )

  const totalMaxScore = (activeClass?.columns || []).reduce((sum, c) => sum + Number(c.max || 0), 0)

  return (
    <div className="fixed inset-0 top-14 z-40 flex bg-[#F7F5F0] text-[#1C1917] select-text">
      {/* Left Notebook Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#E2DDD2] bg-[#EFECE4] md:flex">
        <div className="flex items-center justify-between border-b border-[#E2DDD2] px-4 py-3.5">
          <button
            type="button"
            onClick={onBackToBoard}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534E] transition hover:text-[#1C1917]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            กลับหน้ากระดาน
          </button>
          <button
            type="button"
            onClick={() => refreshClassrooms(false)}
            className="rounded-md p-1 text-[#78716C] hover:bg-[#E2DDD2] hover:text-[#1C1917]"
            title="รีเฟรชข้อมูล"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="flex items-center justify-between px-4 pb-2 pt-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[#78716C]">
            ห้องเรียนของฉัน
          </span>
          <button
            type="button"
            onClick={() => setShowCreateClass(true)}
            className="rounded-md p-1 text-[#1B4332] transition hover:bg-[#E2DDD2]"
            title="สร้างห้องเรียนใหม่"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto px-2.5 pb-4">
          {classrooms.map((cls) => {
            const isSelected = activeClass?.id === cls.id
            return (
              <button
                key={cls.id}
                type="button"
                onClick={() => setActiveId(cls.id)}
                className={`flex w-full flex-col rounded-lg px-3 py-2.5 text-left transition ${
                  isSelected
                    ? 'bg-[#FFFDF9] text-[#1C1917] shadow-xs ring-1 ring-[#D6D0C4]'
                    : 'text-[#57534E] hover:bg-[#E7E3D9] hover:text-[#1C1917]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-bold">{cls.name}</span>
                  <span className="shrink-0 font-mono text-[10px] text-[#78716C]">
                    {cls.students.length} คน
                  </span>
                </div>
                <div className="mt-0.5 flex items-center justify-between text-[11px] text-[#78716C]">
                  <span>{cls.gradeLevel}</span>
                  <span className="font-mono">{cls.roomCode}</span>
                </div>
              </button>
            )
          })}
        </div>

        <div className="border-t border-[#E2DDD2] p-3">
          <button
            type="button"
            onClick={() => setShowCreateClass(true)}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#1B4332]/25 bg-[#FFFDF9] py-2 text-xs font-bold text-[#1B4332] transition hover:bg-[#1B4332] hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            สร้างห้องเรียนใหม่
          </button>
        </div>
      </aside>

      {/* Main Paper Workspace */}
      <main className="flex flex-1 flex-col overflow-y-auto">
        {loading ? (
          <div className="flex flex-1 items-center justify-center text-xs font-bold text-[#78716C]">
            กำลังโหลดข้อมูลห้องเรียน...
          </div>
        ) : !activeClass ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] text-[#1B4332]">
              <Users className="h-6 w-6" />
            </div>
            <h2 className="text-xl font-extrabold text-[#1C1917]">ยังไม่มีห้องเรียนในระบบ</h2>
            <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#78716C]">
              เริ่มสร้างรายวิชาและห้องเรียนแรกของคุณ เพื่อจัดการรายชื่อ เช็กชื่อ และบันทึกคะแนน
            </p>
            <div className="mt-5 flex items-center gap-2.5">
              <button
                type="button"
                onClick={onBackToBoard}
                className="rounded-lg border border-[#D6D0C4] bg-[#FFFDF9] px-4 py-2 text-xs font-bold text-[#57534E] hover:bg-[#EFECE4] md:hidden"
              >
                กลับกระดาน
              </button>
              <button
                type="button"
                onClick={() => setShowCreateClass(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B4332] px-5 py-2.5 text-xs font-bold text-[#FFFDF9] transition hover:bg-[#143326]"
              >
                <Plus className="h-4 w-4" />
                สร้างรายวิชาและห้องเรียนใหม่
              </button>
            </div>
          </div>
        ) : (
          <div className="mx-auto w-full max-w-5xl px-4 py-5 sm:px-8 md:py-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 md:hidden">
              <button
                type="button"
                onClick={onBackToBoard}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#57534E]"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> กลับกระดาน
              </button>
              <div className="flex items-center gap-1.5">
                <select
                  value={activeClass.id}
                  onChange={(e) => setActiveId(e.target.value)}
                  className="max-w-[180px] truncate rounded-lg border border-[#D6D0C4] bg-[#FFFDF9] px-2.5 py-1.5 text-xs font-bold text-[#1C1917]"
                >
                  {classrooms.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.gradeLevel})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setShowCreateRoom(true)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#1B4332] px-2.5 py-1.5 text-xs font-bold text-[#FFFDF9]"
                  title="สร้างห้องเรียนใหม่"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E2DDD2] pb-5">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#78716C]">
                  {activeClass.subjectCode && (
                    <>
                      <span className="font-mono font-bold text-[#1C1917]">{activeClass.subjectCode}</span>
                      <span>•</span>
                    </>
                  )}
                  <span>{activeClass.gradeLevel}</span>
                  <span>•</span>
                  <span>ภาคเรียนที่ {activeClass.term}</span>
                  <span>•</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(activeClass.roomCode)
                      onToast(`คัดลอกรหัสห้อง ${activeClass.roomCode} แล้ว`)
                    }}
                    className="inline-flex items-center gap-1 font-mono font-semibold text-[#1B4332] underline decoration-[#1B4332]/30 underline-offset-2 hover:decoration-[#1B4332]"
                  >
                    รหัสห้อง {activeClass.roomCode}
                    <Copy className="h-3 w-3" />
                  </button>
                </div>
                <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-[#1C1917] sm:text-3xl">
                  {activeClass.name}
                </h1>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowQrModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6D0C4] bg-[#FFFDF9] px-3.5 py-2 text-xs font-bold text-[#1C1917] transition hover:border-[#1B4332] hover:text-[#1B4332]"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  QR เข้าห้อง
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('quiz')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B4332] px-4 py-2 text-xs font-bold text-[#FFFDF9] transition hover:bg-[#143326]"
                >
                  <Radio className="h-3.5 w-3.5" />
                  เก็บคะแนน
                </button>
              </div>
            </div>

            <div className="mt-1 flex gap-6 overflow-x-auto border-b border-[#E2DDD2]">
              {[
                { id: 'students', label: `รายชื่อ (${activeClass.students.length})`, icon: Users },
                { id: 'attendance', label: 'เช็กชื่อ', icon: ClipboardList },
                { id: 'quiz', label: 'เก็บคะแนน', icon: BookOpen },
                { id: 'gradebook', label: 'สมุดคะแนน', icon: GraduationCap },
              ].map((tab) => {
                const Icon = tab.icon
                const active = activeTab === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 py-3 text-xs font-bold transition ${
                      active
                        ? 'border-[#1B4332] text-[#1B4332]'
                        : 'border-transparent text-[#78716C] hover:text-[#1C1917]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                )
              })}
            </div>

            {/* Tab 1: Students */}
            {activeTab === 'students' && (
              <div className="mt-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex w-full max-w-xs items-center gap-2 rounded-lg border border-[#D6D0C4] bg-[#FFFDF9] px-3 py-2 focus-within:border-[#1B4332]">
                    <Search className="h-3.5 w-3.5 text-[#78716C]" />
                    <input
                      type="text"
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                      placeholder="ค้นหาชื่อนักเรียน..."
                      className="w-full bg-transparent text-xs text-[#1C1917] placeholder-[#A8A29E] outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={openAddStudentModal}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B4332] px-3.5 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326]"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    เพิ่มนักเรียน
                  </button>
                </div>

                <div className="overflow-x-auto rounded-xl border border-[#E2DDD2] bg-[#FFFDF9]">
                  {filteredStudents.length === 0 ? (
                    <div className="py-14 text-center text-xs text-[#78716C]">
                      ยังไม่มีรายชื่อนักเรียนในห้องนี้ กด "QR เข้าห้อง" หรือ "เพิ่มนักเรียน"
                    </div>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#E2DDD2] bg-[#F7F5F0]/70 text-[#78716C]">
                          <th className="w-12 px-4 py-2.5 font-semibold whitespace-nowrap">ที่</th>
                          <th className="w-16 px-3 py-2.5 font-semibold whitespace-nowrap">รูป</th>
                          <th className="px-3 py-2.5 font-semibold whitespace-nowrap">ชื่อเล่น</th>
                          <th className="hidden px-3 py-2.5 font-semibold whitespace-nowrap sm:table-cell">ชื่อจริง-นามสกุล</th>
                          <th className="hidden px-3 py-2.5 font-semibold whitespace-nowrap sm:table-cell">ชั้น</th>
                          <th className="hidden w-16 px-3 py-2.5 text-center font-semibold whitespace-nowrap sm:table-cell">เลขที่</th>
                          <th className="hidden px-3 py-2.5 font-semibold whitespace-nowrap md:table-cell">เครื่องที่ผูกไว้</th>
                          <th className="w-20 px-4 py-2.5 text-right font-semibold" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFECE4]">
                        {sortStudentsByClassAndNo(filteredStudents).map((stu, idx) => {
                          const devs = getStudentDevices(stu)
                          return (
                            <tr key={stu.id} className="transition hover:bg-[#F7F5F0]/60">
                              <td className="px-4 py-3 font-mono font-bold text-[#78716C] tabular-nums">{idx + 1}</td>
                              <td className="px-3 py-2.5">
                                <button
                                  type="button"
                                  onClick={() => setPreviewPhotoStudent(stu)}
                                  className="overflow-hidden rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] transition hover:scale-105 hover:border-[#1B4332]"
                                  title="คลิกเพื่อดูรูปขนาดใหญ่"
                                >
                                  <img
                                    src={stu.avatar}
                                    alt={stu.nickname}
                                    className="h-9 w-9 object-cover"
                                  />
                                </button>
                              </td>
                              <td className="px-3 py-3">
                                <div className="font-extrabold text-[#1C1917]">{stu.nickname}</div>
                                <div className="text-[11px] text-[#78716C] sm:hidden">
                                  {stu.fullName} {stu.classLevel ? `• ${stu.classLevel}` : ''} • เลขที่ {stu.no}
                                </div>
                              </td>
                              <td className="hidden px-3 py-3 text-[#57534E] sm:table-cell">{stu.fullName}</td>
                              <td className="hidden px-3 py-3 text-[#57534E] sm:table-cell">
                                {stu.classLevel || '-'}
                              </td>
                              <td className="hidden px-3 py-3 text-center font-mono text-[#57534E] tabular-nums sm:table-cell">
                                {stu.no}
                              </td>
                              <td className="hidden px-3 py-3 md:table-cell">
                                {devs.length === 0 ? (
                                  <span className="text-[11px] text-[#A8A29E]">ยังไม่ผูกเครื่อง</span>
                                ) : (
                                  <div className="flex flex-wrap gap-1">
                                    {devs.map((d) => (
                                      <span
                                        key={d.deviceId}
                                        className="inline-flex items-center gap-1 rounded-full border border-[#C6DDD0] bg-[#E6F0EA] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#1B4332]"
                                      >
                                        <Smartphone className="h-2.5 w-2.5" />
                                        {d.deviceLabel || 'Device'} • {d.deviceId}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <div className="inline-flex items-center gap-1">
                                  {devs.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await clearStudentDevicesAsync(stu.id)
                                        updateActiveClassLocal((cls) => ({
                                          ...cls,
                                          students: cls.students.map((x) =>
                                            x.id === stu.id ? { ...x, deviceId: '', deviceLabel: '', devices: [] } : x
                                          ),
                                        }))
                                        onToast(`ล้างเครื่องที่ผูกไว้ทั้งหมดของ "${stu.nickname}" แล้ว`)
                                      }}
                                      className="rounded-md p-1.5 text-[#78716C] transition hover:bg-[#EFECE4] hover:text-[#1B4332]"
                                      title="ล้างเครื่องที่ผูกไว้ทั้งหมด"
                                    >
                                      <Unlock className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await deleteStudentAsync(stu.id)
                                      updateActiveClassLocal((cls) => ({
                                        ...cls,
                                        students: cls.students.filter((x) => x.id !== stu.id),
                                      }))
                                      onToast(`ลบ "${stu.nickname}" ออกจากห้องแล้ว`)
                                    }}
                                    className="rounded-md p-1.5 text-[#A8A29E] transition hover:bg-[#FEE2E2] hover:text-[#991B1B]"
                                    title="ลบนักเรียน"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}

            {/* Tab 2: Attendance */}
            {activeTab === 'attendance' && (
              <div className="mt-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2DDD2] bg-[#FFFDF9] px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="inline-flex items-center gap-2 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-1.5 text-xs font-bold text-[#1C1917]">
                      <Calendar className="h-3.5 w-3.5 text-[#1B4332]" />
                      <span>{formatThaiDate(attendDate)}</span>
                    </div>
                    <input
                      type="date"
                      value={attendDate}
                      onChange={(e) => setAttendDate(e.target.value || getLocalTodayIso())}
                      className="rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-2.5 py-1.5 font-mono text-xs font-semibold text-[#1C1917] outline-none focus:border-[#1B4332] focus:bg-white"
                      title="เลือกวันที่เช็กชื่อ"
                    />
                    {attendDate !== getLocalTodayIso() && (
                      <button
                        type="button"
                        onClick={() => setAttendDate(getLocalTodayIso())}
                        className="rounded-lg border border-[#D6D0C4] bg-white px-2.5 py-1.5 text-xs font-bold text-[#1B4332] hover:border-[#1B4332]"
                      >
                        กลับวันนี้
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleOpenCheckinLobby}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B4332] px-3.5 py-1.5 text-xs font-bold text-[#FFFDF9] transition hover:bg-[#143326]"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        QR เช็กชื่อ
                      </button>
                      <button
                        type="button"
                        onClick={handleMarkAllPresent}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#1B4332] bg-[#FFFDF9] px-3.5 py-1.5 text-xs font-bold text-[#1B4332] transition hover:bg-[#1B4332] hover:text-white"
                      >
                        <Check className="h-3.5 w-3.5" />
                        มาครบทุกคน
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowExportAttModal(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6DDD0] bg-[#E6F0EA] px-3.5 py-1.5 text-xs font-extrabold text-[#1B4332] transition hover:bg-[#1B4332] hover:text-[#FFFDF9]"
                        title="บวกคะแนนเข้าเรียนสะสมลงช่องเข้าเรียนในสมุดคะแนน"
                      >
                        <GraduationCap className="h-3.5 w-3.5" />
                        บันทึกคะแนน
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 border-l border-[#E2DDD2] pl-3 text-xs font-semibold text-[#57534E]">
                      <span>มา <strong className="font-mono text-[#1B4332]">{attCounts.present}</strong></span>
                      <span>สาย <strong className="font-mono text-[#B45309]">{attCounts.late}</strong></span>
                      <span>ลา <strong className="font-mono text-[#57534E]">{attCounts.leave}</strong></span>
                      <span>ขาด <strong className="font-mono text-[#991B1B]">{attCounts.absent}</strong></span>
                    </div>
                  </div>
                </div>

                <div className="divide-y divide-[#EFECE4] overflow-hidden rounded-xl border border-[#E2DDD2] bg-[#FFFDF9]">
                  {activeClass.students.length === 0 ? (
                    <div className="py-12 text-center text-xs text-[#78716C]">ยังไม่มีรายชื่อนักเรียน</div>
                  ) : (
                    sortStudentsByClassAndNo(activeClass.students).map((stu, idx) => {
                      const st = activeClass.attendance[stu.id] || 'absent'
                      return (
                        <div
                          key={stu.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition hover:bg-[#F7F5F0]/50"
                        >
                          <div className="flex items-center gap-3">
                            <span className="w-7 font-mono text-xs font-bold text-[#78716C] tabular-nums">
                              {idx + 1}.
                            </span>
                            <button
                              type="button"
                              onClick={() => setPreviewPhotoStudent(stu)}
                              className="group relative shrink-0 overflow-hidden rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] transition hover:scale-105 hover:border-[#1B4332]"
                              title="คลิกเพื่อดูรูปขนาดใหญ่"
                            >
                              <img
                                src={stu.avatar}
                                alt={stu.nickname}
                                className="h-10 w-10 object-cover"
                              />
                            </button>
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-extrabold text-[#1C1917]">{stu.nickname}</span>
                                {stu.classLevel && (
                                  <span className="rounded-md bg-[#EFECE4] px-1.5 py-0.5 text-[10px] font-bold text-[#1B4332]">
                                    {stu.classLevel}
                                  </span>
                                )}
                                {activeClass.attendanceMeta?.[stu.id]?.deviceId && (
                                  <span className="inline-flex items-center gap-1 rounded bg-[#E6F0EA] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#1B4332]">
                                    <Smartphone className="h-2.5 w-2.5" />
                                    {activeClass.attendanceMeta[stu.id].deviceLabel} • {activeClass.attendanceMeta[stu.id].deviceId}
                                    {activeClass.attendanceMeta[stu.id].time
                                      ? ` • ${formatThaiTime(activeClass.attendanceMeta[stu.id].time)}`
                                      : ''}
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 text-[11px] text-[#78716C]">
                                {stu.fullName} • เลขที่ {stu.no}
                              </div>
                            </div>
                          </div>

                          <div className="inline-flex rounded-lg border border-[#E2DDD2] bg-[#F7F5F0] p-0.5">
                            {[
                              { id: 'present', label: 'มา', active: 'bg-[#1B4332] text-white' },
                              { id: 'late', label: 'สาย', active: 'bg-[#B45309] text-white' },
                              { id: 'leave', label: 'ลา', active: 'bg-[#57534E] text-white' },
                              { id: 'absent', label: 'ขาด', active: 'bg-[#991B1B] text-white' },
                            ].map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => handleSetAttendance(stu.id, opt.id)}
                                className={`rounded-md px-3 py-1 text-xs font-bold transition ${
                                  st === opt.id ? opt.active : 'text-[#78716C] hover:text-[#1C1917]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
            )}

            {/* Tab 3: เก็บคะแนน (เฉพาะชุดคำถามที่เพิ่มเข้าห้องนี้) */}
            {activeTab === 'quiz' && (
              <div className="mt-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-extrabold text-[#1C1917]">
                      ชุดคำถามเก็บคะแนนในห้องนี้ ({roomSessions.length})
                    </h2>
                    <p className="text-xs text-[#78716C]">
                      กด "+ เพิ่มคำถาม" เพื่อเลือกชุดคำถามจากคลัง Gyver Quiz เข้ามาใช้เก็บคะแนนในห้อง {activeClass.name}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openAssignQuizModal}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B4332] px-4 py-2 text-xs font-bold text-[#FFFDF9] transition hover:bg-[#143326]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    เพิ่มคำถาม
                  </button>
                </div>

                {roomSessions.length === 0 ? (
                  <div className="rounded-xl border border-[#E2DDD2] bg-[#FFFDF9] py-14 text-center">
                    <BookOpen className="mx-auto mb-2.5 h-6 w-6 text-[#A8A29E]" />
                    <div className="text-sm font-bold text-[#1C1917]">ยังไม่มีชุดคำถามในห้องนี้</div>
                    <p className="mt-1 text-xs text-[#78716C]">
                      กดปุ่ม "+ เพิ่มคำถาม" เพื่อดึงชุดคำถามจากคลัง Gyver Quiz มาเก็บคะแนนในห้อง {activeClass.name}
                    </p>
                    <button
                      type="button"
                      onClick={openAssignQuizModal}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#1B4332] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      เพิ่มคำถาม
                    </button>
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {roomSessions.map((ses) => (
                      <div
                        key={ses.id}
                        className="flex flex-col justify-between rounded-xl border border-[#E2DDD2] bg-[#FFFDF9] p-4 transition hover:border-[#1B4332]"
                      >
                        <div
                          onClick={() => openEditSessionModal(ses)}
                          className="cursor-pointer"
                          title="คลิกเพื่อแก้ไขตั้งค่าชุดเก็บคะแนนนี้"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-sm font-extrabold text-[#1C1917]">{ses.title}</div>
                            <span className="shrink-0 rounded bg-[#EFECE4] px-2 py-0.5 font-mono text-[10px] font-bold text-[#1B4332]">
                              PIN {ses.pinCode}
                            </span>
                          </div>
                          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-[#57534E]">
                            <span className="rounded-md bg-[#E6F0EA] px-2 py-0.5 font-bold text-[#1B4332]">
                              {ses.questionCount} ข้อ
                            </span>
                            <span>{ses.timeMinutes} นาที</span>
                            <span>•</span>
                            <span>เต็ม {ses.maxScore} คะแนน</span>
                            <span>•</span>
                            <span>ผ่าน {ses.passingPercent}%</span>
                          </div>
                        </div>

                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#EFECE4] pt-3">
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => openEditSessionModal(ses)}
                              className="inline-flex items-center gap-1 text-xs font-bold text-[#57534E] hover:text-[#1B4332]"
                            >
                              <Settings className="h-3.5 w-3.5" />
                              ตั้งค่า
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteRoomSession(ses)}
                              className="inline-flex items-center gap-1 text-xs font-bold text-[#991B1B] hover:underline"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              นำออก
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveLobbySession(ses)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B4332] px-3.5 py-1.5 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326]"
                          >
                            <Radio className="h-3.5 w-3.5" />
                            เริ่มเก็บคะแนน
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Tab 4: Gradebook */}
            {activeTab === 'gradebook' && (
              <div className="mt-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-[#78716C]">
                    คลิกแก้คะแนนในแต่ละช่องได้ทันที ระบบบันทึกและตัดเกรดอัตโนมัติ
                  </p>
                  <button
                    type="button"
                    onClick={openAddColumnModal}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#1B4332] bg-[#FFFDF9] px-3.5 py-1.5 text-xs font-bold text-[#1B4332] transition hover:bg-[#1B4332] hover:text-white"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    เพิ่มช่องคะแนน
                  </button>
                </div>

                <div className="overflow-x-auto rounded-xl border border-[#E2DDD2] bg-[#FFFDF9]">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E2DDD2] bg-[#F7F5F0]/80 text-[#57534E]">
                        <th className="px-4 py-3 font-semibold">เลขที่</th>
                        <th className="px-4 py-3 font-semibold">นักเรียน</th>
                        {activeClass.columns.map((col) => (
                          <th key={col.id} className="px-2.5 py-2 text-center">
                            <button
                              type="button"
                              onClick={() => openEditColumnModal(col)}
                              title="คลิกเพื่อแก้ไขชื่อช่องหรือคะแนนเต็ม"
                              className="group inline-flex flex-col items-center rounded-lg px-2 py-1 transition hover:bg-[#E6F0EA]"
                            >
                              <span className="font-bold text-[#1C1917] group-hover:text-[#1B4332]">
                                {col.title}
                              </span>
                              <span className="font-mono text-[10px] font-semibold text-[#78716C] underline decoration-dotted underline-offset-2 group-hover:text-[#1B4332]">
                                เต็ม {col.max}
                              </span>
                            </button>
                          </th>
                        ))}
                        <th className="px-4 py-3 text-center font-bold text-[#1C1917]">รวม ({totalMaxScore})</th>
                        <th className="px-4 py-3 text-center font-bold text-[#1B4332]">เกรด</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFECE4]">
                      {activeClass.students.map((stu) => {
                        const sc = activeClass.scores[stu.id] || {}
                        const sum = activeClass.columns.reduce((acc, col) => acc + (Number(sc[col.id]) || 0), 0)
                        const pct = totalMaxScore > 0 ? Math.round((sum / totalMaxScore) * 100) : 0
                        const g = calcGrade(pct)
                        return (
                          <tr key={stu.id} className="hover:bg-[#F7F5F0]/50">
                            <td className="px-4 py-2.5 font-mono text-[#78716C] tabular-nums">{stu.no}</td>
                            <td className="px-4 py-2.5">
                              <div className="flex items-center gap-2.5">
                                <img src={stu.avatar} alt={stu.nickname} className="h-7 w-7 rounded-full border border-[#E2DDD2] bg-[#F7F5F0] object-cover" />
                                <span className="font-bold text-[#1C1917]">{stu.nickname}</span>
                              </div>
                            </td>
                            {activeClass.columns.map((col) => (
                              <td key={col.id} className="px-2 py-2.5 text-center">
                                <input
                                  type="number"
                                  min={0}
                                  max={col.max}
                                  value={sc[col.id] ?? ''}
                                  onChange={(e) => handleScoreChange(stu.id, col.id, e.target.value)}
                                  className="w-14 rounded-md border border-[#E2DDD2] bg-[#F7F5F0]/70 py-1 text-center font-mono text-xs font-bold text-[#1C1917] tabular-nums outline-none focus:border-[#1B4332] focus:bg-white"
                                />
                              </td>
                            ))}
                            <td className="px-4 py-2.5 text-center font-mono font-bold text-[#1C1917] tabular-nums">
                              {sum}
                              <div className="text-[10px] font-normal text-[#78716C]">{pct}%</div>
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              <span className={`inline-block rounded-md border px-2 py-0.5 font-mono text-xs font-extrabold ${g.tone}`}>
                                {g.grade}
                              </span>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Modals */}
      {showCreateClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateClassroom}
            className="w-full max-w-lg space-y-4 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 text-[#1C1917] shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-lg font-extrabold text-[#1B4332]">
                  <UserPlus className="h-5 w-5" />
                  สร้างรายวิชาและห้องเรียนใหม่
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#78716C]">
                  กรอกข้อมูลรายวิชาและระดับชั้น ข้อมูลจะถูกบันทึกขึ้นระบบทันที
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateClass(false)}
                className="rounded-lg p-1 text-[#78716C] hover:bg-[#EFECE4] hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-5">
                <label className="mb-1 block text-xs font-bold text-[#57534E]">รหัสวิชา</label>
                <input
                  type="text"
                  value={newSubjectCode}
                  onChange={(e) => setNewSubjectCode(e.target.value)}
                  placeholder="เช่น ว31101"
                  className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-sm outline-none focus:border-[#1B4332] focus:bg-white"
                />
              </div>
              <div className="sm:col-span-7">
                <label className="mb-1 block text-xs font-bold text-[#57534E]">
                  ชื่อวิชา <span className="text-[#991B1B]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newClassName}
                  onChange={(e) => setNewClassName(e.target.value)}
                  placeholder="เช่น วิทยาการคำนวณ"
                  className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-sm outline-none focus:border-[#1B4332] focus:bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#57534E]">
                  ชั้นปีที่เรียน <span className="text-[#991B1B]">*</span>
                </label>
                <div className="flex overflow-hidden rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] focus-within:border-[#1B4332] focus-within:bg-white">
                  <span className="flex items-center border-r border-[#D6D0C4] bg-[#EFECE4] px-3 text-xs font-bold text-[#57534E]">
                    ม.
                  </span>
                  <input
                    type="text"
                    required
                    value={newGradeYear}
                    onChange={(e) => {
                      const v = e.target.value
                      setNewGradeYear(v)
                      if (v.trim()) setNewFirstSection(`${v.trim()}/1`)
                    }}
                    placeholder="4"
                    className="w-full bg-transparent px-3 py-2 text-sm font-semibold outline-none"
                  />
                </div>
                <p className="mt-1 text-[11px] text-[#A8A29E]">ระบุเลขชั้นปี เช่น 4 (ม.4)</p>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-[#57534E]">ห้องแรกที่จะสร้าง</label>
                <input
                  type="text"
                  value={newFirstSection}
                  onChange={(e) => setNewFirstSection(e.target.value)}
                  placeholder="4/1"
                  className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-sm font-semibold outline-none focus:border-[#1B4332] focus:bg-white"
                />
                <p className="mt-1 text-[11px] text-[#A8A29E]">เช่น 4/1</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold text-[#57534E]">ปีการศึกษา</label>
                <input
                  type="text"
                  value={newAcademicYear}
                  onChange={(e) => setNewAcademicYear(e.target.value)}
                  placeholder="2569"
                  className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 font-mono text-sm font-semibold outline-none focus:border-[#1B4332] focus:bg-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-[#57534E]">ภาคเรียน</label>
                <select
                  value={newSemester}
                  onChange={(e) => setNewSemester(e.target.value)}
                  className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-sm font-semibold outline-none focus:border-[#1B4332] focus:bg-white"
                >
                  <option value="1">ภาคเรียนที่ 1</option>
                  <option value="2">ภาคเรียนที่ 2</option>
                  <option value="ฤดูร้อน">ภาคฤดูร้อน</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateClass(false)}
                className="rounded-lg border border-[#D6D0C4] px-5 py-2 text-xs font-bold text-[#57534E] hover:bg-[#EFECE4]"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#1B4332] px-6 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326]"
              >
                สร้างห้องเรียน
              </button>
            </div>
          </form>
        </div>
      )}

      {showQrModal && activeClass && (() => {
        const joinUrl = `${window.location.origin}${window.location.pathname}#/join?code=${encodeURIComponent(activeClass.roomCode)}`
        const qrImg = `https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=${encodeURIComponent(joinUrl)}`
        const joinedStudents = sortStudentsByClassAndNo(activeClass.students || [])
        const boundCount = joinedStudents.filter((s) => getStudentDevices(s).length > 0).length
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
            <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] text-[#1C1917] shadow-2xl">
              {/* Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DDD2] bg-[#F7F5F0] px-6 py-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#1B4332] px-2.5 py-0.5 text-[10px] font-bold text-[#FFFDF9]">
                      <QrCode className="h-3 w-3" />
                      JOIN ROOM LOBBY
                    </span>
                    <span className="text-xs font-bold text-[#57534E]">
                      {activeClass.name} ({activeClass.gradeLevel})
                    </span>
                  </div>
                  <h3 className="mt-1 text-base font-extrabold text-[#1C1917]">
                    สแกน QR Code เพื่อลงชื่อเข้าห้องเรียน
                  </h3>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => refreshClassrooms(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6D0C4] bg-white px-3 py-1.5 text-xs font-bold text-[#57534E] hover:border-[#1B4332] hover:text-[#1B4332]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    รีเฟรช
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowQrModal(false)}
                    className="rounded-lg p-1.5 text-[#78716C] hover:bg-[#EFECE4] hover:text-[#1C1917]"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>

              {/* 2-Column Body: ซีกซ้าย QR Code, ซีกขวา รายชื่อผู้เข้าห้องสด */}
              <div className="grid flex-1 gap-6 overflow-y-auto p-6 lg:grid-cols-12">
                {/* ซีกซ้าย: QR Code เข้าห้อง */}
                <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-[#E2DDD2] bg-[#F7F5F0] p-5 text-center lg:col-span-5">
                  <div className="w-full space-y-3">
                    <div className="rounded-xl border border-[#C6DDD0] bg-[#E6F0EA] px-3 py-2 text-xs font-extrabold text-[#1B4332]">
                      สแกนเพื่อสมัครสมาชิก ใส่รูป และผูกเครื่องเข้าห้องเรียน
                    </div>

                    <div className="mx-auto inline-block rounded-2xl border border-[#D6D0C4] bg-white p-4 shadow-xs">
                      <img src={qrImg} alt="Classroom QR" className="h-60 w-60 rounded-lg" />
                    </div>

                    <div>
                      <div className="text-[11px] font-bold text-[#78716C]">รหัสห้องเรียน</div>
                      <div className="font-mono text-2xl font-black tracking-widest text-[#1B4332]">
                        {activeClass.roomCode}
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#78716C]">
                        นักเรียนสแกนกรอกชื่อ ใส่รูป แล้วรายชื่อจะเด้งขึ้นมาฝั่งขวาอัตโนมัติ
                      </p>
                    </div>
                  </div>

                  <div className="flex w-full flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(joinUrl)
                        onToast('คัดลอกลิงก์เข้าห้องเรียนแล้ว')
                      }}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#D6D0C4] bg-white py-2 text-xs font-bold text-[#1C1917] hover:border-[#1B4332]"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      คัดลอกลิงก์
                    </button>
                    <a
                      href={joinUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1B4332] py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      เปิดหน้าสแกน
                    </a>
                  </div>
                </div>

                {/* ซีกขวา: รายชื่อนักเรียนในห้องแบบการ์ดไอคอน */}
                <div className="flex flex-col rounded-2xl border border-[#E2DDD2] bg-white p-4 lg:col-span-7">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE4] pb-2.5">
                    <div className="text-xs font-extrabold text-[#1C1917]">
                      สมาชิกที่เข้าห้องแล้ว ({joinedStudents.length} คน)
                    </div>
                    <div className="text-[11px] font-bold text-[#1B4332]">
                      ผูกอุปกรณ์แล้ว {boundCount} คน
                    </div>
                  </div>

                  <div className="max-h-[420px] flex-1 overflow-y-auto pr-1">
                    {joinedStudents.length === 0 ? (
                      <div className="py-16 text-center text-xs text-[#78716C]">
                        ยังไม่มีนักเรียนเข้าห้อง — เมื่อนักเรียนสแกน QR รูปและชื่อจะขึ้นตรงนี้ทันที
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 gap-x-3 gap-y-4 py-1 sm:grid-cols-4 md:grid-cols-5">
                        {joinedStudents.map((stu) => {
                          const devs = getStudentDevices(stu)
                          const firstName = getFirstNameOnly(stu.fullName)
                          const subLine = [firstName, stu.classLevel].filter(Boolean).join(' ')
                          return (
                            <button
                              key={stu.id}
                              type="button"
                              onClick={() => setPreviewPhotoStudent(stu)}
                              title={`${stu.nickname} (${stu.fullName}) • เลขที่ ${stu.no}`}
                              className="flex flex-col items-center text-center transition hover:-translate-y-0.5"
                            >
                              <div className="relative">
                                <img
                                  src={stu.avatar}
                                  alt={stu.nickname}
                                  className="h-16 w-16 rounded-2xl border-2 border-[#1B4332] bg-[#F7F5F0] object-cover shadow-sm"
                                />
                                {devs.length > 0 && (
                                  <span className="absolute -right-1.5 -top-1.5 rounded-full bg-[#1B4332] px-1.5 py-0.5 text-[9px] font-extrabold text-white shadow ring-2 ring-white">
                                    ✓
                                  </span>
                                )}
                              </div>
                              <div className="mt-1.5 w-full truncate text-xs font-extrabold leading-tight text-[#1C1917]">
                                {stu.nickname}
                              </div>
                              <div className="mt-0.5 w-full truncate text-[10px] font-semibold leading-tight text-[#78716C]">
                                {subLine || '-'}
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )
      })()}

      {showAddStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleAddStudent}
            className="w-full max-w-2xl overflow-hidden rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] text-[#1C1917] shadow-2xl"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-[#E2DDD2] px-6 py-4">
              <div>
                <h3 className="text-base font-extrabold text-[#1B4332]">เพิ่มนักเรียนเข้าห้อง</h3>
                <p className="text-[11px] text-[#78716C]">ห้อง: {activeClass?.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddStudent(false)}
                className="rounded-lg p-1 text-[#78716C] hover:bg-[#EFECE4] hover:text-[#1C1917]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* 2-Column Body: Left Photo, Right Details */}
            <div className="grid gap-6 p-6 sm:grid-cols-12">
              {/* Left Column: Big Photo Preview */}
              <div className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-[#E2DDD2] bg-[#F7F5F0] p-4 sm:col-span-5">
                <label className="group relative flex aspect-square w-full cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-[#D6D0C4] bg-[#EFECE4] transition hover:border-[#1B4332]">
                  {newStuAvatar ? (
                    <>
                      <img
                        src={newStuAvatar}
                        alt="Preview"
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition group-hover:opacity-100">
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/95 px-3 py-1.5 text-xs font-bold text-[#1C1917]">
                          <Camera className="h-3.5 w-3.5 text-[#1B4332]" />
                          เปลี่ยนรูป
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-col items-center gap-2 px-3 text-center text-[#78716C]">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#FFFDF9] text-[#1B4332] shadow-xs">
                        <Camera className="h-6 w-6" />
                      </div>
                      <span className="text-xs font-bold text-[#1C1917]">คลิกเลือกรูปนักเรียน</span>
                      <span className="text-[11px] text-[#78716C]">รองรับ JPG, PNG, WebP</span>
                    </div>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handlePickStudentAvatar}
                  />
                </label>

                <div className="flex w-full items-center justify-center gap-2">
                  <label className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#D6D0C4] bg-white px-3 py-1.5 text-xs font-bold text-[#1C1917] transition hover:border-[#1B4332]">
                    <Camera className="h-3.5 w-3.5 text-[#1B4332]" />
                    {newStuAvatar ? 'เปลี่ยนรูป' : 'เลือกรูปภาพ'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handlePickStudentAvatar}
                    />
                  </label>
                  {newStuAvatar && (
                    <button
                      type="button"
                      onClick={() => setNewStuAvatar('')}
                      className="rounded-lg border border-[#EAB8B8] bg-[#FEE2E2]/60 px-3 py-1.5 text-xs font-bold text-[#991B1B] hover:bg-[#FEE2E2]"
                    >
                      ลบรูป
                    </button>
                  )}
                </div>
              </div>

              {/* Right Column: Student Details */}
              <div className="flex flex-col justify-between space-y-4 sm:col-span-7">
                <div className="space-y-3.5">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#57534E]">ชื่อเล่น *</label>
                    <input
                      type="text"
                      required
                      value={newStuNick}
                      onChange={(e) => setNewStuNick(e.target.value)}
                      placeholder="เช่น ปัณณ์"
                      className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3.5 py-2.5 text-sm outline-none focus:border-[#1B4332] focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#57534E]">ชื่อ-นามสกุลจริง</label>
                    <input
                      type="text"
                      value={newStuFull}
                      onChange={(e) => setNewStuFull(e.target.value)}
                      placeholder="เช่น ด.ช. ปัณณ์ รักเรียน"
                      className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3.5 py-2.5 text-sm outline-none focus:border-[#1B4332] focus:bg-white"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-[#57534E]">ชั้น</label>
                      <input
                        type="text"
                        value={newStuClass}
                        onChange={(e) => setNewStuClass(e.target.value)}
                        placeholder="เช่น ม.1/1"
                        className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3.5 py-2.5 text-sm outline-none focus:border-[#1B4332] focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-[#57534E]">เลขที่</label>
                      <input
                        type="number"
                        min={1}
                        value={newStuNo}
                        onChange={(e) => setNewStuNo(e.target.value)}
                        placeholder="1"
                        className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] px-3.5 py-2.5 font-mono text-sm font-bold outline-none focus:border-[#1B4332] focus:bg-white"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAddStudent(false)}
                    className="rounded-xl border border-[#D6D0C4] px-4 py-2.5 text-xs font-bold text-[#57534E] hover:bg-[#EFECE4]"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    className="flex-1 rounded-xl bg-[#1B4332] py-2.5 text-xs font-bold text-[#FFFDF9] transition hover:bg-[#143326]"
                  >
                    บันทึกนักเรียน
                  </button>
                </div>
              </div>
            </div>
          </form>
        </div>
      )}

      {showAddCol && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <form onSubmit={handleAddColumn} className="w-full max-w-sm space-y-3 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-5 text-[#1C1917] shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-[#1B4332]">
                {editingColId ? 'แก้ไขช่องคะแนน' : 'เพิ่มช่องคะแนนใหม่'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowAddCol(false)
                  setEditingColId(null)
                }}
                className="text-[#78716C] hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-[#57534E]">ชื่อช่องคะแนน</label>
              <input
                type="text"
                required
                value={newColTitle}
                onChange={(e) => setNewColTitle(e.target.value)}
                placeholder="ชื่อช่องคะแนน (เช่น ใบงาน 1)"
                className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-[#57534E]">คะแนนเต็ม</label>
              <input
                type="number"
                min={1}
                max={1000}
                value={newColMax}
                onChange={(e) => setNewColMax(e.target.value)}
                placeholder="คะแนนเต็ม"
                className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 font-mono text-xs font-bold outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>

            <div className="space-y-2 rounded-xl border border-[#C6DDD0] bg-[#E6F0EA]/60 p-3">
              <div className="text-[11px] font-extrabold text-[#1B4332]">
                นำเข้าคะแนนจากแท็บ "เก็บคะแนน"
              </div>
              {roomSessions.length === 0 ? (
                <div className="text-[11px] text-[#57534E]">
                  ยังไม่มีชุดเก็บคะแนนในห้องนี้ (เพิ่มได้ที่แท็บ เก็บคะแนน)
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <select
                    value={importSessionId}
                    onChange={(e) => {
                      const id = e.target.value
                      setImportSessionId(id)
                      if (!editingColId && id) {
                        const found = roomSessions.find((s) => s.id === id)
                        if (found) {
                          if (!newColTitle.trim()) setNewColTitle(found.title)
                          setNewColMax(String(found.maxScore || 10))
                        }
                      }
                    }}
                    className="w-full rounded-lg border border-[#D6D0C4] bg-white px-2.5 py-1.5 text-xs font-bold text-[#1C1917] outline-none focus:border-[#1B4332]"
                  >
                    <option value="">-- เลือกชุด / ครั้งที่เก็บคะแนน --</option>
                    {roomSessions.map((ses) => (
                      <option key={ses.id} value={ses.id}>
                        {ses.title} (PIN {ses.pinCode} • เต็ม {ses.maxScore})
                      </option>
                    ))}
                  </select>

                  {importSessionId && (() => {
                    const picked = roomSessions.find((s) => s.id === importSessionId)
                    const roundsCount = picked?.quizId
                      ? roomSessions.filter((s) => s.quizId === picked.quizId).length
                      : 1
                    if (roundsCount <= 1) return null
                    return (
                      <select
                        value={importScoreMode}
                        onChange={(e) => setImportScoreMode(e.target.value)}
                        className="w-full rounded-lg border border-[#D6D0C4] bg-white px-2.5 py-1.5 text-xs font-bold text-[#1B4332] outline-none focus:border-[#1B4332]"
                      >
                        <option value="single">เอาเฉพาะคะแนนของรอบที่เลือกนี้</option>
                        <option value="best">เอาคะแนนสูงสุด (ดีที่สุดจากทั้ง {roundsCount} ครั้ง)</option>
                        <option value="average">เอาคะแนนเฉลี่ย (จากทั้ง {roundsCount} ครั้ง)</option>
                        <option value="latest">เอาคะแนนครั้งล่าสุดของแต่ละคน</option>
                      </select>
                    )
                  })()}
                  <button
                    type="button"
                    disabled={!importSessionId || importingScores}
                    onClick={handleImportScoresFromSession}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#1B4332] bg-white py-1.5 text-xs font-extrabold text-[#1B4332] transition hover:bg-[#1B4332] hover:text-[#FFFDF9] disabled:opacity-45"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {importingScores
                      ? 'กำลังนำเข้าคะแนน...'
                      : editingColId
                      ? 'Import คะแนนเข้าช่องนี้'
                      : 'สร้างช่อง & Import คะแนนเลย'}
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 pt-1">
              {editingColId && (
                <button
                  type="button"
                  onClick={handleDeleteColumn}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#EAB8B8] bg-[#FEE2E2]/60 px-3 py-2 text-xs font-bold text-[#991B1B] hover:bg-[#FEE2E2]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  ลบช่อง
                </button>
              )}
              <button type="submit" className="flex-1 rounded-lg bg-[#1B4332] py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326]">
                {editingColId ? 'บันทึกการแก้ไข' : 'เพิ่มช่องคะแนน'}
              </button>
            </div>
          </form>
        </div>
      )}

      {showAssignQuizModal && activeClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleConfirmAssignQuiz}
            className="w-full max-w-md space-y-4 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 text-[#1C1917] shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-[#1B4332]">
                  {editingSessionId ? 'แก้ไข & ตั้งค่าชุดเก็บคะแนน' : 'เพิ่มชุดคำถามเข้าห้องเรียน'}
                </h3>
                <p className="text-[11px] text-[#78716C]">ห้อง: {activeClass.name}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAssignQuizModal(false)
                  setEditingSessionId(null)
                }}
                className="text-[#78716C] hover:text-[#1C1917]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* ดึงด้วยรหัสแชร์ 4 หลัก */}
            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">
                ดึงชุดคำถามจากรหัสแชร์ 4 หลัก (ถ้าใช้ของคนอื่น)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={shareCodeLookup}
                  onChange={(e) => setShareCodeLookup(e.target.value)}
                  placeholder="เช่น 5967"
                  className="flex-1 rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-1.5 font-mono text-xs outline-none focus:border-[#1B4332] focus:bg-white"
                />
                <button
                  type="button"
                  onClick={handleLookupShareCodeForAssign}
                  className="rounded-lg border border-[#1B4332] bg-[#FFFDF9] px-3 py-1.5 text-xs font-bold text-[#1B4332] hover:bg-[#1B4332] hover:text-[#FFFDF9]"
                >
                  ค้นหารหัส
                </button>
              </div>
            </div>

            {/* เลือกจากคลัง Gyver Quiz */}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-bold text-[#57534E]">เลือกชุดคำถามจากคลัง Gyver Quiz *</label>
                <button
                  type="button"
                  onClick={() => {
                    setShowAssignQuizModal(false)
                    navigate('/quiz')
                  }}
                  className="text-[11px] font-bold text-[#1B4332] underline"
                >
                  + สร้างชุดคำถามใหม่
                </button>
              </div>
              {quizzes.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#D6D0C4] bg-[#F7F5F0] p-3 text-center text-xs text-[#78716C]">
                  ยังไม่มีชุดคำถามในคลังของคุณ กด "+ สร้างชุดคำถามใหม่" หรือกรอกรหัสแชร์ 4 หลักด้านบน
                </div>
              ) : (
                <select
                  required
                  value={selectedQuizId}
                  onChange={(e) => handleSelectQuizForAssign(e.target.value)}
                  className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs font-bold outline-none focus:border-[#1B4332] focus:bg-white"
                >
                  <option value="">-- เลือกชุดคำถาม --</option>
                  {quizzes.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.title} ({q.questions.length} ข้อ){q.shareCode ? ` • #${q.shareCode}` : ''}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-[#57534E]">ชื่อรายการเก็บคะแนน</label>
              <input
                type="text"
                required
                value={assignTitle}
                onChange={(e) => setAssignTitle(e.target.value)}
                placeholder="เช่น เก็บคะแนนกลางภาค"
                className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-3 py-2 text-xs outline-none focus:border-[#1B4332] focus:bg-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-[#57534E]">จำนวนข้อ</label>
                <input
                  type="number"
                  min={1}
                  value={assignQuestionCount}
                  onChange={(e) => setAssignQuestionCount(Number(e.target.value) || 1)}
                  className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-2.5 py-1.5 text-center font-mono text-xs font-bold outline-none focus:border-[#1B4332]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-[#57534E]">เวลา (นาที)</label>
                <input
                  type="number"
                  min={1}
                  value={assignTimeMinutes}
                  onChange={(e) => setAssignTimeMinutes(Number(e.target.value) || 15)}
                  className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-2.5 py-1.5 text-center font-mono text-xs font-bold outline-none focus:border-[#1B4332]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-[#57534E]">คะแนนเต็ม</label>
                <input
                  type="number"
                  min={1}
                  value={assignMaxScore}
                  onChange={(e) => setAssignMaxScore(Number(e.target.value) || 10)}
                  className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-2.5 py-1.5 text-center font-mono text-xs font-bold outline-none focus:border-[#1B4332]"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-[#57534E]">ผ่าน (%)</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={assignPassingPercent}
                  onChange={(e) => setAssignPassingPercent(Number(e.target.value) || 70)}
                  className="w-full rounded-lg border border-[#D6D0C4] bg-[#F7F5F0] px-2.5 py-1.5 text-center font-mono text-xs font-bold outline-none focus:border-[#1B4332]"
                />
              </div>
            </div>

            {editingSessionId && (
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] p-3">
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[#57534E]">รหัส PIN 4 หลัก</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={assignPinCode}
                      onChange={(e) => setAssignPinCode(e.target.value)}
                      className="w-full rounded-lg border border-[#D6D0C4] bg-white px-2.5 py-1.5 text-center font-mono text-xs font-extrabold text-[#1B4332] outline-none focus:border-[#1B4332]"
                    />
                    <button
                      type="button"
                      onClick={() => setAssignPinCode(generateShareCode())}
                      className="shrink-0 rounded-lg border border-[#D6D0C4] bg-white px-2 py-1.5 text-[11px] font-bold text-[#57534E] hover:border-[#1B4332] hover:text-[#1B4332]"
                      title="สุ่ม PIN ใหม่"
                    >
                      สุ่มใหม่
                    </button>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[#57534E]">สถานะรอบ</label>
                  <select
                    value={assignStatus}
                    onChange={(e) => setAssignStatus(e.target.value)}
                    className="w-full rounded-lg border border-[#D6D0C4] bg-white px-2.5 py-1.5 text-xs font-bold outline-none focus:border-[#1B4332]"
                  >
                    <option value="WAITING">รอเริ่ม (WAITING)</option>
                    <option value="RUNNING">กำลังเก็บคะแนน (RUNNING)</option>
                    <option value="FINISHED">จบแล้ว (FINISHED)</option>
                  </select>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowAssignQuizModal(false)
                  setEditingSessionId(null)
                }}
                className="rounded-xl border border-[#D6D0C4] px-4 py-2 text-xs font-bold text-[#57534E]"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={assigning || !selectedQuizId}
                className="rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-45"
              >
                {assigning
                  ? 'กำลังบันทึก...'
                  : editingSessionId
                  ? 'บันทึกการตั้งค่า'
                  : 'เพิ่มเข้าห้องเรียน'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Live Rotating QR Attendance Lobby Modal */}
      {showCheckinLobby && activeClass && (() => {
        const isOpen = Boolean(checkinRound?.isOpen)
        const openedAt = Number(checkinRound?.openedAt || lobbyNow)
        const lateMins = Number(checkinRound?.lateAfterMinutes || lateMinutesInput || 10)
        const deadlineMs = openedAt + lateMins * 60 * 1000
        const remainSec = Math.max(0, Math.floor((deadlineMs - lobbyNow) / 1000))
        const isPastDeadline = isOpen && lobbyNow > deadlineMs
        const mm = String(Math.floor(remainSec / 60)).padStart(2, '0')
        const ss = String(remainSec % 60).padStart(2, '0')

        const checkinUrl = checkinRound?.token
          ? `${window.location.origin}${window.location.pathname}#/join?code=${activeClass.roomCode}&checkin=${checkinRound.token}`
          : `${window.location.origin}${window.location.pathname}#/join?code=${activeClass.roomCode}`
        const qrImg = `https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=${encodeURIComponent(checkinUrl)}`

        const checkedInStudents = activeClass.students.filter((stu) => {
          const st = activeClass.attendance[stu.id]
          return st === 'present' || st === 'late'
        })
        const waitingStudents = activeClass.students.filter((stu) => {
          const st = activeClass.attendance[stu.id]
          return st !== 'present' && st !== 'late'
        })

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
            <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] text-[#1C1917] shadow-2xl">
              {/* Lobby Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2DDD2] bg-[#F7F5F0] px-6 py-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#1B4332] px-2.5 py-0.5 text-[10px] font-bold text-[#FFFDF9]">
                      <Radio className="h-3 w-3" />
                      LIVE CHECK-IN LOBBY
                    </span>
                    <span className="text-xs font-bold text-[#57534E]">
                      {activeClass.name} ({activeClass.gradeLevel})
                    </span>
                  </div>
                  <h3 className="mt-1 text-base font-extrabold text-[#1C1917]">
                    ห้องรอสแกนเช็กชื่อ — QR เปลี่ยนใหม่ทุกรอบ
                  </h3>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => refreshClassrooms(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6D0C4] bg-white px-3 py-1.5 text-xs font-bold text-[#57534E] hover:border-[#1B4332] hover:text-[#1B4332]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    รีเฟรช
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCheckinLobby(false)}
                    className="rounded-lg p-1.5 text-[#78716C] hover:bg-[#EFECE4] hover:text-[#1C1917]"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>

              {/* 2-Column Body: ซีกซ้าย QR Code + ตัวนับเวลา, ซีกขวา ตั้งค่า + รายชื่อคนสแกนสด */}
              <div className="grid flex-1 gap-6 overflow-y-auto p-6 lg:grid-cols-12">
                {/* ซีกซ้าย: QR Code รอบนี้ */}
                <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-[#E2DDD2] bg-[#F7F5F0] p-5 text-center lg:col-span-5">
                  <div className="w-full space-y-3">
                    {/* Live Status Banner */}
                    {!isOpen ? (
                      <div className="rounded-xl border border-[#EAB8B8] bg-[#FEE2E2] px-3 py-2 text-xs font-extrabold text-[#991B1B]">
                        ปิดรับสแกน QR รอบนี้แล้ว — กด "สร้าง QR รอบใหม่" เพื่อเปิดรับอีกครั้ง
                      </div>
                    ) : isPastDeadline ? (
                      <div className="rounded-xl border border-[#E7D39F] bg-[#FEF3C7] px-3 py-2 text-xs font-extrabold text-[#92400E]">
                        เกินเวลา {lateMins} นาทีแล้ว — สแกนตอนนี้จะบันทึกเป็น "สาย" อัตโนมัติ
                      </div>
                    ) : (
                      <div className="rounded-xl border border-[#C6DDD0] bg-[#E6F0EA] px-3 py-2 text-xs font-extrabold text-[#1B4332]">
                        <div className="flex items-center justify-center gap-1.5">
                          <Clock className="h-4 w-4" />
                          <span>ตรงเวลาอีก {mm}:{ss} นาที (เกินนี้เป็นสาย)</span>
                        </div>
                      </div>
                    )}

                    {/* QR Box */}
                    <div className="relative mx-auto inline-block rounded-2xl border border-[#D6D0C4] bg-white p-4 shadow-xs">
                      <img
                        src={qrImg}
                        alt="Live Check-in QR"
                        className={`h-60 w-60 rounded-lg transition ${!isOpen ? 'opacity-25 blur-[2px]' : ''}`}
                      />
                      {!isOpen && (
                        <div className="absolute inset-0 flex items-center justify-center">
                          <span className="rounded-lg bg-[#991B1B] px-3 py-1.5 text-xs font-extrabold text-white shadow">
                            ปิดรอบแล้ว
                          </span>
                        </div>
                      )}
                    </div>

                    <div>
                      <div className="text-[11px] font-bold text-[#78716C]">รหัสรอบ QR ปัจจุบัน</div>
                      <div className="font-mono text-lg font-black tracking-widest text-[#1B4332]">
                        {checkinRound?.token || '--------'}
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#78716C]">
                        QR เก่าจากรอบก่อนจะใช้งานไม่ได้ทันทีเมื่อสร้างรอบใหม่
                      </p>
                    </div>
                  </div>

                  <div className="flex w-full flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(checkinUrl)
                        onToast('คัดลอกลิงก์เช็กชื่อรอบนี้แล้ว')
                      }}
                      className="flex-1 rounded-xl border border-[#D6D0C4] bg-white py-2 text-xs font-bold text-[#1C1917] hover:border-[#1B4332]"
                    >
                      คัดลอกลิงก์
                    </button>
                    <a
                      href={checkinUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-[#1B4332] bg-[#FFFDF9] py-2 text-xs font-bold text-[#1B4332] hover:bg-[#1B4332] hover:text-[#FFFDF9]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      เปิดหน้าสแกน
                    </a>
                  </div>
                </div>

                {/* ซีกขวา: ตั้งค่ารอบ + รายชื่อผู้สแกนเข้ามาสด */}
                <div className="flex flex-col gap-4 lg:col-span-7">
                  {/* Settings Box */}
                  <div className="rounded-2xl border border-[#E2DDD2] bg-[#F7F5F0] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#1C1917]">ตั้งเวลากำหนดสายของรอบนี้</span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {[5, 10, 15, 20].map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setLateMinutesInput(m)}
                            className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                              Number(lateMinutesInput) === m
                                ? 'bg-[#1B4332] text-[#FFFDF9]'
                                : 'border border-[#D6D0C4] bg-white text-[#57534E] hover:border-[#1B4332]'
                            }`}
                          >
                            {m} นาที
                          </button>
                        ))}
                        <input
                          type="number"
                          min={1}
                          max={180}
                          value={lateMinutesInput}
                          onChange={(e) => setLateMinutesInput(Number(e.target.value) || 1)}
                          className="w-16 rounded-lg border border-[#D6D0C4] bg-white px-2 py-1 text-center font-mono text-xs font-bold outline-none focus:border-[#1B4332]"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={startingRound}
                        onClick={() => handleRestartCheckinRound(lateMinutesInput)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-50"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        {startingRound ? 'กำลังสร้าง...' : `สร้าง QR รอบใหม่ (สายหลัง ${lateMinutesInput} นาที)`}
                      </button>
                      {isOpen && (
                        <button
                          type="button"
                          onClick={handleCloseCheckinRound}
                          className="rounded-xl border border-[#EAB8B8] bg-[#FEE2E2] px-4 py-2 text-xs font-bold text-[#991B1B] hover:bg-[#FECACA]"
                        >
                          ปิดรับสแกน
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleSaveCheckinLobby}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#1B4332] bg-[#E6F0EA] px-4 py-2 text-xs font-extrabold text-[#1B4332] transition hover:bg-[#1B4332] hover:text-[#FFFDF9]"
                      >
                        <Check className="h-3.5 w-3.5" />
                        บันทึกผลเช็กชื่อ
                      </button>
                    </div>
                  </div>

                  {/* Live Scanned Students List */}
                  <div className="flex flex-1 flex-col rounded-2xl border border-[#E2DDD2] bg-white p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE4] pb-2.5">
                      <div className="text-xs font-extrabold text-[#1C1917]">
                        ผู้ที่สแกนเช็กชื่อแล้ว ({checkedInStudents.length} / {activeClass.students.length} คน)
                      </div>
                      <div className="flex items-center gap-3 text-[11px] font-bold">
                        <span className="text-[#1B4332]">มาตรงเวลา {attCounts.present}</span>
                        <span className="text-[#B45309]">สาย {attCounts.late}</span>
                        <span className="text-[#78716C]">รอสแกน {waitingStudents.length}</span>
                      </div>
                    </div>

                    <div className="max-h-80 flex-1 overflow-y-auto pr-1">
                      {checkedInStudents.length === 0 ? (
                        <div className="py-10 text-center text-xs text-[#78716C]">
                          ยังไม่มีนักเรียนสแกนเช็กชื่อเข้ามา — เมื่อนักเรียนสแกน รูปและชื่อจะขึ้นตรงนี้ทันที
                        </div>
                      ) : (
                        <div className="grid grid-cols-3 gap-x-3 gap-y-4 py-1 sm:grid-cols-4 md:grid-cols-5">
                          {checkedInStudents.map((stu) => {
                            const st = activeClass.attendance[stu.id]
                            const meta = activeClass.attendanceMeta?.[stu.id]
                            const firstName = getFirstNameOnly(stu.fullName)
                            const subLine = [firstName, stu.classLevel].filter(Boolean).join(' ')
                            return (
                              <div
                                key={stu.id}
                                title={`${stu.no}. ${stu.nickname} (${stu.fullName})${meta?.deviceId ? ` • ${meta.deviceLabel} (${meta.deviceId})` : ''}`}
                                className="flex flex-col items-center text-center"
                              >
                                <div className="relative">
                                  <img
                                    src={stu.avatar}
                                    alt={stu.nickname}
                                    className={`h-16 w-16 rounded-2xl border-2 bg-[#F7F5F0] object-cover shadow-sm ${
                                      st === 'late' ? 'border-[#D97706]' : 'border-[#1B4332]'
                                    }`}
                                  />
                                  <span
                                    className={`absolute -right-1.5 -top-1.5 rounded-full px-1.5 py-0.5 text-[9px] font-extrabold text-white shadow ring-2 ring-white ${
                                      st === 'late' ? 'bg-[#D97706]' : 'bg-[#1B4332]'
                                    }`}
                                  >
                                    {st === 'late' ? 'สาย' : 'มา'}
                                  </span>
                                </div>
                                <div className="mt-1.5 w-full truncate text-xs font-extrabold leading-tight text-[#1C1917]">
                                  {stu.nickname}
                                </div>
                                <div className="mt-0.5 w-full truncate text-[10px] font-semibold leading-tight text-[#78716C]">
                                  {subLine || '-'}
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>

                    {waitingStudents.length > 0 && (
                      <div className="mt-3 border-t border-[#EFECE4] pt-2.5">
                        <div className="mb-1.5 text-[11px] font-bold text-[#78716C]">
                          ยังไม่สแกน ({waitingStudents.length} คน):
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {waitingStudents.map((stu) => (
                            <span
                              key={stu.id}
                              className="rounded-full border border-[#E2DDD2] bg-[#F7F5F0] px-2.5 py-0.5 text-[11px] text-[#57534E]"
                            >
                              {stu.no}. {stu.nickname}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )
      })()}

      {/* Export Attendance Score to Gradebook Modal */}
      {showExportAttModal && activeClass && (() => {
        const attCol = (activeClass.columns || []).find(
          (c) => c.term === 'attendance' || String(c.title || '').includes('เข้าเรียน')
        )
        const alreadyCount = exportedAttDates[`${activeClass.id}_${attendDate}`] || 0
        return (
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
            <form
              onSubmit={handleConfirmExportAttendanceToGradebook}
              className="w-full max-w-md space-y-4 rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 text-[#1C1917] shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-[#1B4332]">
                    <GraduationCap className="h-4 w-4" />
                    บวกคะแนนเข้าเรียนลงสมุดคะแนน
                  </h3>
                  <p className="mt-0.5 text-[11px] text-[#78716C]">
                    {formatThaiDate(attendDate)} • ช่องปลายทาง:{' '}
                    <strong className="text-[#1C1917]">
                      {attCol ? `${attCol.title} (เต็ม ${attCol.max})` : 'เข้าเรียน (สร้างให้อัตโนมัติ เต็ม 10)'}
                    </strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowExportAttModal(false)}
                  className="text-[#78716C] hover:text-[#1C1917]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {alreadyCount > 0 && (
                <div className="rounded-xl border border-[#E7D39F] bg-[#FEF3C7] px-3 py-2 text-[11px] font-bold text-[#92400E]">
                  หมายเหตุ: วันนี้คุณบันทึกเข้าสมุดคะแนนไปแล้ว {alreadyCount} ครั้ง หากกดยืนยันอีก ระบบจะบวกคะแนนเพิ่มเข้าไปอีก
                </div>
              )}

              <div className="rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] p-3.5 text-xs">
                <div className="mb-2.5 font-bold text-[#57534E]">
                  กำหนดคะแนนที่จะบวกเพิ่ม (+) ตามสถานะวันนี้:
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-[#1B4332]">
                      มา ({attCounts.present} คน)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={ptPresent}
                      onChange={(e) => setPtPresent(e.target.value)}
                      className="w-full rounded-lg border border-[#D6D0C4] bg-white px-2 py-1.5 text-center font-mono text-xs font-bold outline-none focus:border-[#1B4332]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-[#B45309]">
                      สาย ({attCounts.late} คน)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={ptLate}
                      onChange={(e) => setPtLate(e.target.value)}
                      className="w-full rounded-lg border border-[#D6D0C4] bg-white px-2 py-1.5 text-center font-mono text-xs font-bold outline-none focus:border-[#1B4332]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-[#57534E]">
                      ลา ({attCounts.leave} คน)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={ptLeave}
                      onChange={(e) => setPtLeave(e.target.value)}
                      className="w-full rounded-lg border border-[#D6D0C4] bg-white px-2 py-1.5 text-center font-mono text-xs font-bold outline-none focus:border-[#1B4332]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-[#991B1B]">
                      ขาด ({attCounts.absent} คน)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={ptAbsent}
                      onChange={(e) => setPtAbsent(e.target.value)}
                      className="w-full rounded-lg border border-[#D6D0C4] bg-white px-2 py-1.5 text-center font-mono text-xs font-bold outline-none focus:border-[#1B4332]"
                    />
                  </div>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#57534E]">
                <input
                  type="checkbox"
                  checked={capAtMaxScore}
                  onChange={(e) => setCapAtMaxScore(e.target.checked)}
                  className="h-4 w-4 accent-[#1B4332]"
                />
                <span>จำกัดคะแนนสะสมไม่ให้เกินคะแนนเต็มของช่อง ({attCol?.max || 10} คะแนน)</span>
              </label>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowExportAttModal(false)}
                  className="rounded-xl border border-[#D6D0C4] px-4 py-2 text-xs font-bold text-[#57534E]"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={exportingAttScore}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B4332] px-4 py-2 text-xs font-bold text-[#FFFDF9] hover:bg-[#143326] disabled:opacity-50"
                >
                  <GraduationCap className="h-3.5 w-3.5" />
                  {exportingAttScore ? 'กำลังบันทึก...' : 'ยืนยันบวกคะแนนเข้าสมุดคะแนน'}
                </button>
              </div>
            </form>
          </div>
        )
      })()}

      {/* Live Scoring Lobby Modal */}
      {activeLobbySession && activeClass && (
        <ScoringLobbyModal
          session={activeLobbySession}
          classroom={activeClass}
          existingSessions={roomSessions}
          onSessionUpdated={(updated) => {
            setActiveLobbySession(updated)
            setRoomSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))
          }}
          onSessionCreated={(created) => {
            setRoomSessions((prev) => [created, ...prev])
            setActiveLobbySession(created)
          }}
          onClose={() => setActiveLobbySession(null)}
          onToast={onToast}
        />
      )}

      {/* Large Student Photo Popup */}
      {previewPhotoStudent && (
        <div
          onClick={() => setPreviewPhotoStudent(null)}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm overflow-hidden rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] text-[#1C1917] shadow-2xl"
          >
            <div className="relative bg-[#F7F5F0]">
              <button
                type="button"
                onClick={() => setPreviewPhotoStudent(null)}
                className="absolute right-3 top-3 rounded-full bg-black/55 p-1.5 text-white transition hover:bg-black/75"
                title="ปิด"
              >
                <X className="h-4 w-4" />
              </button>
              <img
                src={previewPhotoStudent.avatar}
                alt={previewPhotoStudent.nickname}
                className="aspect-square w-full object-cover"
              />
            </div>
            <div className="p-4 text-center">
              <div className="flex items-center justify-center gap-2">
                <span className="text-base font-extrabold text-[#1C1917]">
                  {previewPhotoStudent.nickname}
                </span>
                {previewPhotoStudent.classLevel && (
                  <span className="rounded-md bg-[#E6F0EA] px-2 py-0.5 text-xs font-bold text-[#1B4332]">
                    {previewPhotoStudent.classLevel}
                  </span>
                )}
              </div>
              <div className="mt-1 text-xs text-[#78716C]">
                {previewPhotoStudent.fullName} • เลขที่ {previewPhotoStudent.no}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
