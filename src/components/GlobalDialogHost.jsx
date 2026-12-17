import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, CheckCircle2, Trash2, X } from 'lucide-react'
import { registerDialogListener } from '../lib/uiDialog'

export default function GlobalDialogHost() {
  const [dialog, setDialog] = useState(null)

  useEffect(() => {
    return registerDialogListener((next) => {
      setDialog(next)
    })
  }, [])

  useEffect(() => {
    if (!dialog) return
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        dialog.resolve(dialog.mode === 'confirm' ? false : undefined)
        setDialog(null)
      } else if (e.key === 'Enter') {
        e.preventDefault()
        dialog.resolve(dialog.mode === 'confirm' ? true : undefined)
        setDialog(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dialog])

  if (!dialog) return null

  const closeWith = (val) => {
    const res = dialog.resolve
    setDialog(null)
    res?.(val)
  }

  const isDanger = Boolean(dialog.danger)

  return createPortal(
    <div
      onClick={() => closeWith(dialog.mode === 'confirm' ? false : undefined)}
      className="fixed inset-0 z-[260] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm overflow-hidden rounded-2xl border border-[#D6D0C4] bg-[#FFFDF9] p-6 text-[#1C1917] shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border ${
                isDanger
                  ? 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'
                  : 'border-[#C6DDD0] bg-[#E6F0EA] text-[#1B4332]'
              }`}
            >
              {isDanger ? (
                /ลบ/.test(dialog.message) ? (
                  <Trash2 className="h-5 w-5" />
                ) : (
                  <AlertTriangle className="h-5 w-5" />
                )
              ) : (
                <CheckCircle2 className="h-5 w-5" />
              )}
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-[#1C1917]">{dialog.title}</h3>
              <p className="text-[11px] font-semibold text-[#78716C]">Gyver Workspace</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => closeWith(dialog.mode === 'confirm' ? false : undefined)}
            className="rounded-lg p-1 text-[#78716C] hover:bg-[#EFECE4] hover:text-[#1C1917]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-4 whitespace-pre-line rounded-xl border border-[#EFECE4] bg-[#F7F5F0] px-3.5 py-3 text-xs font-semibold leading-relaxed text-[#44403C]">
          {dialog.message}
        </p>

        <div className="mt-5 flex items-center justify-end gap-2">
          {dialog.mode === 'confirm' && (
            <button
              type="button"
              onClick={() => closeWith(false)}
              className="rounded-xl border border-[#D6D0C4] bg-white px-4 py-2 text-xs font-bold text-[#57534E] transition hover:bg-[#F7F5F0] hover:text-[#1C1917]"
            >
              {dialog.cancelText}
            </button>
          )}
          <button
            type="button"
            autoFocus
            onClick={() => closeWith(dialog.mode === 'confirm' ? true : undefined)}
            className={`rounded-xl px-5 py-2 text-xs font-extrabold text-white shadow-sm transition ${
              isDanger
                ? 'bg-[#DC2626] hover:bg-[#B91C1C]'
                : 'bg-[#1B4332] hover:bg-[#143326]'
            }`}
          >
            {dialog.confirmText}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
