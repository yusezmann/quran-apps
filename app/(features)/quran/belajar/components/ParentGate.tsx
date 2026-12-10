"use client"

import { useEffect, useRef, useState } from "react"

/**
 * Pintu orang tua: tekan & tahan 3 detik. Anak umumnya hanya mengetuk, jadi tidak masuk tanpa sengaja.
 */
export default function ParentGate({ onOpen, label = "👨‍👩‍👧 Orang tua · tahan 3 detik" }: { onOpen: () => void; label?: string }) {
  const HOLD_MS = 3000
  const [progress, setProgress] = useState(0)
  const timer = useRef<number | null>(null)
  const started = useRef(0)

  const stop = () => {
    if (timer.current) window.clearInterval(timer.current)
    timer.current = null
    setProgress(0)
  }
  const start = () => {
    stop()
    started.current = Date.now()
    timer.current = window.setInterval(() => {
      const p = Math.min(1, (Date.now() - started.current) / HOLD_MS)
      setProgress(p)
      if (p >= 1) {
        stop()
        onOpen()
      }
    }, 50)
  }
  useEffect(() => stop, [])

  return (
    <div className="flex justify-center">
      <button
        type="button"
        onPointerDown={start}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onContextMenu={(e) => e.preventDefault()}
        aria-label="Untuk orang tua: tekan dan tahan 3 detik"
        className="relative select-none overflow-hidden rounded-full bg-white/20 px-5 py-2.5 text-sm font-semibold text-white ring-1 ring-white/40 [-webkit-touch-callout:none]"
      >
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 bg-white/40"
          style={{ width: `${progress * 100}%`, transition: progress === 0 ? "none" : "width 50ms linear" }}
        />
        <span className="relative">{label}</span>
      </button>
    </div>
  )
}
