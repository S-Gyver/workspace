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
      </div>
    </div>
  )
}
