import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Bot,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Radio,
  Send,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import {
  GEMINI_QUOTA_EVENT,
  chatWithSlideGemini,
  getGeminiQuotaStatus,
  getSavedGeminiKey,
  getSavedGeminiModel,
  loadUserGeminiConfigAsync,
  preloadThaiSpeechWithGemini,
  synthesizeThaiSpeechWithGemini,
} from '../../lib/geminiRiddle'

const WAKE_WORD_REGEX =
  /(?:(?:สวัสดี|หวัดดี|ดี|เฮ้|เรียก|คุณ)?\s*(?:แว่น|แวน|วัน|ว่าน|หวาน|แว้น|บ้าน|หว่าน|เว่น|เวน|เว้ย)\s*(?:ใหญ่|ไหย่|ไหญ่|ใย่)|wan\s*yai|wanyai)/i

const DISMISS_WORD_REGEX =
  /(?:(?:บ๊าย\s*บาย|บาย\s*บาย|บ้าย\s*บาย|bye\s*bye)\s*(?:แว่น|แวน|วัน|ว่าน|หวาน|แว้น|บ้าน|หว่าน|เว่น|เวน|เว้ย)\s*(?:ใหญ่|ไหย่|ไหญ่|ใย่)|(?:บ๊าย\s*บาย|บาย\s*บาย|bye\s*bye)\s*(?:wan\s*yai|wanyai))/i

export const DEFAULT_VOICE_SLIDE_SETTINGS = {
  enabled: true,
  playChime: true,
  allowGotoPage: true,
  nextKeywords: 'สไลด์ต่อไป, สไลด์ถัดไป, หน้าต่อไป, หน้าถัดไป, เลื่อนสไลด์, next slide',
  prevKeywords: 'สไลด์ก่อนหน้า, หน้าก่อนหน้า, สไลด์ก่อน, ย้อนกลับสไลด์, กลับไปหน้าก่อน, prev slide',
  gotoKeywords: 'หน้าที่, หน้า, สไลด์ที่, สไลด์, ไปหน้าที่, ไปหน้า, เปิดหน้า, slide, page',
}

const THAI_NUM_WORDS =
  'ยี่สิบ|สิบเก้า|สิบแปด|สิบเจ็ด|สิบหก|สิบห้า|สิบสี่|สิบสาม|สิบสอง|สิบเอ็ด|สิบ|เก้า|แปด|เจ็ด|หก|ห้า|สี่|สาม|สอง|หนึ่ง'

const SLIDE_GOTO_REGEX = new RegExp(
  `(?:(?:ไป|เปิด|เลื่อนไป|ข้ามไป|กลับไป)\\s*)?(?:ที่\\s*)?(?:สไลด์|หน้า|slide|page)(?:\\s*ที่)?\\s*(\\d+|[๐-๙]+|${THAI_NUM_WORDS})`,
  'i'
)

const THAI_NUM_MAP = {
  หนึ่ง: 1,
  สอง: 2,
  สาม: 3,
  สี่: 4,
  ห้า: 5,
  หก: 6,
  เจ็ด: 7,
  แปด: 8,
  เก้า: 9,
  สิบ: 10,
  สิบเอ็ด: 11,
  สิบสอง: 12,
  สิบสาม: 13,
  สิบสี่: 14,
  สิบห้า: 15,
  สิบหก: 16,
  สิบเจ็ด: 17,
  สิบแปด: 18,
  สิบเก้า: 19,
  ยี่สิบ: 20,
}

function parseSpokenPageNumber(rawNum) {
  if (!rawNum) return NaN
  const normalizedThaiDigits = String(rawNum).replace(/[๐-๙]/g, (ch) =>
    String('๐๑๒๓๔๕๖๗๘๙'.indexOf(ch))
  )
  return THAI_NUM_MAP[normalizedThaiDigits] || Number.parseInt(normalizedThaiDigits, 10)
}

function splitKeywordList(raw) {
  return String(raw || '')
    .split(/[,،、\n]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
}

function parseSlideVoiceCommand(text, settings = DEFAULT_VOICE_SLIDE_SETTINGS) {
  if (!settings?.enabled) return null
  const clean = String(text || '').trim()
  if (!clean) return null
  const lower = clean.toLowerCase()

  if (settings.allowGotoPage !== false) {
    const customGotoList = splitKeywordList(
      settings.gotoKeywords ?? DEFAULT_VOICE_SLIDE_SETTINGS.gotoKeywords
    ).sort((a, b) => b.length - a.length)
    let gotoMatch = null
    if (customGotoList.length > 0) {
      const escapedPrefixes = customGotoList
        .map((kw) => kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('|')
      const dynamicRe = new RegExp(
        `(?:${escapedPrefixes})\\s*(\\d+|[๐-๙]+|${THAI_NUM_WORDS})`,
        'i'
      )
      gotoMatch = clean.match(dynamicRe)
    }
    if (!gotoMatch) {
      gotoMatch = clean.match(SLIDE_GOTO_REGEX)
    }
    if (gotoMatch) {
      const num = parseSpokenPageNumber(gotoMatch[1])
      if (Number.isInteger(num) && num >= 1) {
        return { action: 'goto', pageNum: num }
      }
    }
  }

  const nextList = splitKeywordList(settings.nextKeywords)
  if (nextList.some((kw) => lower.includes(kw))) {
    return { action: 'next', pageNum: null }
  }

  const prevList = splitKeywordList(settings.prevKeywords)
  if (prevList.some((kw) => lower.includes(kw))) {
    return { action: 'prev', pageNum: null }
  }

  return null
}

const ASSISTANT_GREETING = 'ว่าไงครับลูกพี่ สงสัยตรงไหนครับ'
const ASSISTANT_GOODBYE = 'ครับผมลูกพี่ บ๊ายบายครับ'

const QUICK_PROMPTS = [
  'สรุปสไลด์นี้สั้นๆ',
  'อธิบายให้เข้าใจง่าย',
  'ออกคำถามถามนักเรียน 3 ข้อ',
]

function extractTextFromHtml(html) {
  if (!html) return ''
  try {
    const parser = new DOMParser()
    const doc = parser.parseFromString(html, 'text/html')
    doc.querySelectorAll('script, style, noscript, svg').forEach((el) => el.remove())
    const text = (doc.body?.innerText || doc.body?.textContent || '')
      .replace(/\s+/g, ' ')
      .trim()
    return text.slice(0, 6000)
  } catch {
    return ''
  }
}

function stripMarkdownForSpeech(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    // ลบวงเล็บที่มีแต่ภาษาอังกฤษ เช่น (Website), (Web Application) เพื่อไม่ให้ TTS เปลี่ยนเป็นสำเนียงฝรั่ง
    .replace(/\([A-Za-z0-9\s/.,_-]+\)/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-•*]\s+/gm, '')
    .replace(/\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function splitThaiSpeechChunks(text, maxLen = 150) {
  const clean = stripMarkdownForSpeech(text)
  if (!clean) return []
  const chunks = []
  let remaining = clean
  while (remaining.length > maxLen) {
    let cut = remaining.lastIndexOf(' ', maxLen)
    if (cut < Math.floor(maxLen * 0.45)) cut = maxLen
    chunks.push(remaining.slice(0, cut).trim())
    remaining = remaining.slice(cut).trim()
  }
  if (remaining) chunks.push(remaining)
  return chunks
}

function pickBestMaleThaiVoice(voices) {
  if (!Array.isArray(voices) || voices.length === 0) return null
  const thaiVoices = voices.filter((v) => {
    const lang = String(v.lang || '').toLowerCase()
    const name = String(v.name || '').toLowerCase()
    return lang.startsWith('th') || name.includes('thai') || name.includes('ไทย')
  })
  if (thaiVoices.length === 0) return null
  // ให้ความสำคัญกับเสียงผู้ชาย (Niwat / Male) ก่อนเป็นอันดับแรก
  return (
    thaiVoices.find((v) => /niwat|male|ชาย/i.test(v.name)) ||
    thaiVoices.find((v) => /google/i.test(v.name)) ||
    thaiVoices[0]
  )
}

function isLikelySelfEcho(heardText, lastSpoken) {
  const h = String(heardText || '').replace(/\s+/g, '')
  if (!h) return false
  if (h.includes('ว่าไงครับลูกพี่') || h.includes('สงสัยตรงไหน') || h.includes('ครับผมลูกพี่')) {
    return true
  }
  const s = String(lastSpoken || '').replace(/\s+/g, '')
  if (!s || h.length < 6) return false
  // ตรวจจับหากเสียงที่ไมค์ได้ยินมีท่อนที่ซ้ำกับประโยคที่แว่นใหญ่เพิ่งพูดไป
  let matchedChars = 0
  const step = 4
  let totalChecks = 0
  for (let i = 0; i <= h.length - step; i += step) {
    totalChecks += 1
    if (s.includes(h.slice(i, i + step))) matchedChars += 1
  }
  return totalChecks > 0 && matchedChars / totalChecks >= 0.4
}

function playWakeChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime
      ;[523.25, 783.99].forEach((freq, idx) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(freq, now + idx * 0.1)
        gain.gain.setValueAtTime(0.001, now + idx * 0.1)
        gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.1 + 0.02)
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.1 + 0.18)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(now + idx * 0.1)
        osc.stop(now + idx * 0.1 + 0.2)
      })
  } catch {
    // ignore audio errors
  }
}

export default function SlideAiChatPanel({
  showChatPanel = false,
  onOpenChatPanel,
  onClose,
  onVoiceSlideCommand,
  voiceSlideSettings = DEFAULT_VOICE_SLIDE_SETTINGS,
  currentUser,
  activeDeck,
  activeSlide,
  presentIdx,
  remoteHtmlCache = {},
  onToast,
}) {
  const [apiKey, setApiKey] = useState(() => getSavedGeminiKey())
  const [model, setModel] = useState(() => getSavedGeminiModel())
  const [quotaInfo, setQuotaInfo] = useState(() => getGeminiQuotaStatus(getSavedGeminiModel()))
  const [scope, setScope] = useState('slide') // 'slide' | 'deck'
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)

  // Floating Widget state (bottom-right popup when chat drawer is closed)
  const [widgetExpanded, setWidgetExpanded] = useState(false)
  const [widgetBubble, setWidgetBubble] = useState('') // ข้อความล่าสุดของสมหมายบน widget
  const [widgetQuestion, setWidgetQuestion] = useState('') // คำถามล่าสุดของลูกพี่บน widget

  // Voice states — ใช้เสียงไทยเบราว์เซอร์ (ฟรีไม่จำกัด) เป็นค่าเริ่มต้น และสลับเป็นเสียง Gemini TTS (10 ครั้ง/วัน) ได้
  const [autoSpeak, setAutoSpeak] = useState(true)
  const [voiceEngine, setVoiceEngine] = useState('auto') // 'auto' (ฟรีไม่จำกัด) | 'gemini' (10 ครั้ง/วัน)
  const [thaiVoice, setThaiVoice] = useState(null)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [loadingAudio, setLoadingAudio] = useState(false)
  const [wakeMode, setWakeMode] = useState(true)
  const [wakeArmed, setWakeArmed] = useState(false)
  const [isListening, setIsListening] = useState(false)
  const [micBlocked, setMicBlocked] = useState(false)
  const [liveTranscript, setLiveTranscript] = useState('')
  const [lastHeardDebug, setLastHeardDebug] = useState('')

  const recognitionRef = useRef(null)
  const restartTimerRef = useRef(null)
  const watchdogTimerRef = useRef(null)
  const lastActivityRef = useRef(Date.now())
  const wakeGreetTimerRef = useRef(null)
  const questionSilenceTimerRef = useRef(null)
  const armedFinalBufferRef = useRef('')
  const armedLatestBufferRef = useRef('')
  const lastWakeTriggerRef = useRef(0)
  const lastSlideCmdRef = useRef(0)
  const slideCmdHandlerRef = useRef(onVoiceSlideCommand)
  const voiceSlideSettingsRef = useRef(voiceSlideSettings)
  const muteMicUntilRef = useRef(0)
  const lastSpokenTextRef = useRef('')
  const micPausedForSpeechRef = useRef(false)
  const spawnRecRef = useRef(null)
  const audioRef = useRef(null)
  const audioBlobUrlRef = useRef('')
  const speechTokenRef = useRef(0)
  const wakeModeRef = useRef(true)
  const wakeArmedRef = useRef(false)
  const isSpeakingRef = useRef(false)
  const sendingRef = useRef(false)
  const messagesEndRef = useRef(null)
  const sendMessageRef = useRef(null)
  const speakTextRef = useRef(null)
  const wakeTimeoutRef = useRef(null)

  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition)
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window

  useEffect(() => {
    slideCmdHandlerRef.current = onVoiceSlideCommand
  }, [onVoiceSlideCommand])

  useEffect(() => {
    voiceSlideSettingsRef.current = voiceSlideSettings
  }, [voiceSlideSettings])

  useEffect(() => {
    wakeModeRef.current = wakeMode
  }, [wakeMode])

  useEffect(() => {
    wakeArmedRef.current = wakeArmed
  }, [wakeArmed])

  useEffect(() => {
    isSpeakingRef.current = isSpeaking
  }, [isSpeaking])

  useEffect(() => {
    sendingRef.current = sending
  }, [sending])

  // Load saved Gemini key/model from Supabase config
  useEffect(() => {
    let active = true
    loadUserGeminiConfigAsync(currentUser?.id || 'guest').then((cfg) => {
      if (!active || !cfg) return
      if (cfg.apiKey) setApiKey(cfg.apiKey)
      if (cfg.model) setModel(cfg.model)
    })
    return () => {
      active = false
    }
  }, [currentUser?.id])

  // Sync quota bar live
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

  // Load browser male Thai voice (handles async voiceschanged in Chrome/Edge)
  useEffect(() => {
    if (!ttsSupported) return
    const loadVoices = () => {
      const voices = window.speechSynthesis.getVoices()
      setThaiVoice(pickBestMaleThaiVoice(voices))
    }
    loadVoices()
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices)
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices)
    }
  }, [ttsSupported])

  // Auto-scroll chat drawer
  useEffect(() => {
    if (showChatPanel) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages, sending, showChatPanel])

  const buildSlideText = (sl, idx) => {
    if (!sl) return ''
    const header = `สไลด์หน้า ${idx + 1}: ${sl.title || '(ไม่มีชื่อ)'}`
    if (sl.kind === 'html') {
      const html = sl.htmlContent || remoteHtmlCache[sl.id] || ''
      const extracted = extractTextFromHtml(html)
      return extracted ? `${header}\n${extracted}` : `${header} (สไลด์ HTML)`
    }
    if (sl.kind === 'image') return `${header} (สไลด์รูปภาพ)`
    if (sl.kind === 'embed') return `${header} (ลิงก์ฝัง: ${sl.rawUrl || sl.url || ''})`
    if (sl.kind === 'file') return `${header} (ไฟล์แนบ: ${sl.filename || ''})`
    return sl.body ? `${header}\n${sl.body}` : header
  }

  const slideContext = useMemo(() => {
    if (!activeDeck) return ''
    if (scope === 'deck') {
      const all = (activeDeck.slides || [])
        .map((sl, i) => buildSlideText(sl, i))
        .filter(Boolean)
        .join('\n\n---\n\n')
      return all.slice(0, 14000)
    }
    return buildSlideText(activeSlide, presentIdx)
  }, [activeDeck, activeSlide, presentIdx, scope, remoteHtmlCache])

  const pauseMicForSpeech = () => {
    micPausedForSpeechRef.current = true
    if (restartTimerRef.current) clearTimeout(restartTimerRef.current)
    try {
      recognitionRef.current?.abort?.()
    } catch {
      // ignore
    }
    recognitionRef.current = null
  }

  const resumeMicAfterSpeech = (afterDone) => {
    muteMicUntilRef.current = Date.now() + 650
    setTimeout(() => {
      micPausedForSpeechRef.current = false
      if (wakeModeRef.current && !isSpeakingRef.current && !loadingAudio) {
        spawnRecRef.current?.()
      }
      afterDone?.()
    }, 650)
  }

  const stopSpeaking = () => {
    speechTokenRef.current += 1
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current = null
    }
    if (ttsSupported) {
      window.speechSynthesis.cancel()
    }
    setLoadingAudio(false)
    setIsSpeaking(false)
    isSpeakingRef.current = false
    if (micPausedForSpeechRef.current) {
      micPausedForSpeechRef.current = false
      if (wakeModeRef.current) {
        setTimeout(() => spawnRecRef.current?.(), 300)
      }
    }
  }

  const speakWithBrowserThai = (cleanText, voice, token, onDone) => {
    // ถ้าเบราว์เซอร์ไม่มีเสียงภาษาไทยเลย อย่าฝืนใช้เสียงฝรั่งอ่านภาษาไทย
    if (!ttsSupported || !voice) {
      onDone?.()
      return false
    }
    const chunks = splitThaiSpeechChunks(cleanText, 150)
    if (chunks.length === 0) {
      onDone?.()
      return false
    }
    window.speechSynthesis.cancel()

    // ปิดไมค์ชั่วคราวขณะพูด 100% เพื่อไม่ให้เสียงจากลำโพงย้อนเข้าไมค์
    pauseMicForSpeech()
    setIsSpeaking(true)
    isSpeakingRef.current = true

    const isMaleVoice = voice && /niwat|male|ชาย/i.test(voice.name)

    const speakChunkAt = (idx) => {
      if (speechTokenRef.current !== token) return
      if (idx >= chunks.length) {
        setIsSpeaking(false)
        isSpeakingRef.current = false
        resumeMicAfterSpeech(onDone)
        return
      }
      const utter = new SpeechSynthesisUtterance(chunks[idx])
      utter.lang = 'th-TH'
      utter.rate = 1.05
      utter.pitch = isMaleVoice ? 1.0 : 0.85
      if (voice) utter.voice = voice

      let finished = false
      const finishChunk = () => {
        if (finished) return
        finished = true
        clearTimeout(safetyTimer)
        speakChunkAt(idx + 1)
      }
      // ป้องกันบั๊ก Chrome/Edge ที่บางครั้ง utter.onend ไม่ยอมทำงาน
      const safetyTimer = setTimeout(finishChunk, Math.max(3000, chunks[idx].length * 115))

      utter.onend = finishChunk
      utter.onerror = () => {
        clearTimeout(safetyTimer)
        if (speechTokenRef.current === token) {
          setIsSpeaking(false)
          isSpeakingRef.current = false
          resumeMicAfterSpeech(onDone)
        }
      }
      window.speechSynthesis.speak(utter)
    }

    speakChunkAt(0)
    return true
  }

  const speakText = async (rawText, { onDone } = {}) => {
    const clean = stripMarkdownForSpeech(rawText)
    if (!clean) {
      onDone?.()
      return
    }
    stopSpeaking()
    lastSpokenTextRef.current = clean
    const token = speechTokenRef.current

    const currentVoice =
      thaiVoice || (ttsSupported ? pickBestMaleThaiVoice(window.speechSynthesis.getVoices()) : null)
    // ใช้ Gemini TTS เฉพาะเมื่อผู้ใช้เลือกโหมด Gemini เอง (เพราะ Free Tier จำกัดแค่ 10 ครั้ง/วัน)
    const shouldUseGeminiTts = voiceEngine === 'gemini' && Boolean(apiKey)

    if (shouldUseGeminiTts) {
      setLoadingAudio(true)
      try {
        const audioUrl = await synthesizeThaiSpeechWithGemini({
          apiKey,
          text: clean,
          voiceName: 'Puck',
        })
        if (speechTokenRef.current !== token || !audioUrl) return
        const audio = new Audio(audioUrl)
        audioRef.current = audio
        audio.onplay = () => {
          pauseMicForSpeech()
          setLoadingAudio(false)
          setIsSpeaking(true)
          isSpeakingRef.current = true
        }
        audio.onended = () => {
          setIsSpeaking(false)
          isSpeakingRef.current = false
          resumeMicAfterSpeech(onDone)
        }
        audio.onerror = () => {
          setLoadingAudio(false)
          setIsSpeaking(false)
          isSpeakingRef.current = false
          resumeMicAfterSpeech(onDone)
        }
        await audio.play()
        return
      } catch (err) {
        setLoadingAudio(false)
        if (speechTokenRef.current !== token) return
        const msg = String(err?.message || '')
        if (msg.includes('quota') || msg.includes('429') || msg.includes('limit')) {
          setVoiceEngine('auto')
          onToast?.('โควตาเสียง Gemini ครบ 10 ครั้ง/วันแล้ว สลับไปใช้เสียงไทยเบราว์เซอร์ (ฟรี) แทนครับ')
        } else {
          onToast?.('เล่นเสียง AI ไม่สำเร็จ สลับไปใช้เสียงเบราว์เซอร์แทนครับ')
        }
      }
    }

    if (!currentVoice) {
      onToast?.('ไม่พบเสียงภาษาไทยในเบราว์เซอร์นี้ (แนะนำเปิดบน Edge จะมีเสียงชายไทย Niwat ฟรีไม่จำกัด)')
      onDone?.()
      return
    }
    speakWithBrowserThai(clean, currentVoice, token, onDone)
  }

  speakTextRef.current = speakText

  const armForQuestion = () => {
    setWakeArmed(true)
    wakeArmedRef.current = true
    armedFinalBufferRef.current = ''
    armedLatestBufferRef.current = ''
    if (wakeTimeoutRef.current) clearTimeout(wakeTimeoutRef.current)
    if (questionSilenceTimerRef.current) clearTimeout(questionSilenceTimerRef.current)
    // ถ้าเงียบเลยไม่พูดอะไรเกิน 20 วินาที ให้กลับไปโหมดรอคำเรียก "สวัสดีแว่นใหญ่"
    wakeTimeoutRef.current = setTimeout(() => {
      const pending = armedLatestBufferRef.current.replace(WAKE_WORD_REGEX, '').trim()
      setWakeArmed(false)
      wakeArmedRef.current = false
      armedFinalBufferRef.current = ''
      armedLatestBufferRef.current = ''
      setLiveTranscript('')
      if (pending) {
        sendMessageRef.current?.(pending, { fromVoice: true })
      }
    }, 20000)
  }

  const handleSendMessage = async (customText, { fromVoice = false } = {}) => {
    const text = String(customText ?? input).trim()
    if (!text || sendingRef.current) return
    if (!apiKey) {
      const msg = 'ยังไม่ได้ใส่ Google AI Studio API Key ครับลูกพี่ (ไปใส่ได้ที่หน้า คำถามกวนๆ AI)'
      setWidgetExpanded(true)
      setWidgetBubble(msg)
      onToast?.(msg)
      return
    }

    if (wakeTimeoutRef.current) clearTimeout(wakeTimeoutRef.current)
    if (questionSilenceTimerRef.current) clearTimeout(questionSilenceTimerRef.current)
    armedFinalBufferRef.current = ''
    armedLatestBufferRef.current = ''
    setWakeArmed(false)
    wakeArmedRef.current = false
    stopSpeaking()
    if (customText === undefined) setInput('')
    setLiveTranscript('')
    setWidgetExpanded(true)
    setWidgetQuestion(text)
    setWidgetBubble('')

    const nextHistory = [...messages, { id: `u-${Date.now()}`, role: 'user', text }]
    setMessages(nextHistory)
    setSending(true)

    try {
      const imageDataUrl =
        scope === 'slide' &&
          activeSlide?.kind === 'image' &&
          String(activeSlide.url || '').startsWith('data:image/')
          ? activeSlide.url
          : ''

      const reply = await chatWithSlideGemini({
        apiKey,
        model,
        deckTitle: activeDeck?.title || '',
        slideContext,
        history: messages,
        userMessage: text,
        imageDataUrl,
      })

      setMessages((prev) => [...prev, { id: `m-${Date.now()}`, role: 'model', text: reply }])
      setWidgetBubble(reply)
      if (autoSpeak || fromVoice) {
        speakTextRef.current?.(reply, {
          onDone: () => {
            // ถามต่อเนื่องได้ทันที (คำถามที่ 2, 3...) ไม่ต้องพูด "สวัสดีแว่นใหญ่" ซ้ำทุกข้อ (เงียบ 20 วิจะกลับไปพักเอง)
            if (fromVoice && wakeModeRef.current) {
              armForQuestion()
            }
          },
        })
      } else if (fromVoice && wakeModeRef.current) {
        armForQuestion()
      }
    } catch (err) {
      const errMsg = err?.message || 'ไม่สามารถติดต่อ AI ได้ครับลูกพี่'
      setMessages((prev) => [...prev, { id: `e-${Date.now()}`, role: 'error', text: errMsg }])
      setWidgetBubble(errMsg)
    } finally {
      setSending(false)
    }
  }

  sendMessageRef.current = handleSendMessage

  const stopRecognition = () => {
    wakeModeRef.current = false
    setWakeMode(false)
    setWakeArmed(false)
    wakeArmedRef.current = false
    setIsListening(false)
    setLiveTranscript('')
    if (wakeTimeoutRef.current) clearTimeout(wakeTimeoutRef.current)
    if (questionSilenceTimerRef.current) clearTimeout(questionSilenceTimerRef.current)
    if (restartTimerRef.current) clearTimeout(restartTimerRef.current)
    if (watchdogTimerRef.current) clearInterval(watchdogTimerRef.current)
    if (wakeGreetTimerRef.current) {
      clearTimeout(wakeGreetTimerRef.current)
      wakeGreetTimerRef.current = null
    }
    armedFinalBufferRef.current = ''
    armedLatestBufferRef.current = ''
    try {
      recognitionRef.current?.abort?.()
      recognitionRef.current?.stop?.()
    } catch {
      // ignore
    }
    recognitionRef.current = null
  }

  const triggerDismissAssistant = () => {
    const now = Date.now()
    if (now - lastWakeTriggerRef.current < 2000 && !wakeArmedRef.current && !widgetExpanded && !showChatPanel) return
    lastWakeTriggerRef.current = now

    if (wakeTimeoutRef.current) clearTimeout(wakeTimeoutRef.current)
    if (questionSilenceTimerRef.current) clearTimeout(questionSilenceTimerRef.current)
    if (wakeGreetTimerRef.current) {
      clearTimeout(wakeGreetTimerRef.current)
      wakeGreetTimerRef.current = null
    }
    setWakeArmed(false)
    wakeArmedRef.current = false
    armedFinalBufferRef.current = ''
    armedLatestBufferRef.current = ''
    setLiveTranscript('')
    setWidgetBubble(ASSISTANT_GOODBYE)

    speakTextRef.current?.(ASSISTANT_GOODBYE, {
      onDone: () => {
        setWidgetExpanded(false)
        onClose?.()
      },
    })
  }

  const triggerWakeGreeting = () => {
    const now = Date.now()
    if (now - lastWakeTriggerRef.current < 2500) return
    lastWakeTriggerRef.current = now
    if (wakeGreetTimerRef.current) {
      clearTimeout(wakeGreetTimerRef.current)
      wakeGreetTimerRef.current = null
    }

    playWakeChime()
    setWidgetExpanded(true)
    setWidgetQuestion('')
    setWidgetBubble(ASSISTANT_GREETING)
    setLiveTranscript('')
    // เปิดโหมดรับคำถามทันที (ไม่ต้องรอ onDone เพื่อไม่ให้พลาดคำถามถ้าลูกพี่พูดต่อไว)
    armForQuestion()
    speakTextRef.current?.(ASSISTANT_GREETING)
  }

  // Always-on "สวัสดีแว่นใหญ่" wake-word listener (สร้าง instance ใหม่ทุกรอบที่รีสตาร์ตเพื่อไม่ให้ Chrome ค้าง)
  const startWakeListener = ({ silent = false } = {}) => {
    if (!speechSupported) {
      if (!silent) onToast?.('เบราว์เซอร์นี้ไม่รองรับการสั่งงานด้วยเสียง (แนะนำ Chrome / Edge)')
      return
    }
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition

    const spawnRecognition = () => {
      if (!wakeModeRef.current || micPausedForSpeechRef.current) return
      try {
        recognitionRef.current?.abort?.()
      } catch {
        // ignore
      }

      const rec = new SpeechRec()
      rec.lang = 'th-TH'
      rec.continuous = true
      rec.interimResults = true
      rec.maxAlternatives = 3
      recognitionRef.current = rec

      rec.onstart = () => {
        setIsListening(true)
        setMicBlocked(false)
        lastActivityRef.current = Date.now()
      }

      rec.onresult = (event) => {
        lastActivityRef.current = Date.now()
        if (isSpeakingRef.current || sendingRef.current || Date.now() < muteMicUntilRef.current) return

        let latestFinal = ''
        let latestInterim = ''
        const currentAlts = []

        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const res = event.results[i]
          const primary = res[0]?.transcript || ''
          if (res.isFinal) latestFinal += primary
          else latestInterim += primary
          for (let a = 0; a < res.length; a += 1) {
            if (res[a]?.transcript) currentAlts.push(res[a].transcript)
          }
        }

        const activeText = (latestFinal || latestInterim).trim()
        if (!activeText) return
        setLastHeardDebug(activeText)

        // ตรวจจับคำสั่งปิด "บ๊ายบายแว่นใหญ่" ก่อนเสมอ (ทั้งตอนกำลังฟังคำถามและตอนเปิดหน้าต่างอยู่)
        const dismissMatched =
          currentAlts.some((t) => DISMISS_WORD_REGEX.test(t)) || DISMISS_WORD_REGEX.test(activeText)
        if (dismissMatched) {
          triggerDismissAssistant()
          return
        }

        // ตรวจจับคำสั่งเลื่อนสไลด์ด้วยเสียงตามค่าที่ตั้งไว้ — 0 โควตา AI!
        const curSlideSettings = voiceSlideSettingsRef.current || DEFAULT_VOICE_SLIDE_SETTINGS
        const slideCmd =
          currentAlts.map((t) => parseSlideVoiceCommand(t, curSlideSettings)).find(Boolean) ||
          parseSlideVoiceCommand(activeText, curSlideSettings)
        if (slideCmd) {
          const now = Date.now()
          if (now - lastSlideCmdRef.current >= 1600) {
            lastSlideCmdRef.current = now
            if (questionSilenceTimerRef.current) clearTimeout(questionSilenceTimerRef.current)
            armedFinalBufferRef.current = ''
            armedLatestBufferRef.current = ''
            setLiveTranscript('')
            if (curSlideSettings.playChime !== false) playWakeChime()
            slideCmdHandlerRef.current?.(slideCmd.action, slideCmd.pageNum)
          }
          return
        }

        // ถ้ารับคำเรียก "สวัสดีแว่นใหญ่" แล้ว เก็บเสียงทั้งหมดไว้แล้วรอเงียบ 3 วินาทีค่อยส่งถามทั้งประโยค!
        if (wakeArmedRef.current) {
          if (isLikelySelfEcho(activeText, lastSpokenTextRef.current)) return

          if (latestFinal.trim()) {
            const cleanPiece = latestFinal.trim()
            armedFinalBufferRef.current = armedFinalBufferRef.current
              ? `${armedFinalBufferRef.current} ${cleanPiece}`
              : cleanPiece
          }

          const combinedQuestion = [armedFinalBufferRef.current, latestInterim.trim()]
            .filter(Boolean)
            .join(' ')
            .replace(WAKE_WORD_REGEX, '')
            .trim()

          if (!combinedQuestion) return
          armedLatestBufferRef.current = combinedQuestion
          setLiveTranscript(combinedQuestion)

          // รีเซ็ตเวลานับถอยหลัง 3 วินาทีทุกครั้งที่มีเสียงพูดใหม่ — พอเงียบครบ 3 วินาทีส่งคำถามให้ AI ทันที
          if (questionSilenceTimerRef.current) clearTimeout(questionSilenceTimerRef.current)
          if (wakeTimeoutRef.current) clearTimeout(wakeTimeoutRef.current)
          questionSilenceTimerRef.current = setTimeout(() => {
            const finalQuestion = armedLatestBufferRef.current.replace(WAKE_WORD_REGEX, '').trim()
            setWakeArmed(false)
            wakeArmedRef.current = false
            armedFinalBufferRef.current = ''
            armedLatestBufferRef.current = ''
            setLiveTranscript('')
            if (finalQuestion) {
              sendMessageRef.current?.(finalQuestion, { fromVoice: true })
            }
          }, 3000)
          return
        }

        // ตรวจจับคำเรียก "สวัสดีแว่นใหญ่" จากทุก alternative ของประโยคปัจจุบัน
        const matchedSource =
          currentAlts.find((t) => WAKE_WORD_REGEX.test(t)) ||
          (WAKE_WORD_REGEX.test(activeText) ? activeText : '')

        if (matchedSource) {
          const match = matchedSource.match(WAKE_WORD_REGEX)
          const afterWake = match
            ? matchedSource.slice((match.index || 0) + match[0].length).trim()
            : ''

          if (latestFinal.trim() && afterWake.length >= 3) {
            if (wakeGreetTimerRef.current) {
              clearTimeout(wakeGreetTimerRef.current)
              wakeGreetTimerRef.current = null
            }
            lastWakeTriggerRef.current = Date.now()
            playWakeChime()
            setWidgetExpanded(true)
            sendMessageRef.current?.(afterWake, { fromVoice: true })
          } else if (latestFinal.trim()) {
            triggerWakeGreeting()
          } else if (!wakeGreetTimerRef.current) {
            // เจอใน interim แล้ว: เริ่มนับถอยหลัง 550ms ครั้งเดียว (ไม่รีเซ็ตซ้ำ) เพื่อให้เด้งทันที!
            wakeGreetTimerRef.current = setTimeout(() => {
              wakeGreetTimerRef.current = null
              if (!wakeArmedRef.current && !isSpeakingRef.current && !sendingRef.current) {
                triggerWakeGreeting()
              }
            }, 550)
          }
        }
      }

      rec.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setMicBlocked(true)
          stopRecognition()
          if (!silent) {
            onToast?.('กรุณาอนุญาตการใช้ไมโครโฟนเพื่อให้แว่นใหญ่ฟังเสียง "สวัสดีแว่นใหญ่" ได้ครับ')
          }
        }
      }

      rec.onend = () => {
        if (recognitionRef.current !== rec) return
        if (wakeModeRef.current && !micPausedForSpeechRef.current) {
          if (restartTimerRef.current) clearTimeout(restartTimerRef.current)
          restartTimerRef.current = setTimeout(() => {
            if (wakeModeRef.current && !micPausedForSpeechRef.current) spawnRecognition()
          }, 300)
        } else {
          setIsListening(false)
        }
      }

      try {
        rec.start()
      } catch {
        if (wakeModeRef.current && !micPausedForSpeechRef.current) {
          restartTimerRef.current = setTimeout(() => {
            if (wakeModeRef.current && !micPausedForSpeechRef.current) spawnRecognition()
          }, 600)
        }
      }
    }

    spawnRecRef.current = spawnRecognition

    setWakeMode(true)
    wakeModeRef.current = true
    setWakeArmed(false)
    wakeArmedRef.current = false
    spawnRecognition()

    // Watchdog: รีเฟรชไมค์อัตโนมัติทุก 40 วินาทีที่เงียบ ป้องกัน Chrome ค้างเงียบไม่ส่งผลลัพธ์
    if (watchdogTimerRef.current) clearInterval(watchdogTimerRef.current)
    watchdogTimerRef.current = setInterval(() => {
      if (
        wakeModeRef.current &&
        !isSpeakingRef.current &&
        !sendingRef.current &&
        !wakeArmedRef.current &&
        Date.now() - lastActivityRef.current > 40000
      ) {
        lastActivityRef.current = Date.now()
        spawnRecognition()
      }
    }, 15000)

    if (!silent) onToast?.('แว่นใหญ่เปิดรับเสียงแล้ว — พูด "สวัสดีแว่นใหญ่" ได้เลยครับลูกพี่!')
  }

  // เปิดรับเสียง "สวัสดีสมหมาย" อัตโนมัติทันทีที่เข้าโหมดนำเสนอสไลด์
  useEffect(() => {
    if (speechSupported) {
      startWakeListener({ silent: true })
    }
    return () => {
      wakeModeRef.current = false
      speechTokenRef.current += 1
      if (wakeTimeoutRef.current) clearTimeout(wakeTimeoutRef.current)
      if (questionSilenceTimerRef.current) clearTimeout(questionSilenceTimerRef.current)
      if (restartTimerRef.current) clearTimeout(restartTimerRef.current)
      if (watchdogTimerRef.current) clearInterval(watchdogTimerRef.current)
      if (wakeGreetTimerRef.current) {
      clearTimeout(wakeGreetTimerRef.current)
      wakeGreetTimerRef.current = null
    }
      try {
        recognitionRef.current?.abort?.()
        recognitionRef.current?.stop?.()
      } catch {
        // ignore
      }
      if (audioRef.current) {
        audioRef.current.pause()
        audioRef.current = null
      }
      if (audioBlobUrlRef.current) {
        URL.revokeObjectURL(audioBlobUrlRef.current)
        audioBlobUrlRef.current = ''
      }
      if (ttsSupported) {
        window.speechSynthesis.cancel()
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const toggleWakeMode = () => {
    if (wakeMode) {
      stopRecognition()
      onToast?.('ปิดไมค์รับเสียงแว่นใหญ่ชั่วคราวแล้ว')
    } else {
      startWakeListener({ silent: false })
    }
  }

  // กดเรียกแว่นใหญ่ด้วยมือ (ทักทายและรอฟังคำถามทันที)
  const triggerSommaiManually = () => {
    if (!wakeMode && speechSupported) {
      startWakeListener({ silent: true })
    }
    playWakeChime()
    setWidgetExpanded(true)
    setWidgetQuestion('')
    setWidgetBubble(ASSISTANT_GREETING)
    speakTextRef.current?.(ASSISTANT_GREETING, {
      onDone: () => {
        if (speechSupported) armForQuestion()
      },
    })
  }

  const handlePushToTalk = () => {
    if (!speechSupported) {
      onToast?.('เบราว์เซอร์นี้ไม่รองรับการพิมพ์ด้วยเสียง (แนะนำ Chrome / Edge)')
      return
    }
    if (wakeMode) {
      playWakeChime()
      armForQuestion()
      setLiveTranscript('กำลังฟังคำถามของลูกพี่...')
      return
    }
    startWakeListener({ silent: false })
    setTimeout(() => armForQuestion(), 300)
  }

  const quotaColor =
    quotaInfo.status === 'exhausted' || quotaInfo.status === 'invalid_key'
      ? 'bg-rose-500'
      : quotaInfo.status === 'low' || quotaInfo.status === 'rate_limited'
        ? 'bg-amber-400'
        : 'bg-emerald-400'

  // =========================================================================
  // 1) Floating Sommai Widget มุมขวาล่าง (ซ่อนไว้ตลอด — โผล่เฉพาะตอนได้ยิน "สวัสดีสมหมาย")
  // =========================================================================
  if (!showChatPanel) {
    if (!widgetExpanded) return null

    return (
      <div className="fixed bottom-5 right-5 z-[220] flex flex-col items-end">
        <div className="w-[330px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-emerald-400/35 bg-slate-950/92 text-white shadow-[0_20px_50px_rgba(0,0,0,0.65)] backdrop-blur-xl">
          {/* Widget Header */}
          <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-gradient-to-r from-emerald-950/90 to-slate-900/90 px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <div
                className={`flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow ${isSpeaking || wakeArmed ? 'animate-pulse ring-2 ring-emerald-300/60' : ''
                  }`}
              >
                <Bot className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-white">
                  แว่นใหญ่ AI
                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                    ผู้ช่วยส่วนตัว
                  </span>
                </div>
                <div className="text-[10px] text-slate-400">
                  {loadingAudio
                    ? 'กำลังสร้างเสียงพูด...'
                    : isSpeaking
                    ? 'กำลังพูดตอบลูกพี่...'
                    : sending
                    ? 'กำลังอ่านสไลด์...'
                    : wakeArmed
                    ? 'กำลังฟังคำถามของลูกพี่...'
                    : 'พร้อมรับคำสั่ง "สวัสดีแว่นใหญ่"'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onOpenChatPanel?.()}
                title="เปิดช่องแชทเต็มด้านขวา"
                className="rounded-lg p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-emerald-300"
              >
                <MessageSquare className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  stopSpeaking()
                  setWidgetExpanded(false)
                }}
                title="ซ่อนวิดเจ็ตแว่นใหญ่"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Widget Body */}
          <div className="max-h-60 space-y-2.5 overflow-y-auto px-3.5 py-3 text-xs">
            {widgetQuestion && (
              <div className="ml-6 rounded-xl rounded-br-sm bg-emerald-600/90 px-3 py-2 text-right font-medium text-white">
                {widgetQuestion}
              </div>
            )}

            {sending ? (
              <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-slate-900/90 px-3 py-2.5 text-emerald-300">
                <Loader2 className="h-4 w-4 animate-spin" />
                แว่นใหญ่กำลังอ่านสไลด์และคิดคำตอบครับลูกพี่...
              </div>
            ) : widgetBubble ? (
              <div className="rounded-xl rounded-bl-sm border border-white/10 bg-slate-900/90 px-3 py-2.5 leading-relaxed whitespace-pre-wrap text-slate-100">
                {widgetBubble}
              </div>
            ) : null}

            {liveTranscript && (
              <div className="rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200">
                🎤 {liveTranscript}
              </div>
            )}
          </div>

          {/* Widget Footer Controls */}
          <div className="flex items-center justify-between gap-2 border-t border-white/10 bg-slate-950/80 px-3 py-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePushToTalk}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${wakeArmed
                  ? 'animate-pulse bg-emerald-500 text-slate-950'
                  : 'bg-white/10 text-slate-200 hover:bg-emerald-500/25 hover:text-emerald-200'
                  }`}
              >
                <Mic className="h-3 w-3" />
                {wakeArmed ? 'กำลังฟัง...' : 'พูดถาม'}
              </button>

              {(isSpeaking || loadingAudio) && (
                <button
                  type="button"
                  onClick={stopSpeaking}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-500/35"
                >
                  <Square className="h-2.5 w-2.5 fill-current" /> หยุดพูด
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => onOpenChatPanel?.()}
              className="text-[10px] font-bold text-emerald-300 hover:underline"
            >
              เปิดแชทเต็ม →
            </button>
          </div>
        </div>
      </div>
    )
  }

  // =========================================================================
  // 2) Full Right-Side Chat Panel (แสดงเมื่อกดปุ่ม "✨ สมหมาย AI" หรือ "เปิดแชทเต็ม")
  // =========================================================================
  return (
    <aside className="flex h-full w-full shrink-0 flex-col border-l border-white/10 bg-[#0B1220] text-white sm:w-[380px] lg:w-[410px]">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-slate-950/80 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow">
            <Sparkles className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-xs font-extrabold text-white">แว่นใหญ่ AI ประจำสไลด์</div>
            <div className="truncate font-mono text-[10px] text-slate-400">{model}</div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {speechSupported && (
            <button
              type="button"
              onClick={toggleWakeMode}
              title='เปิด/ปิดโหมดเรียกด้วยเสียง "สวัสดีแว่นใหญ่"'
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-extrabold transition ${wakeMode
                ? wakeArmed
                  ? 'animate-pulse border-emerald-400 bg-emerald-500 text-slate-950'
                  : 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                : 'border-white/15 bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
            >
              <Radio className="h-3 w-3" />
              {wakeMode ? (wakeArmed ? 'กำลังฟัง...' : 'รับเสียงเปิดอยู่') : 'เปิดรับเสียง'}
            </button>
          )}

          {ttsSupported && (
            <button
              type="button"
              onClick={() => {
                if (autoSpeak) stopSpeaking()
                setAutoSpeak((v) => !v)
              }}
              title={autoSpeak ? 'ปิดเสียงตอบกลับอัตโนมัติ' : 'เปิดเสียงตอบกลับอัตโนมัติ'}
              className={`rounded-lg p-1.5 transition ${autoSpeak
                ? 'bg-sky-500/20 text-sky-300 hover:bg-sky-500/30'
                : 'bg-white/5 text-slate-400 hover:bg-white/10'
                }`}
            >
              {autoSpeak ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            </button>
          )}

          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                stopSpeaking()
                setMessages([])
                setWidgetBubble('')
                setWidgetQuestion('')
              }}
              title="ล้างประวัติแชท"
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            title="ย่อแผงแชท (แว่นใหญ่ยังรอฟังเสียงอยู่)"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Scope Switcher + Voice Mode + Mini Quota Bar */}
      <div className="space-y-2 border-b border-white/10 bg-slate-900/60 px-3.5 py-2">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-white/10 bg-slate-950/70 p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => setScope('slide')}
              className={`rounded-md px-2.5 py-1 transition ${scope === 'slide' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
            >
              สไลด์นี้ (หน้า {presentIdx + 1})
            </button>
            <button
              type="button"
              onClick={() => setScope('deck')}
              className={`rounded-md px-2.5 py-1 transition ${scope === 'deck' ? 'bg-emerald-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
            >
              ทั้งวิชา ({activeDeck?.slides?.length || 0} หน้า)
            </button>
          </div>

          <span className="font-mono text-[10px] font-bold text-slate-300">
            โควตา {quotaInfo.remainingPercent}%
          </span>
        </div>

        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className={`h-full rounded-full transition-all duration-300 ${quotaColor}`}
            style={{ width: `${quotaInfo.remainingPercent}%` }}
          />
        </div>

        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
          <div className="flex items-center gap-1.5">
            <span>เสียงแว่นใหญ่ (ชาย):</span>
            <button
              type="button"
              onClick={() => setVoiceEngine((v) => (v === 'gemini' ? 'auto' : 'gemini'))}
              title="สลับระหว่างเสียงชายอัตโนมัติ กับเสียงชาย AI (Gemini Puck)"
              className={`rounded-md border px-2 py-0.5 font-bold transition ${voiceEngine === 'gemini'
                ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                : 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                }`}
            >
              {voiceEngine === 'gemini'
                ? '✨ แว่นใหญ่ ใจดี (10/วัน)'
                : thaiVoice
                  ? `🇹🇭 ${thaiVoice.name.replace(/^Microsoft\s+/i, '').slice(0, 22)}`
                  : '🇹🇭 เสียงไทยเบราว์เซอร์ (ฟรี)'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => speakText(ASSISTANT_GREETING)}
            className="inline-flex items-center gap-1 rounded-md border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 font-bold text-emerald-200 transition hover:bg-emerald-500/30"
          >
            <Volume2 className="h-3 w-3" /> ทดสอบเสียง
          </button>
        </div>
      </div>

      {/* Wake-Word / Voice Live Banner */}
      {(wakeMode || liveTranscript || isSpeaking || loadingAudio) && (
        <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-emerald-500/10 px-3.5 py-2 text-[11px]">
          <div className="min-w-0 flex-1">
            {loadingAudio ? (
              <span className="inline-flex items-center gap-1.5 font-bold text-sky-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                แว่นใหญ่กำลังเตรียมเสียงตอบ...
              </span>
            ) : isSpeaking ? (
              <span className="inline-flex items-center gap-1.5 font-bold text-sky-300">
                <Volume2 className="h-3.5 w-3.5 animate-pulse" />
                แว่นใหญ่กำลังพูดตอบลูกพี่...
              </span>
            ) : liveTranscript ? (
              <span className="font-semibold text-emerald-200">🎤 {liveTranscript} (หยุด 3 วิเพื่อส่ง)</span>
            ) : wakeArmed ? (
              <span className="font-bold text-emerald-300">
                🎤 แว่นใหญ่กำลังฟังคำถามอยู่ครับ พูดได้เลย...
              </span>
            ) : (
              <span className="text-emerald-200/90">
                🎙️ พูดว่า <strong>&quot;สวัสดีแว่นใหญ่&quot;</strong> เพื่อเรียกถามได้เลยครับลูกพี่
                {lastHeardDebug && (
                  <span className="ml-1.5 text-[10px] text-slate-400">
                    (ได้ยิน: &quot;{lastHeardDebug.slice(-30)}&quot;)
                  </span>
                )}
              </span>
            )}
          </div>
          {(isSpeaking || loadingAudio) && (
            <button
              type="button"
              onClick={stopSpeaking}
              className="inline-flex shrink-0 items-center gap-1 rounded-md bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold text-rose-200 hover:bg-rose-500/35"
            >
              <Square className="h-2.5 w-2.5 fill-current" /> หยุดพูด
            </button>
          )}
        </div>
      )}

      {/* Messages Area */}
      <div className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3.5">
        {!apiKey && (
          <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            ยังไม่ได้ตั้งค่า Google AI Studio API Key กรุณาใส่ Key ในเมนู <strong>คำถามกวนๆ AI</strong> ก่อนใช้งานครับลูกพี่
          </div>
        )}

        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center py-6 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30">
              <Bot className="h-6 w-6" />
            </div>
            <p className="text-sm font-extrabold text-white">ว่าไงครับลูกพี่! แว่นใหญ่พร้อมช่วยสอน</p>
            <p className="mt-1 max-w-[270px] text-[11px] leading-relaxed text-slate-400">
              พูด <strong>&quot;สวัสดีแว่นใหญ่&quot;</strong> ได้ตลอดเวลา แม้ปิดช่องแชทนี้ไว้ แว่นใหญ่จะโผล่ขึ้นที่มุมขวาล่างพร้อมตอบให้ครับ!
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-1.5">
              {QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp}
                  type="button"
                  onClick={() => handleSendMessage(qp)}
                  disabled={sending || !apiKey}
                  className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:border-emerald-400/50 hover:bg-emerald-500/15 hover:text-white disabled:opacity-40"
                >
                  {qp}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${msg.role === 'user'
                  ? 'rounded-br-sm bg-emerald-600 font-medium text-white'
                  : msg.role === 'error'
                    ? 'rounded-bl-sm border border-rose-500/40 bg-rose-500/15 text-rose-200'
                    : 'rounded-bl-sm border border-white/10 bg-slate-800/90 text-slate-100'
                  }`}
              >
                {msg.text}
              </div>
              {msg.role === 'model' && ttsSupported && (
                <button
                  type="button"
                  onClick={() => speakText(msg.text)}
                  className="mt-1 inline-flex items-center gap-1 px-1 text-[10px] font-semibold text-slate-400 hover:text-sky-300"
                >
                  <Volume2 className="h-3 w-3" /> ฟังเสียงแว่นใหญ่
                </button>
              )}
            </div>
          ))
        )}

        {sending && (
          <div className="flex items-center gap-2 text-xs text-emerald-300">
            <Loader2 className="h-4 w-4 animate-spin" />
            แว่นใหญ่กำลังอ่านสไลด์และคิดคำตอบครับลูกพี่...
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          handleSendMessage()
        }}
        className="border-t border-white/10 bg-slate-950/90 p-3"
      >
        <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-slate-900 px-2.5 py-1.5 focus-within:border-emerald-400">
          {speechSupported && (
            <button
              type="button"
              onClick={handlePushToTalk}
              title="กดพูดถามแว่นใหญ่"
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ${wakeArmed
                ? 'animate-pulse bg-rose-500 text-white'
                : 'bg-white/5 text-slate-300 hover:bg-emerald-500/20 hover:text-emerald-300'
                }`}
            >
              {wakeArmed ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
          )}

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="พิมพ์ถามแว่นใหญ่ หรือพูด 'สวัสดีแว่นใหญ่'..."
            className="min-w-0 flex-1 bg-transparent text-xs text-white placeholder-slate-400 outline-none"
          />

          <button
            type="submit"
            disabled={!input.trim() || sending || !apiKey}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
            title="ส่งคำถาม"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </div>
      </form>
    </aside>
  )
}
