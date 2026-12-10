"use client"

import { useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, Check, Eye, Volume2, X } from "lucide-react"
import { fetchPage, fetchPageAudio, juzOfPage, type ChapterInfo, type PageVerse } from "@/lib/quran/mushaf"
import { useBelajarProgress } from "@/lib/belajar/progress"
import { useHifz } from "@/lib/belajar/hifz"

const DAY = 24 * 60 * 60 * 1000
export const TEST_LENGTH = 5

interface Question {
  page: number
  prev: PageVerse
  next: PageVerse
}

/**
 * Tes sambung ayat ala ustadz: satu ayat acak dibacakan, penghafal melanjutkan ayat berikutnya dari ingatan,
 * lalu membuka jawaban & menilai sendiri. Jawaban salah → halaman itu masuk murāja'ah hari ini.
 */
export default function SambungTest({
  pool,
  title,
  chapters,
  onExit,
}: {
  /** halaman sumber soal */
  pool: number[]
  title: string
  chapters: ChapterInfo[]
  onExit: () => void
}) {
  const qc = useQueryClient()
  const qariId = useBelajarProgress((s) => s.hafalanQari)
  const pages = useHifz((s) => s.pages)
  const flagPageForReview = useHifz((s) => s.flagPageForReview)
  const [round, setRound] = useState(0)
  const [question, setQuestion] = useState<Question | null>(null)
  const [error, setError] = useState(false)
  const [revealed, setRevealed] = useState(false)
  const [results, setResults] = useState<Array<{ q: Question; ok: boolean }>>([])
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const used = useRef(new Set<string>())

  const surahName = (n: number) => chapters.find((c) => c.id === n)?.name ?? `Surat ${n}`
  const getPage = (p: number) => qc.fetchQuery({ queryKey: ["mushaf-page", p], queryFn: () => fetchPage(p), staleTime: 30 * DAY })
  const getAudio = (p: number) =>
    qc.fetchQuery({ queryKey: ["mushaf-page-audio", qariId, p], queryFn: () => fetchPageAudio(qariId, p), staleTime: 30 * DAY })

  const play = async (q: Question, key: string) => {
    try {
      const url = (await getAudio(q.page))[key]
      if (!url) return
      const el = audioRef.current ?? new Audio()
      audioRef.current = el
      el.src = url
      await el.play()
    } catch {
      /* audio gagal / diblokir: tes tetap bisa jalan */
    }
  }

  // Buat soal baru tiap ronde
  useEffect(() => {
    if (results.length >= TEST_LENGTH) return
    let cancelled = false
    setQuestion(null)
    setRevealed(false)
    setError(false)
    ;(async () => {
      for (let attempt = 0; attempt < 12; attempt++) {
        const page = pool[Math.floor(Math.random() * pool.length)]
        let verses: PageVerse[]
        try {
          verses = await getPage(page)
        } catch {
          continue
        }
        // ayat yang punya lanjutan di surat & halaman yang sama, belum pernah ditanyakan di tes ini
        const candidates = verses
          .map((v, i) => i)
          .filter((i) => i + 1 < verses.length && verses[i + 1].surah === verses[i].surah && !used.current.has(verses[i].key))
        if (!candidates.length) continue
        const i = candidates[Math.floor(Math.random() * candidates.length)]
        const q = { page, prev: verses[i], next: verses[i + 1] }
        if (cancelled) return
        used.current.add(q.prev.key)
        setQuestion(q)
        play(q, q.prev.key)
        return
      }
      if (!cancelled) setError(true)
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round])

  useEffect(() => () => audioRef.current?.pause(), [])

  const answer = (ok: boolean) => {
    if (!question) return
    audioRef.current?.pause()
    if (!ok) flagPageForReview(question.page)
    setResults((r) => [...r, { q: question, ok }])
    setRound((n) => n + 1)
  }

  const restart = () => {
    used.current.clear()
    setResults([])
    setRound((n) => n + 1)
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
      <p className="text-right text-sm font-semibold text-white">🎯 Tes Sambung Ayat · {title}</p>
    </div>
  )

  if (results.length >= TEST_LENGTH) {
    const score = results.filter((r) => r.ok).length
    const wrongPages = Array.from(new Set(results.filter((r) => !r.ok).map((r) => r.q.page))).sort((a, b) => a - b)
    const scheduled = wrongPages.filter((p) => pages[p])
    return (
      <div className="space-y-4">
        {header}
        <div className="space-y-3 rounded-3xl bg-white p-6 text-center shadow-lg" role="status">
          <p className="text-2xl font-bold text-gray-900">
            {score === TEST_LENGTH ? "MasyaAllah, semua tersambung! 🎉" : score >= 3 ? "Bagus, terus murāja'ah 💪" : "Ayo diulang lagi 🤲"}
          </p>
          <p className="text-lg text-gray-700">
            Benar <b>{score}</b> dari {TEST_LENGTH}
          </p>
          <ul className="space-y-1 text-left text-sm text-gray-700">
            {results.map((r, i) => (
              <li key={i} className="flex items-center gap-2">
                {r.ok ? <Check className="h-4 w-4 text-green-600" /> : <X className="h-4 w-4 text-rose-600" />}
                {surahName(r.q.next.surah)} ayat {r.q.next.ayah} · Hal. {r.q.page}
              </li>
            ))}
          </ul>
          {scheduled.length > 0 && (
            <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Masuk murāja&apos;ah hari ini: {scheduled.map((p) => `Hal. ${p}`).join(", ")}
            </p>
          )}
          {wrongPages.length > scheduled.length && (
            <p className="text-xs text-gray-500">Halaman yang belum pernah disetor tidak masuk jadwal. Setor dulu agar terjadwal.</p>
          )}
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <button type="button" onClick={restart} className="rounded-full bg-green-600 px-6 py-3 font-semibold text-white hover:bg-green-700">
              Tes lagi
            </button>
            <button type="button" onClick={onExit} className="rounded-full border-2 border-gray-200 px-6 py-3 font-semibold text-gray-700">
              Selesai
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {header}
      <div className="flex gap-1.5" aria-label={`Soal ${results.length + 1} dari ${TEST_LENGTH}`}>
        {Array.from({ length: TEST_LENGTH }, (_, i) => (
          <span
            key={i}
            className={`h-2 flex-1 rounded-full ${
              i < results.length ? (results[i].ok ? "bg-green-400" : "bg-rose-400") : i === results.length ? "bg-white" : "bg-white/30"
            }`}
          />
        ))}
      </div>

      {error ? (
        <div className="rounded-3xl bg-white p-6 text-center shadow-lg">
          <p className="text-red-600">Gagal memuat soal. Periksa internet.</p>
          <button type="button" onClick={() => setRound((n) => n + 1)} className="mt-3 rounded-full bg-green-600 px-5 py-2 font-semibold text-white">
            Coba lagi
          </button>
        </div>
      ) : !question ? (
        <div className="rounded-3xl bg-white p-6 text-center text-gray-500 shadow-lg">Menyiapkan soal...</div>
      ) : (
        <>
          <div className="rounded-3xl bg-white p-4 shadow-lg">
            <div className="flex items-center justify-between gap-2 text-sm text-gray-500">
              <span>
                Surat {surahName(question.prev.surah)} · ayat {question.prev.ayah}
              </span>
              <span>
                Hal. {question.page} · Juz {juzOfPage(question.page)}
              </span>
            </div>
            <p dir="rtl" className="font-tertiary pb-[0.3em] pt-[0.5em] text-right text-3xl leading-[2.2] text-gray-900">
              {question.prev.words.join(" ")} <span className="text-green-700">﴿{question.prev.end}﴾</span>
            </p>
            <button
              type="button"
              onClick={() => play(question, question.prev.key)}
              className="inline-flex items-center gap-1.5 rounded-full bg-green-50 px-4 py-2 text-sm font-semibold text-green-800"
            >
              <Volume2 className="h-4 w-4" /> Dengar ayat ini
            </button>
          </div>

          <div className="rounded-3xl bg-white p-4 shadow-lg">
            <p className="font-semibold text-gray-800">
              {revealed ? `Jawaban: ayat ${question.next.ayah}` : `Lanjutkan ayat ${question.next.ayah} dari hafalan Anda`}
            </p>
            <p
              dir="rtl"
              className="font-tertiary pb-[0.3em] pt-[0.5em] text-right text-3xl leading-[2.2] text-gray-900"
              aria-hidden={!revealed}
              data-testid="jawaban"
            >
              {question.next.words.map((w, i) =>
                revealed ? (
                  <span key={i}>{w} </span>
                ) : (
                  <span key={i}>
                    <span className="inline-block rounded-lg bg-gray-200 px-1 align-middle leading-[1.1] text-transparent">{w}</span>{" "}
                  </span>
                ),
              )}
              <span className="text-green-700">﴿{question.next.end}﴾</span>
            </p>
            {!revealed ? (
              <button
                type="button"
                onClick={() => {
                  setRevealed(true)
                  play(question, question.next.key)
                }}
                className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-full bg-green-600 py-3 font-semibold text-white hover:bg-green-700"
              >
                <Eye className="h-5 w-5" /> Lihat jawaban
              </button>
            ) : (
              <div className="mt-2 space-y-2">
                <p className="text-center text-sm text-gray-600">Apakah bacaan Anda tadi benar?</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => answer(true)}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-green-600 py-3 font-bold text-white"
                  >
                    <Check className="h-5 w-5" /> Benar
                  </button>
                  <button
                    type="button"
                    onClick={() => answer(false)}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-rose-500 py-3 font-bold text-white"
                  >
                    <X className="h-5 w-5" /> Salah / lupa
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
