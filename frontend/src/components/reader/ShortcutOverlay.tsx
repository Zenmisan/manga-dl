import { useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Keyboard } from 'lucide-react'
import { handleShortcutOverlayKeydown } from './shortcutOverlayKeys'

interface Props {
  show: boolean
  onDismiss: () => void
}

const SHORTCUTS = [
  { label: 'Next Page / Forward', keys: ['→', 'D', 'Space'] },
  { label: 'Prev Page / Backward', keys: ['←', 'A', 'Shift+Space'] },
  { label: 'Scroll Down / Next', keys: ['↓', 'S'] },
  { label: 'Scroll Up / Prev', keys: ['↑', 'W'] },
  { label: 'Toggle UI / Fullscreen', keys: ['M', 'F'] },
  { label: 'Next / Prev Chapter', keys: ['Ctrl+→', 'Ctrl+←'] },
  { label: 'Gamepad Controls', keys: ['A / R1', 'B / L1', 'D-Pad'] },
  { label: 'Exit Reader', keys: ['Esc'] },
]

export function ShortcutOverlay({ show, onDismiss }: Props) {
  useEffect(() => {
    if (!show) return
    // Capture phase so Escape closes only this overlay and never reaches the
    // reader's window keybindings (where Escape exits the reader).
    const onKeyDown = (e: KeyboardEvent) => { handleShortcutOverlayKeydown(e, onDismiss) }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [show, onDismiss])

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onDismiss}
          className="fixed inset-0 z-55 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reading-controls-title"
            initial={{ scale: 0.95, y: 16 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.95, y: 16 }}
            onClick={e => e.stopPropagation()}
            className="relative w-full max-w-md max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2rem)] bg-[#0d0d11]/95 border border-white/10 rounded-3xl p-4 sm:p-5 shadow-2xl flex flex-col items-center text-center overflow-hidden"
          >
            <div className="absolute -top-12 -left-12 w-32 h-32 bg-red-600/10 rounded-full blur-2xl -z-10 pointer-events-none" />
            <div className="absolute -bottom-12 -right-12 w-32 h-32 bg-red-600/10 rounded-full blur-2xl -z-10 pointer-events-none" />

            <div className="shrink-0 flex flex-col items-center">
              <div className="p-2.5 bg-red-500/10 border border-red-500/20 text-red-500 rounded-2xl mb-2.5">
                <Keyboard className="w-5 h-5" />
              </div>
              <h3 id="reading-controls-title" className="text-lg sm:text-xl font-black uppercase tracking-wider text-white mb-1" style={{ fontFamily: "'Anton', sans-serif" }}>
                Reading Controls
              </h3>
              <p className="text-xs text-white/40 mb-4 font-sans">
                Quick guide for navigating the reader on desktop & mobile devices.
              </p>
            </div>

            <div className="w-full flex-1 min-h-0 overflow-y-auto space-y-2 mb-4 pr-0.5 font-sans">
              {SHORTCUTS.map(item => (
                <div key={item.label} className="flex items-center justify-between gap-2 px-3 py-2.5 bg-white/5 border border-white/5 rounded-xl">
                  <span className="text-xs font-semibold text-white/60 text-left">{item.label}</span>
                  <div className="flex flex-wrap justify-end gap-1 shrink-0">
                    {item.keys.map(k => (
                      <kbd key={k} className="px-2 py-0.5 bg-white/10 border border-white/10 rounded-md text-[10px] font-mono font-bold shadow-md">{k}</kbd>
                    ))}
                  </div>
                </div>
              ))}
              <div className="flex items-center justify-between gap-2 px-3 py-2.5 bg-white/5 border border-white/5 rounded-xl">
                <span className="text-xs font-semibold text-white/60 text-left">Toggle Controls UI</span>
                <span className="text-[10px] font-bold text-white/40 uppercase tracking-wider shrink-0">Tap Center / Click</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onDismiss}
              className="shrink-0 w-full py-2.5 sm:py-3 bg-red-600 hover:bg-red-500 active:scale-[0.98] text-white font-bold rounded-2xl transition-all shadow-lg shadow-red-600/20 font-sans cursor-pointer"
            >
              Let's Read
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
