import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  Cloud,
  ExternalLink,
  Film,
  Globe,
  HardDrive,
  ListVideo,
  Music2,
  Play,
  PlayCircle,
  Plus,
  Repeat,
  Repeat1,
  SkipBack,
  SkipForward,
  Trash2,
  Youtube,
} from 'lucide-react'

const PLAY_MODES = [
  {
    id: 'loop_all',
    label: 'เล่นวน',
    title: 'เล่นวนทั้งเพลย์ลิสต์ (คลิกเพื่อเปลี่ยนโหมด)',
    icon: Repeat,
    cls: 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200',
  },
  {
    id: 'loop_one',
    label: 'เล่นซ้ำ',
    title: 'เล่นซ้ำเพลง/คลิปเดิม (คลิกเพื่อเปลี่ยนโหมด)',
    icon: Repeat1,
    cls: 'border-amber-400/50 bg-amber-500/20 text-amber-200',
  },
  {
    id: 'single',
    label: 'เพลงเดียว',
    title: 'เล่นจบแค่เพลงเดียวแล้วหยุด (คลิกเพื่อเปลี่ยนโหมด)',
    icon: PlayCircle,
    cls: 'border-white/20 bg-white/[0.07] text-slate-200',
  },
]

const PLAY_MODE_KEY = 'gyver_media_play_mode_v1'
import { supabase } from '../../lib/supabase'

const LOCAL_PLAYLIST_KEY = 'gyver_media_playlist_v1'

function getCloudKey(userId) {
  return `user_media_playlist:${userId}`
}

function normalizeUrl(raw) {
  const trimmed = String(raw || '').trim()
  if (!trimmed) return ''
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  return `https://${trimmed}`
}

function parseMediaUrl(rawUrl) {
  const url = normalizeUrl(rawUrl)
  if (!url) return null

  // 1. YouTube (watch, youtu.be, shorts, live, embed)
  const ytMatch = url.match(
    /(?:youtube\.com\/(?:watch\?.*v=|shorts\/|live\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/,
  )
  if (ytMatch) {
    const id = ytMatch[1]
    return {
      url,
      source: 'youtube',
      badge: 'YouTube',
      embedUrl: `https://www.youtube.com/embed/${id}?autoplay=1&rel=0`,
      thumbnail: `https://img.youtube.com/vi/${id}/mqdefault.jpg`,
      defaultTitle: `YouTube (${id})`,
      ytId: id,
    }
  }

  // 2. Vimeo
  const vimeoMatch = url.match(/vimeo\.com\/(?:video\/)?(\d+)/)
  if (vimeoMatch) {
    const id = vimeoMatch[1]
    return {
      url,
      source: 'vimeo',
      badge: 'Vimeo',
      embedUrl: `https://player.vimeo.com/video/${id}?autoplay=1`,
      thumbnail: '',
      defaultTitle: `Vimeo #${id}`,
    }
  }

  // 3. Google Drive file
  const driveMatch = url.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/)
  if (driveMatch) {
    const id = driveMatch[1]
    return {
      url,
      source: 'gdrive',
      badge: 'Drive',
      embedUrl: `https://drive.google.com/file/d/${id}/preview`,
      thumbnail: '',
      defaultTitle: 'วิดีโอจาก Google Drive',
    }
  }

  // 4. Direct Video / Audio
  if (/\.(mp4|webm|ogg|m4v)(\?.*)?$/i.test(url)) {
    const name = decodeURIComponent(url.split('/').pop().split('?')[0] || 'วิดีโอ MP4')
    return {
      url,
      source: 'direct_video',
      badge: 'MP4',
      embedUrl: url,
      thumbnail: '',
      defaultTitle: name,
    }
  }
  if (/\.(mp3|wav|m4a|aac|flac)(\?.*)?$/i.test(url)) {
    const name = decodeURIComponent(url.split('/').pop().split('?')[0] || 'ไฟล์เสียง')
    return {
      url,
      source: 'direct_audio',
      badge: 'Audio',
      embedUrl: url,
      thumbnail: '',
      defaultTitle: name,
    }
  }

  // 5. General web link (Canva, TikTok, Facebook, เว็บสื่อการสอนอื่นๆ)
  let host = 'เว็บลิงก์'
  try {
    host = new URL(url).hostname.replace(/^www\./, '')
  } catch {
    // ignore
  }
  return {
    url,
    source: 'web',
    badge: 'Web',
    embedUrl: url,
    thumbnail: '',
    defaultTitle: host,
  }
}

async function fetchYoutubeTitle(ytId) {
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 3500)
    const res = await fetch(
      `https://noembed.com/embed?url=https://www.youtube.com/watch?v=${ytId}`,
      { signal: controller.signal },
    )
    clearTimeout(timer)
    if (!res.ok) return ''
    const data = await res.json()
    return typeof data?.title === 'string' ? data.title.trim() : ''
  } catch {
    return ''
  }
}

function loadLocalPlaylist() {
  try {
    const raw = localStorage.getItem(LOCAL_PLAYLIST_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function saveLocalPlaylist(items) {
  try {
    localStorage.setItem(LOCAL_PLAYLIST_KEY, JSON.stringify(items))
  } catch {
    // ignore
  }
}

function SourceIcon({ source, className = 'h-4 w-4' }) {
  switch (source) {
    case 'youtube':
      return <Youtube className={`${className} text-rose-400`} />
    case 'gdrive':
      return <HardDrive className={`${className} text-emerald-300`} />
    case 'direct_video':
    case 'vimeo':
      return <Film className={`${className} text-sky-300`} />
    case 'direct_audio':
      return <Music2 className={`${className} text-amber-300`} />
    default:
      return <Globe className={`${className} text-cyan-300`} />
  }
}

export default function VideoWidget({ currentUser }) {
  const [playlist, setPlaylist] = useState(() => loadLocalPlaylist())
  const [activeId, setActiveId] = useState(() => loadLocalPlaylist()[0]?.id || null)
  const [urlInput, setUrlInput] = useState('')
  const [titleInput, setTitleInput] = useState('')
  const [showPlaylist, setShowPlaylist] = useState(true)
  const [inputHint, setInputHint] = useState('')
  const [cloudSynced, setCloudSynced] = useState(false)
  const [playMode, setPlayMode] = useState(() => {
    try {
      const saved = localStorage.getItem(PLAY_MODE_KEY)
      return PLAY_MODES.some((m) => m.id === saved) ? saved : 'loop_all'
    } catch {
      return 'loop_all'
    }
  })

  const hydratedRef = useRef(false)
  const saveTimerRef = useRef(null)
  const iframeRef = useRef(null)
  const lastEndedAtRef = useRef(0)

  // โหลดเพลย์ลิสต์จาก Supabase เมื่อล็อกอิน
  useEffect(() => {
    let active = true
    if (!supabase || !currentUser?.id) {
      hydratedRef.current = true
      return undefined
    }
    hydratedRef.current = false
    supabase
      .from('system_settings')
      .select('value')
      .eq('key', getCloudKey(currentUser.id))
      .maybeSingle()
      .then(({ data }) => {
        if (!active) return
        if (Array.isArray(data?.value?.items)) {
          setPlaylist(data.value.items)
          saveLocalPlaylist(data.value.items)
          setActiveId((prev) => prev || data.value.items[0]?.id || null)
          setCloudSynced(true)
        }
        hydratedRef.current = true
      })
      .catch(() => {
        hydratedRef.current = true
      })

    return () => {
      active = false
    }
  }, [currentUser?.id])

  // บันทึกลง localStorage + ซิงก์ขึ้น Supabase อัตโนมัติเมื่อมีการแก้ไขลิสต์
  useEffect(() => {
    if (!hydratedRef.current) return
    saveLocalPlaylist(playlist)
    if (!supabase || !currentUser?.id) return
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => {
      supabase
        .from('system_settings')
        .upsert({
          key: getCloudKey(currentUser.id),
          value: { items: playlist },
          updated_at: new Date().toISOString(),
        })
        .then(({ error }) => {
          if (!error) setCloudSynced(true)
        })
        .catch(() => {})
    }, 450)
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    }
  }, [playlist, currentUser?.id])

  const activeIndex = playlist.findIndex((item) => item.id === activeId)
  const activeItem = activeIndex >= 0 ? playlist[activeIndex] : playlist[0] || null

  const handleAdd = useCallback(
    (e) => {
      e?.preventDefault?.()
      const parsed = parseMediaUrl(urlInput)
      if (!parsed) {
        setInputHint('กรุณาวางลิงก์ YouTube หรือเว็บก่อนกด + เพิ่ม')
        setTimeout(() => setInputHint(''), 2500)
        return
      }
      setInputHint('')

      const customTitle = titleInput.trim()
      const newId = `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      const newItem = {
        id: newId,
        title: customTitle || parsed.defaultTitle,
        url: parsed.url,
        source: parsed.source,
        badge: parsed.badge,
        embedUrl: parsed.embedUrl,
        thumbnail: parsed.thumbnail,
      }

      // เพิ่มลงลิสต์ทันทีไม่ต้องรอโหลดชื่อคลิป
      setPlaylist((prev) => [...prev, newItem])
      setActiveId(newId)
      setUrlInput('')
      setTitleInput('')

      // ดึงชื่อคลิป YouTube จริงเบื้องหลังผ่าน noembed แล้วอัปเดตให้ทีหลัง
      if (!customTitle && parsed.ytId) {
        fetchYoutubeTitle(parsed.ytId).then((realTitle) => {
          if (!realTitle) return
          setPlaylist((prev) =>
            prev.map((item) => (item.id === newId ? { ...item, title: realTitle } : item)),
          )
        })
      }
    },
    [urlInput, titleInput],
  )

  const handleRemove = (id) => {
    setPlaylist((prev) => {
      const next = prev.filter((item) => item.id !== id)
      if (activeId === id) {
        setActiveId(next[0]?.id || null)
      }
      return next
    })
  }

  const handleMove = (index, dir) => {
    setPlaylist((prev) => {
      const target = index + dir
      if (target < 0 || target >= prev.length) return prev
      const copy = [...prev]
      ;[copy[index], copy[target]] = [copy[target], copy[index]]
      return copy
    })
  }

  const handleStep = useCallback(
    (dir) => {
      if (playlist.length < 2) return
      const curIdx = activeIndex >= 0 ? activeIndex : 0
      const nextIdx = (curIdx + dir + playlist.length) % playlist.length
      setActiveId(playlist[nextIdx].id)
    },
    [playlist, activeIndex],
  )

  const handleCyclePlayMode = () => {
    const curIdx = PLAY_MODES.findIndex((m) => m.id === playMode)
    const nextMode = PLAY_MODES[(curIdx + 1) % PLAY_MODES.length].id
    setPlayMode(nextMode)
    try {
      localStorage.setItem(PLAY_MODE_KEY, nextMode)
    } catch {
      // ignore
    }
  }

  const handleTrackEnded = useCallback(() => {
    const now = Date.now()
    if (now - lastEndedAtRef.current < 900) return
    lastEndedAtRef.current = now

    if (playMode === 'loop_all') {
      if (playlist.length > 1) {
        handleStep(1)
      } else if (activeItem?.source === 'youtube' && iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.postMessage(
          JSON.stringify({ event: 'command', func: 'seekTo', args: [0, true] }),
          '*',
        )
        iframeRef.current.contentWindow.postMessage(
          JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
          '*',
        )
      }
    } else if (playMode === 'loop_one') {
      if (activeItem?.source === 'youtube' && iframeRef.current?.contentWindow) {
        iframeRef.current.contentWindow.postMessage(
          JSON.stringify({ event: 'command', func: 'seekTo', args: [0, true] }),
          '*',
        )
        iframeRef.current.contentWindow.postMessage(
          JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
          '*',
        )
      }
    }
  }, [playMode, playlist.length, handleStep, activeItem?.source])

  // รับ event จบเพลงจาก YouTube iframe เพื่อเล่นวน / เล่นซ้ำอัตโนมัติ
  useEffect(() => {
    if (activeItem?.source !== 'youtube') return undefined
    const onMessage = (e) => {
      if (!String(e.origin || '').includes('youtube.com')) return
      let data = e.data
      if (typeof data === 'string') {
        try {
          data = JSON.parse(data)
        } catch {
          return
        }
      }
      if (!data || typeof data !== 'object') return
      const state =
        data.event === 'onStateChange'
          ? data.info
          : data.event === 'infoDelivery' && typeof data.info?.playerState === 'number'
          ? data.info.playerState
          : null
      if (state === 0) {
        handleTrackEnded()
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [activeItem?.source, handleTrackEnded])

  const buildYoutubeIframeSrc = (item) => {
    if (!item) return ''
    const m = String(item.embedUrl || '').match(/\/embed\/([A-Za-z0-9_-]{11})/)
    const id = m?.[1]
    if (!id) return item.embedUrl
    const origin = typeof window !== 'undefined' ? encodeURIComponent(window.location.origin) : ''
    const loopPart = playMode === 'loop_one' ? `&loop=1&playlist=${id}` : ''
    return `https://www.youtube.com/embed/${id}?autoplay=1&rel=0&enablejsapi=1${origin ? `&origin=${origin}` : ''}${loopPart}`
  }

  const currentModeMeta = PLAY_MODES.find((m) => m.id === playMode) || PLAY_MODES[0]
  const ModeIcon = currentModeMeta.icon

  return (
    <div className="flex h-full w-full flex-col gap-2 overflow-hidden text-white">
      {/* แถบวางลิงก์เพิ่มลงเพลย์ลิสต์ */}
      <form
        onSubmit={handleAdd}
        onPointerDown={(e) => e.stopPropagation()}
        className="flex shrink-0 items-center gap-1.5"
      >
        <input
          type="text"
          value={urlInput}
          onChange={(e) => {
            setUrlInput(e.target.value)
            if (inputHint) setInputHint('')
          }}
          placeholder="วางลิงก์ YouTube, Drive, Vimeo, MP4 หรือเว็บอื่น..."
          className="h-8 min-w-0 flex-1 rounded-xl border border-white/15 bg-slate-900/90 px-2.5 text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-400"
        />
        <input
          type="text"
          value={titleInput}
          onChange={(e) => setTitleInput(e.target.value)}
          placeholder="ชื่อ (ไม่บังคับ)"
          className="hidden h-8 w-28 shrink-0 rounded-xl border border-white/15 bg-slate-900/90 px-2 text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-400 md:block"
        />
        <button
          type="submit"
          className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-gradient-to-r from-[#1B4332] via-emerald-600 to-teal-500 px-3 text-xs font-extrabold text-[#FFFDF9] shadow transition hover:brightness-110 active:scale-95"
        >
          <Plus className="h-3.5 w-3.5" />
          เพิ่ม
        </button>
        <button
          type="button"
          onClick={() => setShowPlaylist((v) => !v)}
          title={showPlaylist ? 'ซ่อนรายการเพลย์ลิสต์' : 'แสดงรายการเพลย์ลิสต์'}
          className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-xl border px-2.5 text-xs font-extrabold transition ${
            showPlaylist
              ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
              : 'border-white/15 bg-white/[0.06] text-slate-200 hover:bg-white/15'
          }`}
        >
          <ListVideo className="h-3.5 w-3.5" />
          <span>{playlist.length}</span>
        </button>
      </form>
      {inputHint && (
        <div className="shrink-0 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-200">
          {inputHint}
        </div>
      )}

      {/* พื้นที่หลัก: ตัวเล่นด้านซ้าย + เพลย์ลิสต์ด้านขวา */}
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden sm:flex-row">
        {/* Player Area */}
        <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden">
          <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-xl border border-white/12 bg-black/75">
            {!activeItem ? (
              <div className="flex flex-col items-center justify-center gap-2 px-4 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-400/25 bg-emerald-500/10 text-emerald-300">
                  <Play className="h-6 w-6 fill-current" />
                </div>
                <p className="text-xs font-bold text-slate-200">
                  วางลิงก์ YouTube หรือเว็บสื่อการสอนด้านบนแล้วกด &quot;เพิ่ม&quot;
                </p>
                <p className="text-[11px] text-slate-400">
                  รวมหลายลิงก์ไว้ในเพลย์ลิสต์เดียวและบันทึกให้อัตโนมัติ
                </p>
              </div>
            ) : activeItem.source === 'direct_video' ? (
              <video
                key={activeItem.id}
                src={activeItem.embedUrl}
                controls
                autoPlay
                loop={playMode === 'loop_one'}
                onEnded={handleTrackEnded}
                className="h-full w-full object-contain"
              />
            ) : activeItem.source === 'direct_audio' ? (
              <div className="flex flex-col items-center gap-3 p-4">
                <Music2 className="h-12 w-12 animate-pulse text-amber-300" />
                <p className="max-w-full truncate text-xs font-bold text-white">{activeItem.title}</p>
                <audio
                  key={activeItem.id}
                  src={activeItem.embedUrl}
                  controls
                  autoPlay
                  loop={playMode === 'loop_one'}
                  onEnded={handleTrackEnded}
                  className="w-64"
                />
              </div>
            ) : (
              <iframe
                ref={iframeRef}
                key={`${activeItem.id}-${playMode === 'loop_one' ? 'r1' : 'std'}`}
                src={activeItem.source === 'youtube' ? buildYoutubeIframeSrc(activeItem) : activeItem.embedUrl}
                onLoad={() => {
                  if (activeItem.source === 'youtube' && iframeRef.current?.contentWindow) {
                    iframeRef.current.contentWindow.postMessage(
                      JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }),
                      '*',
                    )
                  }
                }}
                title={activeItem.title}
                className="h-full w-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                allowFullScreen
              />
            )}
          </div>

          {/* แถบควบคุมย่อยใต้จอ */}
          {activeItem && (
            <div className="flex shrink-0 items-center justify-between gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-1.5">
              <div className="flex min-w-0 items-center gap-1.5">
                <SourceIcon source={activeItem.source} className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate text-xs font-bold text-slate-100">{activeItem.title}</span>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={handleCyclePlayMode}
                  title={currentModeMeta.title}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-extrabold transition hover:brightness-110 active:scale-95 ${currentModeMeta.cls}`}
                >
                  <ModeIcon className="h-3 w-3" />
                  <span>{currentModeMeta.label}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleStep(-1)}
                  disabled={playlist.length < 2}
                  title="รายการก่อนหน้า"
                  className="rounded-lg p-1 text-slate-300 transition hover:bg-white/10 hover:text-white disabled:opacity-35"
                >
                  <SkipBack className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleStep(1)}
                  disabled={playlist.length < 2}
                  title="รายการถัดไป"
                  className="rounded-lg p-1 text-slate-300 transition hover:bg-white/10 hover:text-white disabled:opacity-35"
                >
                  <SkipForward className="h-3.5 w-3.5" />
                </button>
                <a
                  href={activeItem.url}
                  target="_blank"
                  rel="noreferrer"
                  title="เปิดลิงก์ต้นฉบับในแท็บใหม่"
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[10px] font-bold text-emerald-200 transition hover:bg-white/20"
                >
                  <ExternalLink className="h-3 w-3" />
                  แท็บใหม่
                </a>
              </div>
            </div>
          )}
        </div>

        {/* Saved Playlist Sidebar */}
        {showPlaylist && (
          <div className="flex min-h-0 w-full flex-col gap-1.5 overflow-hidden rounded-xl border border-white/10 bg-slate-950/55 p-2 sm:w-[235px] sm:shrink-0">
            <div className="flex shrink-0 items-center justify-between px-0.5 text-[11px]">
              <span className="font-extrabold text-emerald-300">เพลย์ลิสต์ ({playlist.length})</span>
              {currentUser?.id && cloudSynced && (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-400">
                  <Cloud className="h-3 w-3 text-emerald-400" /> บันทึกแล้ว
                </span>
              )}
            </div>

            <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
              {playlist.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center py-6 text-center text-[11px] text-slate-500">
                  ยังไม่มีรายการในลิสต์
                </div>
              ) : (
                playlist.map((item, idx) => {
                  const isPlaying = activeItem?.id === item.id
                  return (
                    <div
                      key={item.id}
                      onClick={() => setActiveId(item.id)}
                      className={`group flex cursor-pointer items-center gap-2 rounded-xl border p-1.5 transition ${
                        isPlaying
                          ? 'border-emerald-400/60 bg-emerald-500/18 shadow-[0_0_16px_rgba(16,185,129,0.18)]'
                          : 'border-white/8 bg-white/[0.03] hover:border-white/20 hover:bg-white/[0.07]'
                      }`}
                    >
                      {/* Thumbnail หรือ ไอคอนแหล่งที่มา */}
                      {item.thumbnail ? (
                        <div className="relative h-10 w-14 shrink-0 overflow-hidden rounded-lg bg-black">
                          <img
                            src={item.thumbnail}
                            alt={item.title}
                            className="h-full w-full object-cover"
                            loading="lazy"
                          />
                          {isPlaying && (
                            <span className="absolute inset-0 flex items-center justify-center bg-black/45">
                              <Play className="h-3.5 w-3.5 fill-emerald-300 text-emerald-300" />
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="flex h-10 w-14 shrink-0 flex-col items-center justify-center rounded-lg border border-white/10 bg-slate-900/90">
                          <SourceIcon source={item.source} className="h-4 w-4" />
                          <span className="mt-0.5 text-[8px] font-extrabold text-slate-400">
                            {item.badge}
                          </span>
                        </div>
                      )}

                      {/* ชื่อรายการ */}
                      <div className="min-w-0 flex-1">
                        <div
                          className={`line-clamp-2 text-[11px] font-bold leading-snug ${
                            isPlaying ? 'text-emerald-200' : 'text-slate-100'
                          }`}
                        >
                          {item.title}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1 text-[9px] text-slate-400">
                          <span>{item.badge}</span>
                          {isPlaying && <span className="font-extrabold text-emerald-300">• กำลังเล่น</span>}
                        </div>
                      </div>

                      {/* ปุ่มเลื่อนขึ้น/ลง/ลบ */}
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="flex shrink-0 flex-col items-center gap-0.5 opacity-60 transition group-hover:opacity-100"
                      >
                        <div className="flex items-center">
                          <button
                            type="button"
                            onClick={() => handleMove(idx, -1)}
                            disabled={idx === 0}
                            title="เลื่อนขึ้น"
                            className="rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-25"
                          >
                            <ChevronUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMove(idx, 1)}
                            disabled={idx === playlist.length - 1}
                            title="เลื่อนลง"
                            className="rounded p-0.5 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-25"
                          >
                            <ChevronDown className="h-3 w-3" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemove(item.id)}
                          title="ลบออกจากลิสต์"
                          className="rounded p-0.5 text-slate-400 hover:bg-rose-500/25 hover:text-rose-300"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
