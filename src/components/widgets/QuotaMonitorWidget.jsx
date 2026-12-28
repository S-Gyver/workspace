import { useCallback, useEffect, useState } from 'react'
import {
  Cloud,
  Database,
  ExternalLink,
  Gauge,
  RefreshCw,
  Sparkles,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import {
  GEMINI_QUOTA_EVENT,
  getGeminiQuotaStatus,
  getSavedGeminiModel,
} from '../../lib/geminiRiddle'
import { CLOUDINARY_CONFIG, formatBytes } from '../../lib/scloudStore'

const SUPABASE_FREE_BYTES = 500 * 1024 * 1024 // 500 MB
const CLOUDINARY_FREE_BYTES = 25 * 1024 * 1024 * 1024 // ~25 GB (25 Credits/mo)
const GDRIVE_FREE_BYTES = 15 * 1024 * 1024 * 1024 // 15 GB Free Google Drive
const DEFAULT_GDRIVE_BRIDGE_URL =
  'https://script.google.com/macros/s/AKfycbymYm_IwO9GwlV9bmjuEj0YFnOOA3IoExOJgBUarEiYBhKw71qeYuZfBYH5QRvJqrM53g/exec'

function estimateJsonBytes(val) {
  try {
    const str = typeof val === 'string' ? val : JSON.stringify(val ?? '')
    return new Blob([str]).size
  } catch {
    return 0
  }
}

function getBarColor(pct) {
  if (pct >= 90) return 'from-rose-500 to-red-400'
  if (pct >= 70) return 'from-amber-500 to-yellow-300'
  return 'from-[#1B4332] via-emerald-500 to-teal-300'
}

function getStatusBadge(pct, forceStatus = '') {
  if (forceStatus === 'invalid_key') {
    return { text: 'API Key มีปัญหา', cls: 'border-rose-400/50 bg-rose-500/20 text-rose-200' }
  }
  if (forceStatus === 'exhausted' || pct >= 95) {
    return { text: 'ใกล้หมด / เต็มแล้ว', cls: 'border-rose-400/50 bg-rose-500/20 text-rose-200' }
  }
  if (forceStatus === 'rate_limited' || pct >= 70) {
    return { text: 'เริ่มใช้เยอะ', cls: 'border-amber-400/50 bg-amber-500/20 text-amber-200' }
  }
  return { text: 'ปกติ เหลือเฟือ', cls: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200' }
}

export default function QuotaMonitorWidget() {
  const [loading, setLoading] = useState(true)
  const [lastUpdated, setLastUpdated] = useState('')
  const [aiQuota, setAiQuota] = useState(() => getGeminiQuotaStatus(getSavedGeminiModel()))
  const [dbStats, setDbStats] = useState({
    pingMs: null,
    totalBytes: 0,
    settingsRows: 0,
    otherRows: 0,
    topCategories: [],
    error: '',
  })
  const [cloudStats, setCloudStats] = useState({
    fileCount: 0,
    totalBytes: 0,
    voiceSampleCount: 0,
  })
  const [gdriveStats, setGdriveStats] = useState({
    pingMs: null,
    rootName: 'sahai_cloud',
    fileCount: 0,
    folderCount: 0,
    totalBytes: 0,
    limitBytes: GDRIVE_FREE_BYTES,
    error: '',
  })

  const refreshAi = useCallback(() => {
    const model = getSavedGeminiModel()
    setAiQuota(getGeminiQuotaStatus(model))
  }, [])

  const scanAll = useCallback(async () => {
    setLoading(true)
    refreshAi()

    if (!supabase) {
      setDbStats((prev) => ({ ...prev, error: 'ยังไม่ได้เชื่อมต่อ Supabase' }))
      setLoading(false)
      return
    }

    const t0 = performance.now()
    try {
      const [settingsRes, profilesRes, classroomsRes, quizzesRes, sessionsRes] = await Promise.allSettled([
        supabase.from('system_settings').select('key, value'),
        supabase.from('profiles').select('id', { count: 'exact', head: true }),
        supabase.from('classrooms').select('id', { count: 'exact', head: true }),
        supabase.from('quizzes').select('id', { count: 'exact', head: true }),
        supabase.from('exam_sessions').select('id', { count: 'exact', head: true }),
      ])

      const pingMs = Math.max(1, Math.round(performance.now() - t0))

      let settingsBytes = 0
      let settingsRows = 0
      let cloudFileCount = 0
      let cloudBytes = 0
      let voiceSampleCount = 0
      let gdriveBridgeUrl = DEFAULT_GDRIVE_BRIDGE_URL
      const bucketBytes = {
        'ภาพพื้นหลัง & บอร์ด': 0,
        'คลังไฟล์ S-Cloud': 0,
        'ตู้เซฟ Mail Vault': 0,
        'ตั้งค่าระบบ / อื่นๆ': 0,
      }

      if (settingsRes.status === 'fulfilled' && Array.isArray(settingsRes.value?.data)) {
        const rows = settingsRes.value.data
        settingsRows = rows.length

        for (const row of rows) {
          const k = String(row.key || '')
          const b = estimateJsonBytes(row.value) + k.length + 64
          settingsBytes += b

          if (k.startsWith('user_wallpaper:')) {
            bucketBytes['ภาพพื้นหลัง & บอร์ด'] += b
          } else if (k.startsWith('scloud_files_')) {
            bucketBytes['คลังไฟล์ S-Cloud'] += b
            if (Array.isArray(row.value)) {
              for (const f of row.value) {
                // นับเฉพาะไฟล์ที่อัพขึ้น Cloudinary จริง (ไม่ใช่ external link)
                const isExternal = f?.storage === 'external' || f?.isExternal
                if (!isExternal) {
                  cloudFileCount += 1
                  cloudBytes += Number(f?.size) || 0
                }
              }
            }
          } else if (k.startsWith('mail_vault:')) {
            bucketBytes['ตู้เซฟ Mail Vault'] += b
          } else if (k === 's_cloud_visibility' && row.value && typeof row.value === 'object') {
            if (typeof row.value.gdriveBridgeUrl === 'string' && row.value.gdriveBridgeUrl.trim()) {
              gdriveBridgeUrl = row.value.gdriveBridgeUrl.trim()
            }
            bucketBytes['ตั้งค่าระบบ / อื่นๆ'] += b
          } else if (k === 'gemini_tts_voice_samples_v1' && row.value && typeof row.value === 'object') {
            voiceSampleCount = Object.keys(row.value).length
            bucketBytes['ตั้งค่าระบบ / อื่นๆ'] += b
          } else {
            bucketBytes['ตั้งค่าระบบ / อื่นๆ'] += b
          }
        }
      }

      const otherRows =
        (profilesRes.status === 'fulfilled' ? profilesRes.value?.count || 0 : 0) +
        (classroomsRes.status === 'fulfilled' ? classroomsRes.value?.count || 0 : 0) +
        (quizzesRes.status === 'fulfilled' ? quizzesRes.value?.count || 0 : 0) +
        (sessionsRes.status === 'fulfilled' ? sessionsRes.value?.count || 0 : 0)

      // ประมาณการขนาดตารางอื่น + overhead ของ Postgres (~3KB/row)
      const estimatedTotalDbBytes = settingsBytes + otherRows * 3072

      const topCategories = Object.entries(bucketBytes)
        .filter(([, bytes]) => bytes > 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)

      setDbStats({
        pingMs,
        totalBytes: estimatedTotalDbBytes,
        settingsRows,
        otherRows,
        topCategories,
        error: '',
      })

      setCloudStats({
        fileCount: cloudFileCount,
        totalBytes: cloudBytes,
        voiceSampleCount,
      })

      // 4. Scan Google Drive (Sahai Cloud Bridge)
      if (gdriveBridgeUrl) {
        const gt0 = performance.now()
        try {
          const gUrl =
            gdriveBridgeUrl +
            (gdriveBridgeUrl.includes('?') ? '&' : '?') +
            'action=list&_t=' +
            Date.now()
          const gRes = await fetch(gUrl, { method: 'GET', redirect: 'follow' })
          const gJson = await gRes.json()
          const gPing = Math.max(1, Math.round(performance.now() - gt0))
          if (gJson && gJson.ok) {
            const gFiles = Array.isArray(gJson.files) ? gJson.files : []
            const gFolders = Array.isArray(gJson.folders) ? gJson.folders : []
            const sumBytes = gFiles.reduce((acc, f) => acc + (Number(f?.size) || 0), 0)
            setGdriveStats({
              pingMs: gPing,
              rootName: gJson.rootName || 'sahai_cloud',
              fileCount: gFiles.length,
              folderCount: gFolders.length,
              totalBytes: Number(gJson.storageUsed) || sumBytes,
              limitBytes: Number(gJson.storageLimit) || GDRIVE_FREE_BYTES,
              error: '',
            })
          } else {
            setGdriveStats((prev) => ({
              ...prev,
              pingMs: gPing,
              error: gJson?.error || 'เชื่อมต่อ Google Drive ไม่สำเร็จ',
            }))
          }
        } catch {
          setGdriveStats((prev) => ({ ...prev, error: 'เชื่อมต่อ Google Drive ไม่สำเร็จ' }))
        }
      }

      setLastUpdated(
        new Date().toLocaleTimeString('th-TH', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      )
    } catch {
      setDbStats((prev) => ({ ...prev, error: 'ดึงข้อมูลจาก Supabase ไม่สำเร็จ' }))
    } finally {
      setLoading(false)
    }
  }, [refreshAi])

  useEffect(() => {
    scanAll()
    const onQuotaUpdate = () => refreshAi()
    window.addEventListener(GEMINI_QUOTA_EVENT, onQuotaUpdate)
    return () => window.removeEventListener(GEMINI_QUOTA_EVENT, onQuotaUpdate)
  }, [scanAll, refreshAi])

  // คำนวณ % การใช้งานแต่ละบริการ
  const aiUsedPct =
    aiQuota.rpd > 0
      ? Math.min(100, Math.round(((aiQuota.usedToday || 0) / aiQuota.rpd) * 100))
      : 0
  const aiBadge = getStatusBadge(aiUsedPct, aiQuota.status)

  const dbUsedPct = Math.min(100, (dbStats.totalBytes / SUPABASE_FREE_BYTES) * 100)
  const dbBadge = getStatusBadge(dbUsedPct)

  const cloudUsedPct = Math.min(100, (cloudStats.totalBytes / CLOUDINARY_FREE_BYTES) * 100)
  const cloudBadge = getStatusBadge(cloudUsedPct)

  const gdriveUsedPct = Math.min(
    100,
    (gdriveStats.totalBytes / Math.max(1, gdriveStats.limitBytes || GDRIVE_FREE_BYTES)) * 100,
  )
  const gdriveBadge = gdriveStats.error
    ? { text: 'เชื่อมต่อไม่ได้', cls: 'border-rose-400/50 bg-rose-500/20 text-rose-200' }
    : getStatusBadge(gdriveUsedPct)

  return (
    <div className="flex h-full w-full flex-col gap-2.5 overflow-hidden text-white select-none">
      {/* Header Bar */}
      <div className="flex shrink-0 items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-300">
          <Gauge className="h-3.5 w-3.5 text-emerald-300" />
          <span>อัปเดตล่าสุด: {lastUpdated || 'กำลังสแกน...'}</span>
        </div>
        <button
          type="button"
          onClick={scanAll}
          disabled={loading}
          className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-extrabold text-emerald-200 transition hover:bg-emerald-500/25 active:scale-95 disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          สแกนใหม่
        </button>
      </div>

      {/* Scrollable 3 Service Cards */}
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-0.5">
        {/* 1. Gemini AI Card */}
        <div className="rounded-2xl border border-white/12 bg-slate-950/60 p-3">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <div className="text-xs font-extrabold text-white">Gemini AI ({aiQuota.model})</div>
                <div className="text-[10px] text-slate-400">
                  นาทีนี้ {aiQuota.usedLastMinute || 0}/{aiQuota.rpm} ครั้ง • โทเคนวันนี้ {(aiQuota.tokensToday || 0).toLocaleString()}
                </div>
              </div>
            </div>
            <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${aiBadge.cls}`}>
              {aiBadge.text}
            </span>
          </div>

          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div
              style={{ width: `${Math.max(aiUsedPct, aiQuota.usedToday > 0 ? 3 : 0)}%` }}
              className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${getBarColor(aiUsedPct)}`}
            />
          </div>

          <div className="mt-1.5 flex items-center justify-between text-[11px]">
            <span className="font-mono font-bold text-slate-200">
              ใช้ไป {(aiQuota.usedToday || 0).toLocaleString()} / {(aiQuota.rpd || 1000).toLocaleString()} ครั้ง ({aiUsedPct}%)
            </span>
            <a
              href="https://aistudio.google.com/usage"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-300 hover:underline"
            >
              AI Studio <ExternalLink className="h-2.5 w-2.5" />
            </a>
          </div>
        </div>

        {/* 2. Supabase Card */}
        <div className="rounded-2xl border border-white/12 bg-slate-950/60 p-3">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
                <Database className="h-4 w-4" />
              </span>
              <div>
                <div className="text-xs font-extrabold text-white">Supabase Database</div>
                <div className="text-[10px] text-slate-400">
                  {dbStats.error
                    ? dbStats.error
                    : `Ping ${dbStats.pingMs ?? '-'} ms • ${dbStats.settingsRows + dbStats.otherRows} รายการ`}
                </div>
              </div>
            </div>
            <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${dbBadge.cls}`}>
              {dbBadge.text}
            </span>
          </div>

          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div
              style={{ width: `${Math.max(dbUsedPct, dbStats.totalBytes > 0 ? 2 : 0)}%` }}
              className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${getBarColor(dbUsedPct)}`}
            />
          </div>

          <div className="mt-1.5 flex items-center justify-between text-[11px]">
            <span className="font-mono font-bold text-slate-200">
              {formatBytes(dbStats.totalBytes)} / 500 MB ({dbUsedPct.toFixed(2)}%)
            </span>
            <a
              href="https://supabase.com/dashboard/project/pvamvqzpyeimrypwiepn/settings/billing/usage"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-300 hover:underline"
            >
              Supabase <ExternalLink className="h-2.5 w-2.5" />
            </a>
          </div>

          {dbStats.topCategories.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1 border-t border-white/8 pt-2">
              {dbStats.topCategories.map(([name, bytes]) => (
                <span
                  key={name}
                  className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold text-slate-300"
                >
                  {name}: <strong className="text-emerald-200">{formatBytes(bytes)}</strong>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* 3. Cloudinary Card */}
        <div className="rounded-2xl border border-white/12 bg-slate-950/60 p-3">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-sky-500/20 text-sky-300">
                <Cloud className="h-4 w-4" />
              </span>
              <div>
                <div className="text-xs font-extrabold text-white">Cloudinary ({CLOUDINARY_CONFIG.cloudName})</div>
                <div className="text-[10px] text-slate-400">
                  S-Cloud {cloudStats.fileCount} ไฟล์{cloudStats.voiceSampleCount > 0 ? ` • เสียงตัวอย่าง ${cloudStats.voiceSampleCount}` : ''}
                </div>
              </div>
            </div>
            <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${cloudBadge.cls}`}>
              {cloudBadge.text}
            </span>
          </div>

          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div
              style={{ width: `${Math.max(cloudUsedPct, cloudStats.totalBytes > 0 ? 2 : 0)}%` }}
              className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${getBarColor(cloudUsedPct)}`}
            />
          </div>

          <div className="mt-1.5 flex items-center justify-between text-[11px]">
            <span className="font-mono font-bold text-slate-200">
              {formatBytes(cloudStats.totalBytes)} / 25 GB ({cloudUsedPct.toFixed(2)}%)
            </span>
            <a
              href="https://console.cloudinary.com/console/usage"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-300 hover:underline"
            >
              Cloudinary <ExternalLink className="h-2.5 w-2.5" />
            </a>
          </div>
        </div>

        {/* 4. Google Drive Card */}
        <div className="rounded-2xl border border-white/12 bg-slate-950/60 p-3">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-white/10">
                <svg viewBox="0 0 87.3 78" className="h-4 w-4" aria-hidden="true">
                  <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da" />
                  <path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0 -1.2 4.5h27.5z" fill="#00ac47" />
                  <path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z" fill="#ea4335" />
                  <path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d" />
                  <path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc" />
                  <path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00" />
                </svg>
              </span>
              <div>
                <div className="text-xs font-extrabold text-white">Google Drive ({gdriveStats.rootName})</div>
                <div className="text-[10px] text-slate-400">
                  {gdriveStats.error
                    ? gdriveStats.error
                    : `Ping ${gdriveStats.pingMs ?? '-'} ms • ${gdriveStats.folderCount} โฟลเดอร์ • ${gdriveStats.fileCount} ไฟล์`}
                </div>
              </div>
            </div>
            <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${gdriveBadge.cls}`}>
              {gdriveBadge.text}
            </span>
          </div>

          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div
              style={{ width: `${Math.max(gdriveUsedPct, gdriveStats.totalBytes > 0 ? 2 : 0)}%` }}
              className={`h-full rounded-full bg-gradient-to-r transition-all duration-500 ${getBarColor(gdriveUsedPct)}`}
            />
          </div>

          <div className="mt-1.5 flex items-center justify-between text-[11px]">
            <span className="font-mono font-bold text-slate-200">
              {formatBytes(gdriveStats.totalBytes)} / {formatBytes(gdriveStats.limitBytes)} ({gdriveUsedPct.toFixed(2)}%)
            </span>
            <a
              href="https://drive.google.com/drive/quota"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-300 hover:underline"
            >
              Google Drive <ExternalLink className="h-2.5 w-2.5" />
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}
