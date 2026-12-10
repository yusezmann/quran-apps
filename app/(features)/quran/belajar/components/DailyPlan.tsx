"use client"

import { useEffect, useMemo, useState } from "react"
import { Check, ChevronRight } from "lucide-react"
import { dailyPlan, type PlanKind } from "@/lib/belajar/daily"
import { useHifz } from "@/lib/belajar/hifz"
import { today, useBelajarProgress } from "@/lib/belajar/progress"
import { SHORT_SURAHS, surahName } from "@/lib/belajar/surahs"

export const DAILY_REWARD = 3

const KIND: Record<PlanKind, { emoji: string; label: string; hint: string; cls: string }> = {
  baru: { emoji: "🆕", label: "Hafalan baru", hint: "Dengar & tirukan sampai akhir surat", cls: "bg-sky-100 text-sky-800" },
  "ulang-baru": { emoji: "🔁", label: "Murāja'ah", hint: "Ulangi, lalu setor ke Ayah/Bunda", cls: "bg-amber-100 text-amber-800" },
  "ulang-lama": { emoji: "📚", label: "Hafalan lama", hint: "Ulangi, lalu setor ke Ayah/Bunda", cls: "bg-violet-100 text-violet-800" },
}

/**
 * "Hafalan Hari Ini": rencana harian otomatis (sabaq + sabqi + manzil). Semua selesai → +3 bintang (sekali sehari).
 */
export default function DailyPlan({ onOpen, big = false }: { onOpen: (surah: number) => void; big?: boolean }) {
  const memorized = useBelajarProgress((s) => s.memorized)
  const addGameStars = useBelajarProgress((s) => s.addGameStars)
  const hifz = useHifz((s) => s.surahs)
  const practiced = useHifz((s) => s.practiced)
  const dailyReward = useHifz((s) => s.dailyReward)
  const claimDailyReward = useHifz((s) => s.claimDailyReward)
  const [justRewarded, setJustRewarded] = useState(false)
  const [on, setOn] = useState<string | null>(null)

  // tanggal dihitung di klien (hindari beda tanggal saat render statis)
  useEffect(() => setOn(today()), [])

  const plan = useMemo(
    () => (on ? dailyPlan(SHORT_SURAHS.map(([n]) => n), memorized, hifz, practiced, on) : []),
    [on, memorized, hifz, practiced],
  )
  const done = plan.filter((p) => p.done).length
  const allDone = plan.length > 0 && done === plan.length

  useEffect(() => {
    if (allDone && claimDailyReward()) {
      addGameStars(DAILY_REWARD)
      setJustRewarded(true)
    }
  }, [allDone, claimDailyReward, addGameStars])

  if (!on || plan.length === 0) return null

  return (
    <section aria-labelledby="hafalan-hari-ini" className={`rounded-3xl bg-white shadow-lg ${big ? "p-4 ring-4 ring-white/40" : "p-4"}`}>
      <div className="flex items-center justify-between gap-3">
        <h2 id="hafalan-hari-ini" className={`font-bold text-gray-900 ${big ? "text-xl" : "text-lg"}`}>
          🌟 Hafalan Hari Ini
        </h2>
        <span
          className={`rounded-full px-3 py-1 text-sm font-bold ${allDone ? "bg-green-600 text-white" : "bg-gray-100 text-gray-700"}`}
          aria-label={`${done} dari ${plan.length} selesai`}
        >
          {done}/{plan.length}
        </span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-gray-100" aria-hidden="true">
        <div className="h-full rounded-full bg-green-500 transition-all" style={{ width: `${(done / plan.length) * 100}%` }} />
      </div>

      {allDone ? (
        <p className="mt-3 rounded-2xl bg-green-50 px-4 py-3 text-center font-semibold text-green-800" role="status">
          MasyaAllah, hafalan hari ini selesai! 🎉
          {(justRewarded || dailyReward === on) && <span className="block text-sm font-normal">Hadiah: +{DAILY_REWARD} ⭐</span>}
        </p>
      ) : (
        !big && (
          <p className="mt-2 text-xs text-gray-500">
            Selesaikan semua untuk hadiah +{DAILY_REWARD} ⭐. Sedikit tapi rutin setiap hari.
          </p>
        )
      )}

      <ul className="mt-3 space-y-2">
        {plan.map((p) => {
          const k = KIND[p.kind]
          return (
            <li key={`${p.kind}-${p.surah}`}>
              <button
                type="button"
                onClick={() => onOpen(p.surah)}
                aria-label={`${k.label}: ${surahName(p.surah)}${p.done ? " (selesai)" : ""}`}
                className={`flex w-full items-center gap-3 rounded-2xl border-2 px-3 py-2 text-left transition-colors ${
                  p.done ? "border-green-200 bg-green-50" : "border-gray-200 hover:border-green-400 hover:bg-green-50"
                }`}
              >
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xl ${p.done ? "bg-green-600" : k.cls}`}>
                  {p.done ? <Check className="h-5 w-5 text-white" /> : <span aria-hidden="true">{k.emoji}</span>}
                </span>
                <span className="flex-1 leading-tight">
                  <span className={`block font-bold ${p.done ? "text-green-800" : "text-gray-900"} ${big ? "text-lg" : ""}`}>
                    {surahName(p.surah)}
                  </span>
                  <span className="text-xs text-gray-500">
                    {k.label} · {p.done ? "selesai hari ini" : k.hint}
                  </span>
                </span>
                {!p.done && <ChevronRight className="h-5 w-5 text-gray-400" />}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
