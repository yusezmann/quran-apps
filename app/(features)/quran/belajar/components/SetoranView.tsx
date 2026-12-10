"use client"

import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { ArrowLeft, Star } from "lucide-react"
import { fetchChapterWords } from "@/lib/belajar/recitation"
import { surahName } from "@/lib/belajar/surahs"
import { dueLabel, statusOf, useHifz, type Grade, type SurahHifz } from "@/lib/belajar/hifz"
import { useBelajarProgress } from "@/lib/belajar/progress"
import { STICKERS } from "@/lib/belajar/games"
import { sfxWin } from "@/lib/belajar/sfx"
import ParentGate from "./ParentGate"

const DAY = 24 * 60 * 60 * 1000

const GRADES: Array<{ grade: Grade; label: string; desc: string; cls: string }> = [
  { grade: "lancar", label: "Lancar", desc: "Tanpa / hampir tanpa salah", cls: "bg-green-600 text-white" },
  { grade: "ragu", label: "Ragu", desc: "Beberapa kali tersendat", cls: "bg-amber-400 text-amber-950" },
  { grade: "lupa", label: "Lupa", desc: "Banyak lupa / terhenti", cls: "bg-rose-500 text-white" },
]

/**
 * Setoran hafalan (tasmī'): anak membaca surat dari hafalan TANPA melihat layar, orang tua menyimak
 * dengan teks di layar, mengetuk kata yang salah/terlewat, lalu menilai Lancar / Ragu / Lupa.
 * Penilaian menentukan jadwal murāja'ah berikutnya. Di aplikasi anak dikunci tekan-tahan orang tua.
 */
export default function SetoranView({
  surahNumber,
  gated,
  onExit,
}: {
  surahNumber: number
  /** aplikasi anak: wajib tekan-tahan orang tua dulu */
  gated: boolean
  onExit: () => void
}) {
  const [unlocked, setUnlocked] = useState(!gated)
  const [wrong, setWrong] = useState<Set<string>>(() => new Set())
  const [result, setResult] = useState<{ entry: SurahHifz; grade: Grade; sticker: number | null } | null>(null)
  const prev = useHifz((s) => s.surahs[surahNumber])
  const recordSetoran = useHifz((s) => s.recordSetoran)
  const memorized = useBelajarProgress((s) => s.memorized.includes(surahNumber))
  const toggleMemorized = useBelajarProgress((s) => s.toggleMemorized)
  const addGameStars = useBelajarProgress((s) => s.addGameStars)

  const wordsQ = useQuery({
    queryKey: ["hafalan-words", surahNumber],
    queryFn: () => fetchChapterWords(surahNumber),
    staleTime: 30 * DAY,
  })
  const verses = useMemo(
    () => Object.entries(wordsQ.data ?? {}).sort((a, b) => Number(a[0]) - Number(b[0])),
    [wordsQ.data],
  )

  const toggle = (key: string) =>
    setWrong((w) => {
      const next = new Set(w)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  const suggested: Grade = wrong.size === 0 ? "lancar" : wrong.size <= 2 ? "ragu" : "lupa"

  const save = (grade: Grade) => {
    const wrongWords = Array.from(wrong).map((key) => {
      const [ayah, word] = key.split(":").map(Number)
      return { ayah, word, text: wordsQ.data?.[ayah]?.words[word] ?? "" }
    })
    const entry = recordSetoran(surahNumber, grade, wrongWords)
    let sticker: number | null = null
    if (grade === "lancar") {
      if (!memorized) toggleMemorized(surahNumber) // setoran lancar = ditandai hafal
      addGameStars(3)
      sticker = useBelajarProgress.getState().awardSticker(3)
      sfxWin()
    } else if (grade === "ragu") {
      addGameStars(1)
    }
    setResult({ entry, grade, sticker })
  }

  const header = (
    <div className="flex items-center justify-between gap-3">
      <button
        type="button"
        onClick={onExit}
        className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-semibold text-gray-700 shadow hover:bg-gray-50"
      >
        <ArrowLeft className="h-4 w-4" /> Kembali
      </button>
      <p className="text-sm font-semibold text-white">🎤 Setoran {surahName(surahNumber)}</p>
    </div>
  )

  if (!unlocked) {
    return (
      <div className="space-y-4">
        {header}
        <div className="space-y-3 rounded-3xl bg-white p-6 text-center shadow-lg">
          <p className="text-lg font-bold text-gray-900">Setoran disimak orang tua 👨‍👩‍👧</p>
          <p className="text-sm text-gray-600">
            Anak membaca surat dari hafalan, orang tua menyimak & menilai. Minta orang tua menahan tombol di bawah.
          </p>
          <div className="rounded-2xl bg-green-700 py-3">
            <ParentGate onOpen={() => setUnlocked(true)} label="👨‍👩‍👧 Orang tua · tahan 3 detik untuk mulai" />
          </div>
        </div>
      </div>
    )
  }

  if (result) {
    const g = GRADES.find((x) => x.grade === result.grade)!
    return (
      <div className="space-y-4">
        {header}
        <div className="space-y-4 rounded-3xl bg-white p-6 text-center shadow-lg" role="status">
          <p className="text-2xl font-bold text-gray-900">
            {result.grade === "lancar" ? "MasyaAllah, lancar! 🎉" : result.grade === "ragu" ? "Bagus, terus diulang ya 💪" : "Tidak apa-apa, besok kita ulang 🤗"}
          </p>
          <span className={`inline-block rounded-full px-4 py-1.5 font-bold ${g.cls}`}>{g.label}</span>
          {result.grade === "lancar" && (
            <div className="flex justify-center gap-1" aria-label="3 bintang">
              {[1, 2, 3].map((n) => (
                <Star key={n} className="h-10 w-10 animate-bounce-in fill-amber-400 text-amber-400" style={{ animationDelay: `${n * 0.15}s` }} />
              ))}
            </div>
          )}
          {result.sticker !== null && (
            <p className="mx-auto w-fit rounded-3xl border-4 border-dashed border-amber-300 bg-amber-50 px-6 py-3 font-bold text-amber-900">
              Stiker baru! <span className="align-middle text-5xl">{STICKERS[result.sticker][0]}</span> {STICKERS[result.sticker][1]}
            </p>
          )}
          <p className="text-gray-700">
            Murāja&apos;ah berikutnya: <b>{dueLabel(result.entry.due)}</b>
            {wrong.size > 0 && ` · ${wrong.size} kata dicatat untuk dilatih`}
          </p>
          <button type="button" onClick={onExit} className="rounded-full bg-green-600 px-6 py-3 font-semibold text-white hover:bg-green-700">
            Selesai
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {header}
      <div className="rounded-3xl bg-white p-4 shadow-lg">
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm leading-snug text-amber-900">
          <b>Untuk orang tua:</b> minta anak membaca <b>{surahName(surahNumber)}</b> dari hafalan <b>tanpa melihat layar</b>.
          Ketuk kata yang <b>salah atau terlewat</b> (jadi merah), lalu beri nilai di bawah.
          {prev && (
            <>
              {" "}
              Setoran sebelumnya: {GRADES.find((x) => x.grade === prev.history.at(-1)?.grade)?.label ?? "-"}
              {statusOf(prev) === "ulang" ? " · waktunya diulang" : ""}.
            </>
          )}
        </p>

        {wordsQ.isLoading && <p className="p-6 text-center text-gray-500">Memuat surat...</p>}
        {wordsQ.error && <p className="p-6 text-center text-red-600">Gagal memuat surat. Periksa internet.</p>}

        <div className="mt-2 divide-y divide-gray-100">
          {verses.map(([ayah, v]) => (
            <p key={ayah} dir="rtl" className="font-tertiary py-2 pb-[0.4em] pt-[0.6em] text-right text-3xl leading-[2.2] text-gray-900">
              {v.words.map((w, i) => {
                const key = `${ayah}:${i}`
                const isWrong = wrong.has(key)
                return (
                  <span key={key}>
                    <button
                      type="button"
                      onClick={() => toggle(key)}
                      aria-pressed={isWrong}
                      aria-label={`Ayat ${ayah} kata ${i + 1}${isWrong ? " (salah)" : ""}`}
                      className={`rounded-lg px-1 transition-colors ${isWrong ? "bg-rose-100 text-rose-700 line-through decoration-2" : "hover:bg-gray-100"}`}
                    >
                      {w}
                    </button>{" "}
                  </span>
                )
              })}
              <span className="text-green-700">﴿{v.end}﴾</span>
            </p>
          ))}
        </div>
      </div>

      {verses.length > 0 && (
        <div className="space-y-2 rounded-3xl bg-white p-4 shadow-lg">
          <p className="text-center text-sm font-semibold text-gray-700">
            {wrong.size === 0 ? "Belum ada kata yang ditandai salah." : `${wrong.size} kata ditandai salah.`} Nilai setoran:
          </p>
          <div className="grid grid-cols-3 gap-2">
            {GRADES.map((g) => (
              <button
                key={g.grade}
                type="button"
                onClick={() => save(g.grade)}
                className={`flex flex-col items-center rounded-2xl px-2 py-3 font-bold shadow ${g.cls} ${
                  suggested === g.grade ? "ring-4 ring-offset-2 ring-amber-300" : "opacity-80"
                }`}
              >
                <span className="text-lg">{g.label}</span>
                <span className="text-[11px] font-medium opacity-90">{g.desc}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
