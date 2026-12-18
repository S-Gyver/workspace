import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { CheckCircle2, Lock, Sparkles, UserPlus } from 'lucide-react'
import TopBar from './components/TopBar'
import BottomDock, { DEFAULT_DOCK_IDS } from './components/BottomDock'
import WidgetWindow from './components/WidgetWindow'
import WallpaperModal, { WALLPAPERS, getWallpaperStyle } from './components/WallpaperModal'
import LaunchpadDrawer from './components/LaunchpadDrawer'
import ClassroomView from './components/classroom/ClassroomView'
import StudentJoinPage from './components/student/StudentJoinPage'
import StudentExamPage from './components/student/StudentExamPage'
import LoginPage from './components/auth/LoginPage'
import AdminDashboard from './components/admin/AdminDashboard'
import ProfilePage from './components/profile/ProfilePage'
import UpgradePage from './components/profile/UpgradePage'
import GyverQuizPage from './components/quiz/GyverQuizPage'
import RiddleAiPage from './components/riddle/RiddleAiPage'
import RiddlePlayerPage from './components/riddle/RiddlePlayerPage'
import CommunityHubPage from './components/hub/CommunityHubPage'
import SCloudPage from './components/cloud/SCloudPage'
import SCloudDownloadPage from './components/cloud/SCloudDownloadPage'
import PublicDrivePage from './components/cloud/PublicDrivePage'
import MySlidesPage from './components/slides/MySlidesPage'
import MyProgramsPage from './components/programs/MyProgramsPage'
import GlobalDialogHost from './components/GlobalDialogHost'
import {
  DEFAULT_SYSTEM_SETTINGS,
  getCurrentUser,
  loadSystemSettingsAsync,
  signOutTeacher,
} from './lib/authStore'
import { canUserAccessFeature } from './lib/featurePermissions'
import {
  DEFAULT_WALLPAPER_CONFIG,
  loadUserWallpaperConfigAsync,
  saveUserWallpaperConfigAsync,
} from './lib/wallpaperStore'
import ClockWidget from './components/widgets/ClockWidget'
import TrafficLightWidget from './components/widgets/TrafficLightWidget'
import WorkSymbolsWidget from './components/widgets/WorkSymbolsWidget'
import {
  DiceWidget,
  DrawWidget,
  GroupMakerWidget,
  InstantWheelWidget,
  NoteWidget,
  NumberGuessWidget,
  QrWidget,
  RandomNameWidget,
  SoundLevelWidget,
  TimerWidget,
  VideoWidget,
} from './components/widgets/ClassroomWidgets'

const WIDGET_SPECS = {
  wheel: { title: 'Instant Wheel (วงล้อสุ่ม)', icon: '🎡', w: 280, h: 330 },
  numguess: { title: 'Number Guess (ทายเลขลับ)', icon: '🔢', w: 290, h: 230 },
  clock: { title: 'นาฬิกา & ปฏิทิน (Clock)', icon: '🕒', w: 300, h: 195 },
  traffic: { title: 'ไฟจราจร (Traffic Light)', icon: '🚦', w: 205, h: 315 },
  symbols: { title: 'กติกาห้องเรียน (Work Symbols)', icon: '🪧', w: 295, h: 255 },
  dice: { title: 'ลูกเต๋า (Dice)', icon: '🎲', w: 240, h: 240 },
  timer: { title: 'จับเวลา (Timer)', icon: '⏱️', w: 290, h: 240 },
  random: { title: 'สุ่มชื่อผู้โชคดี', icon: '🔀', w: 300, h: 300 },
  note: { title: 'โน้ตสั่งงาน', icon: '📝', w: 320, h: 250 },
  draw: { title: 'กระดานวาดเขียน', icon: '✏️', w: 380, h: 290 },
  qr: { title: 'สร้าง QR Code', icon: '📱', w: 270, h: 290 },
  groups: { title: 'จัดกลุ่มนักเรียน', icon: '👥', w: 340, h: 280 },
  sound: { title: 'วัดระดับเสียง', icon: '🎤', w: 260, h: 210 },
  video: { title: 'วิดีโอ YouTube', icon: '🎬', w: 400, h: 310 },
}

const INITIAL_WIDGETS = [
  { id: 'w-clock', type: 'clock', ...WIDGET_SPECS.clock, x: 20, y: 74, z: 10, expanded: false },
  { id: 'w-traffic', type: 'traffic', ...WIDGET_SPECS.traffic, x: 342, y: 74, z: 11, expanded: false },
  { id: 'w-symbols', type: 'symbols', ...WIDGET_SPECS.symbols, x: 495, y: 74, z: 12, expanded: false },
]

function renderWidgetBody(type) {
  switch (type) {
    case 'wheel':
      return <InstantWheelWidget />
    case 'numguess':
      return <NumberGuessWidget />
    case 'clock':
      return <ClockWidget />
    case 'traffic':
      return <TrafficLightWidget />
    case 'symbols':
      return <WorkSymbolsWidget />
    case 'dice':
      return <DiceWidget />
    case 'timer':
      return <TimerWidget />
    case 'random':
      return <RandomNameWidget />
    case 'note':
      return <NoteWidget />
    case 'draw':
      return <DrawWidget />
    case 'qr':
      return <QrWidget />
    case 'groups':
      return <GroupMakerWidget />
    case 'sound':
      return <SoundLevelWidget />
    case 'video':
      return <VideoWidget />
    default:
      return null
  }
}

export default function App() {
  const location = useLocation()
  const navigate = useNavigate()
  const isStudentJoinRoute = location.pathname.startsWith('/join')
  const isStudentExamRoute = location.pathname.startsWith('/exam')
  const isRiddlePlayerRoute = location.pathname.startsWith('/riddle-play')
  const isSCloudDownloadRoute = location.pathname.startsWith('/scloud-dl')
  const isPublicDriveRoute = location.pathname.startsWith('/drive')
  const activeView = location.pathname.startsWith('/admin')
    ? 'admin'
    : location.pathname.startsWith('/profile')
    ? 'profile'
    : location.pathname.startsWith('/upgrade')
    ? 'upgrade'
    : location.pathname.startsWith('/hub')
    ? 'hub'
    : location.pathname.startsWith('/slides')
    ? 'slides'
    : location.pathname.startsWith('/programs')
    ? 'programs'
    : location.pathname.startsWith('/s-cloud')
    ? 's-cloud'
    : location.pathname.startsWith('/quiz')
    ? 'quiz'
    : location.pathname.startsWith('/riddle')
    ? 'riddle'
    : location.pathname.startsWith('/classroom')
    ? 'classroom'
    : 'board'

  const [user, setUser] = useState(null)
  const [authReady, setAuthReady] = useState(false)
  const [systemSettings, setSystemSettings] = useState(DEFAULT_SYSTEM_SETTINGS)
  const [showLoginModal, setShowLoginModal] = useState(false)
  const [memberGateFeature, setMemberGateFeature] = useState(null) // { name, targetPath }
  const [welcomeShown, setWelcomeShown] = useState(false)
  const [pendingPath, setPendingPath] = useState('')
  const [boardTitle, setBoardTitle] = useState('หน้ากระดานส่วนตัว (My Workspace)')
  const [wallpaperId, setWallpaperId] = useState(DEFAULT_WALLPAPER_CONFIG.wallpaperId)
  const [wallpaperFit, setWallpaperFit] = useState(DEFAULT_WALLPAPER_CONFIG.wallpaperFit)
  const [customWallpapers, setCustomWallpapers] = useState([])
  const [dockIds, setDockIds] = useState(DEFAULT_DOCK_IDS)
  const [widgets, setWidgets] = useState(INITIAL_WIDGETS)
  const [topZ, setTopZ] = useState(20)
  const [showWallpaperModal, setShowWallpaperModal] = useState(false)
  const [showLaunchpad, setShowLaunchpad] = useState(false)
  const [toastMsg, setToastMsg] = useState('')

  useEffect(() => {
    // ล้างค่า wallpaper เก่าใน localStorage (ย้ายไปเก็บใน Supabase แทน)
    try {
      localStorage.removeItem('gyver_custom_wallpapers')
      localStorage.removeItem('gyver_wallpaper_id')
      localStorage.removeItem('gyver_wallpaper_fit')
    } catch {
      // ignore
    }

    Promise.all([getCurrentUser(), loadSystemSettingsAsync()]).then(([u, st]) => {
      setUser(u)
      setSystemSettings(st)
      setAuthReady(true)
      if (u?.role === 'admin' && location.pathname === '/' && !location.search.includes('board=1')) {
        navigate('/admin', { replace: true })
      }
    })
  }, [])

  // โหลดภาพพื้นหลังและโหมดแสดงผลของผู้ใช้จาก Supabase
  useEffect(() => {
    let active = true
    if (!user?.id) {
      setWallpaperId(DEFAULT_WALLPAPER_CONFIG.wallpaperId)
      setWallpaperFit(DEFAULT_WALLPAPER_CONFIG.wallpaperFit)
      setCustomWallpapers([])
      setDockIds(DEFAULT_DOCK_IDS)
      return () => {
        active = false
      }
    }
    loadUserWallpaperConfigAsync(user.id).then((cfg) => {
      if (!active) return
      setWallpaperId(cfg.wallpaperId)
      setWallpaperFit(cfg.wallpaperFit)
      setCustomWallpapers(cfg.customWallpapers)
      setDockIds(Array.isArray(cfg.dockIds) ? cfg.dockIds : DEFAULT_DOCK_IDS)
    })
    return () => {
      active = false
    }
  }, [user?.id])

  // พอเข้าเว็บมาตอนยังไม่ล็อกอิน ให้เด้งแจ้งเตือนทันที 1 ครั้ง (หรือเมื่อเข้า /classroom หรือ /admin)
  useEffect(() => {
    if (!authReady || user) return
    if (activeView === 'classroom') {
      setMemberGateFeature({ name: 'ห้องเรียนของฉัน', targetPath: location.pathname + location.search })
    } else if (activeView === 'admin') {
      setMemberGateFeature({ name: 'แผงควบคุมผู้ดูแลระบบ', targetPath: location.pathname + location.search })
    } else if (activeView === 'profile') {
      setMemberGateFeature({ name: 'จัดการโปรไฟล์', targetPath: location.pathname + location.search })
    } else if (activeView === 'upgrade') {
      setMemberGateFeature({ name: 'อัพเกรดสิทธิ์การใช้งาน', targetPath: location.pathname + location.search })
    } else if (activeView === 'quiz') {
      setMemberGateFeature({ name: 'Gyver Quiz', targetPath: location.pathname + location.search })
    } else if (!welcomeShown && systemSettings.showWelcomeGate !== false) {
      setWelcomeShown(true)
      setMemberGateFeature({ name: 'ห้องเรียนของฉัน', targetPath: '' })
    }
  }, [authReady, user, activeView, welcomeShown, systemSettings.showWelcomeGate, location.pathname, location.search])

  const checkFeatureAccess = (featureId, featureName, targetPath = '') => {
    const res = canUserAccessFeature(featureId, user, systemSettings)
    if (res.allowed) return true
    if (!user && !res.disabled && !res.hidden) {
      setMemberGateFeature({ name: featureName, targetPath })
      return false
    }
    showToast(res.reason || `ไม่มีสิทธิ์เข้าใช้งาน ${featureName}`)
    return false
  }

  const openMemberFeature = (featureName, targetPath, featureId = '') => {
    if (featureId) {
      if (!checkFeatureAccess(featureId, featureName, targetPath)) return
      navigate(targetPath)
      return
    }
    if (!user) {
      setMemberGateFeature({ name: featureName, targetPath })
      return
    }
    navigate(targetPath)
  }

  const handleProfileAction = (actionId) => {
    if (actionId === 'profile') {
      navigate('/profile')
    } else if (actionId === 'upgrade') {
      navigate('/upgrade')
    }
  }

  const handleSignOut = async () => {
    await signOutTeacher()
    setUser(null)
    navigate('/')
  }

  const currentWallpaper = useMemo(
    () =>
      customWallpapers.find((w) => w.id === wallpaperId) ||
      WALLPAPERS.find((w) => w.id === wallpaperId) ||
      WALLPAPERS[0],
    [wallpaperId, customWallpapers]
  )

  const persistWorkspaceConfig = async (overrides = {}) => {
    if (!user?.id) return
    await saveUserWallpaperConfigAsync(user.id, {
      wallpaperId,
      wallpaperFit,
      customWallpapers,
      dockIds,
      ...overrides,
    })
  }

  const handleSelectWallpaper = async (id) => {
    setWallpaperId(id)
    try {
      await persistWorkspaceConfig({ wallpaperId: id })
    } catch (err) {
      showToast(err?.message || 'บันทึกภาพพื้นหลังไม่สำเร็จ')
    }
  }

  const handleChangeWallpaperFit = async (fit) => {
    setWallpaperFit(fit)
    try {
      await persistWorkspaceConfig({ wallpaperFit: fit })
    } catch (err) {
      showToast(err?.message || 'บันทึกโหมดแสดงภาพพื้นหลังไม่สำเร็จ')
    }
  }

  const handleUploadCustomWallpaper = async (newWallpaper) => {
    const nextList = [newWallpaper, ...customWallpapers]
    await persistWorkspaceConfig({
      wallpaperId: newWallpaper.id,
      customWallpapers: nextList,
    })
    setCustomWallpapers(nextList)
    setWallpaperId(newWallpaper.id)
    showToast(
      user?.id
        ? `บันทึกลง Supabase แล้ว (WebP • ${newWallpaper.sizeKb} KB)`
        : `ตั้งภาพพื้นหลังแล้ว (WebP • ${newWallpaper.sizeKb} KB)`
    )
    return true
  }

  const handleDeleteCustomWallpaper = async (id) => {
    const nextList = customWallpapers.filter((w) => w.id !== id)
    const nextWallpaperId = wallpaperId === id ? DEFAULT_WALLPAPER_CONFIG.wallpaperId : wallpaperId
    try {
      await persistWorkspaceConfig({
        wallpaperId: nextWallpaperId,
        customWallpapers: nextList,
      })
    } catch (err) {
      showToast(err?.message || 'ลบภาพพื้นหลังไม่สำเร็จ')
      return
    }
    setCustomWallpapers(nextList)
    setWallpaperId(nextWallpaperId)
    showToast('ลบภาพพื้นหลังที่อัปโหลดแล้ว')
  }

  const handleAddToDock = async (featureId, label) => {
    if (dockIds.includes(featureId)) {
      showToast(`"${label}" อยู่ใน Dock แล้ว`)
      return
    }
    const nextDock = [...dockIds, featureId]
    setDockIds(nextDock)
    showToast(`เพิ่ม "${label}" เข้า Dock แล้ว`)
    try {
      await persistWorkspaceConfig({ dockIds: nextDock })
    } catch (err) {
      showToast(err?.message || 'บันทึก Dock ไม่สำเร็จ')
    }
  }

  const handleRemoveFromDock = async (featureId, label) => {
    const nextDock = dockIds.filter((id) => id !== featureId)
    setDockIds(nextDock)
    showToast(`ลบ "${label}" ออกจาก Dock แล้ว`)
    try {
      await persistWorkspaceConfig({ dockIds: nextDock })
    } catch (err) {
      showToast(err?.message || 'บันทึก Dock ไม่สำเร็จ')
    }
  }

  const handleSelectApp = (appName, appId) => {
    if (appId === 'slides' || appName === 'สไลด์ของฉัน') {
      openMemberFeature('สไลด์ของฉัน', '/slides', 'slides')
      return
    }
    if (appId === 'programs' || appName === 'โปรแกรมของฉัน') {
      openMemberFeature('โปรแกรมของฉัน', '/programs', 'programs')
      return
    }
    if (appId === 's-cloud' || appName === 'S-Cloud คลังไฟล์') {
      openMemberFeature('S-Cloud คลังไฟล์', '/s-cloud', 's-cloud')
      return
    }
    if (appId === 'hub-quiz' || appName === 'คลัง Quiz แบ่งปัน') {
      openMemberFeature('คลัง Quiz แบ่งปัน', '/hub/quiz', 'hub-quiz')
      return
    }
    if (appId === 'hub-riddle' || appName === 'คลังคำถามกวนๆ แบ่งปัน') {
      openMemberFeature('คลังคำถามกวนๆ แบ่งปัน', '/hub/riddle', 'hub-riddle')
      return
    }
    if (appId === 'hub-slides' || appName === 'คลังสไลด์ แบ่งปัน') {
      openMemberFeature('คลังสไลด์ แบ่งปัน', '/hub/slides', 'hub-slides')
      return
    }
    if (appId === 'hub-programs' || appName === 'คลังโปรแกรม แบ่งปัน') {
      openMemberFeature('คลังโปรแกรม แบ่งปัน', '/hub/programs', 'hub-programs')
      return
    }
    if (appId === 'riddle' || appName === 'คำถามกวนๆ AI') {
      openMemberFeature('คำถามกวนๆ AI', '/riddle', 'riddle')
      return
    }
    if (appId === 'quiz' || appName === 'Gyver Quiz') {
      openMemberFeature('Gyver Quiz', '/quiz', 'quiz')
      return
    }
    openMemberFeature(appName, '/classroom?tab=students', 'classroom')
  }

  const countsByType = useMemo(() => {
    const map = {}
    widgets.forEach((w) => {
      map[w.type] = (map[w.type] || 0) + 1
    })
    return map
  }, [widgets])

  const showToast = (msg) => {
    setToastMsg(msg)
    setTimeout(() => setToastMsg(''), 2200)
  }

  const focusWidget = (id) => {
    setTopZ((z) => {
      const nextZ = z + 1
      setWidgets((prev) => prev.map((w) => (w.id === id ? { ...w, z: nextZ } : w)))
      return nextZ
    })
  }

  const moveWidget = (id, x, y) => {
    setWidgets((prev) => prev.map((w) => (w.id === id ? { ...w, x, y } : w)))
  }

  const resizeWidget = (id, w, h) => {
    setWidgets((prev) => prev.map((item) => (item.id === id ? { ...item, w, h } : item)))
  }

  const closeWidget = (id) => {
    setWidgets((prev) => prev.filter((w) => w.id !== id))
  }

  const toggleExpandWidget = (id) => {
    setWidgets((prev) => prev.map((w) => (w.id === id ? { ...w, expanded: !w.expanded } : w)))
  }

  const spawnWidget = (type) => {
    const spec = WIDGET_SPECS[type]
    if (!spec) return
    if (!checkFeatureAccess(type, spec.title)) return
    const nextZ = topZ + 1
    setTopZ(nextZ)
    const offset = (widgets.length % 6) * 28
    setWidgets((prev) => [
      ...prev,
      {
        id: `w-${type}-${Date.now()}`,
        type,
        ...spec,
        x: Math.min(window.innerWidth - spec.w - 20, 120 + offset),
        y: Math.min(window.innerHeight - spec.h - 110, 96 + offset),
        z: nextZ,
        expanded: false,
      },
    ])
  }

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.()
    } else {
      document.exitFullscreen?.()
    }
  }

  if (isStudentJoinRoute) {
    return <StudentJoinPage />
  }

  if (isStudentExamRoute) {
    return <StudentExamPage />
  }

  if (isRiddlePlayerRoute) {
    return <RiddlePlayerPage />
  }

  if (isSCloudDownloadRoute) {
    return <SCloudDownloadPage />
  }

  if (isPublicDriveRoute) {
    return <PublicDrivePage />
  }

  return (
    <div
      className="relative h-screen w-screen overflow-hidden bg-slate-950 select-none"
      style={getWallpaperStyle(currentWallpaper, wallpaperFit)}
    >
      {/* Subtle atmospheric vignette */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/35 via-transparent to-slate-950/50" />

      {/* Top Navigation Bar */}
      <TopBar
        user={user}
        systemSettings={systemSettings}
        onOpenLogin={() => setShowLoginModal(true)}
        onSignOut={handleSignOut}
        onProfileAction={handleProfileAction}
        boardTitle={boardTitle}
        onChangeBoardTitle={setBoardTitle}
        onOpenWallpaper={() => {
          if (checkFeatureAccess('wallpaper', 'พื้นหลัง')) setShowWallpaperModal(true)
        }}
        onClearWidgets={() => {
          setWidgets([])
          showToast('ล้างหน้ากระดานเรียบร้อยแล้ว')
        }}
        onToggleFullscreen={toggleFullscreen}
        onOpenModalInfo={(name) => {
          if (name === 'หน้าหลัก') navigate('/?board=1')
          else if (name === 'เมนูหลัก') setShowLaunchpad(true)
          else if (name === 'แผงควบคุม Admin') {
            if (activeView === 'admin') navigate('/?board=1')
            else navigate('/admin')
          } else if (name === 'ห้องเรียนของฉัน') {
            if (activeView === 'classroom' && user) navigate('/?board=1')
            else openMemberFeature('ห้องเรียนของฉัน', '/classroom', 'classroom')
          } else showToast(`${name} — พร้อมเชื่อมต่อในขั้นตอนถัดไป`)
        }}
      />

      {/* Classroom System Overlay (เฉพาะเมื่อล็อกอินแล้ว) */}
      {activeView === 'classroom' && user && (
        <ClassroomView
          currentUser={user}
          onBackToBoard={() => navigate('/?board=1')}
          onToast={showToast}
        />
      )}

      {/* Admin Dashboard Overlay (เฉพาะเมื่อล็อกอินแล้ว) */}
      {activeView === 'admin' && user && (
        <AdminDashboard
          currentUser={user}
          onBackToBoard={() => navigate('/?board=1')}
          onToast={showToast}
          onSettingsChange={(next) => setSystemSettings(next)}
        />
      )}

      {/* Profile Management Page */}
      {activeView === 'profile' && user && (
        <ProfilePage
          currentUser={user}
          onUserUpdated={(nextUser) => setUser(nextUser)}
          onNavigate={(path) => navigate(path)}
          onBackToBoard={() => navigate('/?board=1')}
          onToast={showToast}
        />
      )}

      {/* Upgrade / Role Promotion Page */}
      {activeView === 'upgrade' && user && (
        <UpgradePage
          currentUser={user}
          systemSettings={systemSettings}
          onUserUpdated={(nextUser) => setUser(nextUser)}
          onNavigate={(path) => navigate(path)}
          onBackToBoard={() => navigate('/?board=1')}
          onToast={showToast}
        />
      )}

      {/* Community Hub Overlay (Gyver Market / Hub) */}
      {activeView === 'hub' && (
        <CommunityHubPage
          initialTab={
            location.pathname.includes('programs')
              ? 'programs'
              : location.pathname.includes('slides')
              ? 'slides'
              : location.pathname.includes('riddle')
              ? 'riddle'
              : 'quiz'
          }
          currentUser={user}
          onBackToBoard={() => navigate('/?board=1')}
          onNavigate={(path) => navigate(path)}
          onToast={showToast}
        />
      )}

      {/* My Slides Overlay */}
      {activeView === 'slides' && user && (
        <MySlidesPage
          currentUser={user}
          systemSettings={systemSettings}
          onBackToBoard={() => navigate('/?board=1')}
          onToast={showToast}
        />
      )}

      {/* My Programs Overlay */}
      {activeView === 'programs' && user && (
        <MyProgramsPage
          currentUser={user}
          onBackToBoard={() => navigate('/?board=1')}
          onToast={showToast}
        />
      )}

      {/* S-Cloud Software & File Registry Overlay */}
      {activeView === 's-cloud' && (
        <SCloudPage
          currentUser={user}
          onBackToBoard={() => navigate('/?board=1')}
          onToast={showToast}
        />
      )}

      {/* Standalone Gyver Quiz Page */}
      {activeView === 'quiz' && user && (
        <GyverQuizPage
          currentUser={user}
          onBackToBoard={() => navigate('/?board=1')}
          onToast={showToast}
        />
      )}

      {/* AI Riddle Game Page (Google AI Studio) */}
      {activeView === 'riddle' && (
        <RiddleAiPage
          currentUser={user}
          onBackToBoard={() => navigate('/?board=1')}
          onToast={showToast}
        />
      )}

      {/* Floating Draggable Widgets */}
      {(activeView === 'board' || !user) && widgets.map((widget) => (
        <WidgetWindow
          key={widget.id}
          widget={widget}
          onFocus={focusWidget}
          onMove={moveWidget}
          onResize={resizeWidget}
          onClose={closeWidget}
          onToggleExpand={toggleExpandWidget}
        >
          {renderWidgetBody(widget.type)}
        </WidgetWindow>
      ))}

      {/* Bottom Widget Dock */}
      {(activeView === 'board' || !user) && (
        <BottomDock
          currentUser={user}
          systemSettings={systemSettings}
          countsByType={countsByType}
          dockIds={dockIds}
          onSpawnWidget={spawnWidget}
          onOpenWallpaper={() => {
            if (checkFeatureAccess('wallpaper', 'พื้นหลัง')) setShowWallpaperModal(true)
          }}
          onSelectApp={handleSelectApp}
          onRemoveFromDock={handleRemoveFromDock}
          onOpenLaunchpad={() => setShowLaunchpad(true)}
        />
      )}

      {/* Wallpaper Modal */}
      {showWallpaperModal && (
        <WallpaperModal
          currentId={wallpaperId}
          wallpaperFit={wallpaperFit}
          customWallpapers={customWallpapers}
          isLoggedIn={Boolean(user?.id)}
          onSelect={handleSelectWallpaper}
          onChangeFit={handleChangeWallpaperFit}
          onUploadCustom={handleUploadCustomWallpaper}
          onDeleteCustom={handleDeleteCustomWallpaper}
          onClose={() => setShowWallpaperModal(false)}
        />
      )}

      {/* Left Slide-out Gyver Launchpad Drawer */}
      <LaunchpadDrawer
        open={showLaunchpad}
        currentUser={user}
        systemSettings={systemSettings}
        countsByType={countsByType}
        dockIds={dockIds}
        onClose={() => setShowLaunchpad(false)}
        onSpawnWidget={spawnWidget}
        onOpenWallpaper={() => {
          if (checkFeatureAccess('wallpaper', 'พื้นหลัง')) setShowWallpaperModal(true)
        }}
        onSelectApp={handleSelectApp}
        onAddToDock={handleAddToDock}
        onRemoveFromDock={handleRemoveFromDock}
      />

      {/* Members-Only Gate Modal (โทน Warm Paper & Deep Forest Green เข้ากับเว็บใหม่) */}
      {memberGateFeature && !user && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 text-center text-[#1C1917] shadow-2xl">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#C6DDD0] bg-[#E6F0EA] text-[#1B4332]">
              <Lock className="h-6 w-6" />
            </div>

            <h2 className="text-lg font-extrabold text-[#1C1917]">
              เฉพาะสมาชิก Gyver ({memberGateFeature.name})
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#57534E]">
              เครื่องมือ "{memberGateFeature.name}" สงวนสิทธิ์สำหรับสมาชิกฟรี เพื่อจัดเก็บข้อมูลและจัดการห้องเรียนอย่างเต็มรูปแบบ
            </p>

            <div className="mt-4 space-y-2.5 rounded-xl border border-[#E2DDD2] bg-[#F7F5F0] p-3.5 text-left text-xs leading-relaxed text-[#57534E]">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#1B4332]" />
                <span>
                  <strong className="text-[#1B4332]">ผู้ใช้ทั่วไป (ไม่ต้องสมัคร):</strong> ใช้ได้ทันที เครื่องมือด่วน &amp; บริหารเวลาห้องเรียน (Quick Tools)
                </span>
              </div>
              <div className="flex items-start gap-2">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
                <span>
                  <strong className="text-[#92400E]">เข้าสอบหรือ Live:</strong> สแกน QR Code หรือกรอก PIN เข้าร่วมได้ทันทีโดยไม่ต้องเป็นสมาชิก
                </span>
              </div>
            </div>

            <div className="mt-5 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setPendingPath(memberGateFeature.targetPath || '')
                  setMemberGateFeature(null)
                  setShowLoginModal(true)
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1B4332] py-2.5 text-xs font-extrabold text-[#FFFDF9] transition hover:bg-[#143326]"
              >
                <UserPlus className="h-4 w-4" />
                สมัครสมาชิก / เข้าสู่ระบบฟรี
              </button>
              <button
                type="button"
                onClick={() => {
                  setMemberGateFeature(null)
                  if (activeView !== 'board') navigate('/')
                }}
                className="w-full rounded-xl border border-[#D6D0C4] bg-[#F7F5F0] py-2.5 text-xs font-bold text-[#57534E] transition hover:bg-[#EFECE4] hover:text-[#1C1917]"
              >
                เข้าใจแล้ว (ใช้งานกระดานต่อ)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Login / Register Modal */}
      {showLoginModal && !user && (
        <LoginPage
          asModal
          onClose={() => {
            setShowLoginModal(false)
            setPendingPath('')
          }}
          onSuccess={(u) => {
            setUser(u)
            setShowLoginModal(false)
            if (u?.role === 'admin') {
              navigate('/admin')
              setPendingPath('')
            } else if (pendingPath) {
              navigate(pendingPath)
              setPendingPath('')
            }
          }}
        />
      )}

      {/* Global Custom Confirm / Alert Dialog */}
      <GlobalDialogHost />

      {/* Polished Toast */}
      {toastMsg && (
        <div className="fixed left-1/2 top-16 z-[270] flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-[#C6DDD0] bg-[#1B4332] px-4 py-2.5 text-xs font-bold text-[#FFFDF9] shadow-2xl">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  )
}
