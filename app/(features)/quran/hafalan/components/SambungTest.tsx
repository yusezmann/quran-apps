"use client"

import { useEffect, useRef, useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Capacitor } from "@capacitor/core"
import { ArrowLeft, Check, Eye, Mic, Square, Volume2, X } from "lucide-react"
import { fetchPage, fetchPageAudio, juzOfPage, type ChapterInfo, type PageVerse } from "@/lib/quran/mushaf"
import { getSpeechRecognition, matchRecitation, type SpeechRecognitionLike } from "@/lib/quran/recite-match"
import { NativeSpeechRecognition } from "@/lib/quran/native-speech"
import { useBelajarProgress } from "@/lib/belajar/progress"
import { useHifz } from "@/lib/belajar/hifz"

const DAY = 24 * 60 * 60 * 1000
export const TEST_LENGTH = 5

interface Question {
  page: number
  prev: PageVerse
  next: PageVerse
}

type Judge = "sendiri" | "penyimak"

/**
 * Tes sambung ayat ala ustadz: satu ayat acak dibacakan, penghafal melanjutkan ayat berikutnya dari ingatan.
 * Penilaian per kata, dengan tiga cara:
 * - Sendiri: buka jawaban kata demi kata sambil membaca, lalu ketuk kata yang tadi salah.
 * - Suara: bacaan didengar (Web Speech API di browser, SpeechRecognizer Android di APK; ar-SA) & dicocokkan per kata — bisa dikoreksi dengan mengetuk.
 * - Penyimak: orang lain memegang HP, melihat jawaban, & mengetuk kata yang salah.
 * Ada kata salah → halaman masuk murāja'ah hari ini & kata dicatat sebagai kata yang sering salah.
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
  const addMistakes = useHifz((s) => s.addMistakes)
  const [judge, setJudge] = useState<Judge>("sendiri")
  const [round, setRound] = useState(0)
  const [question, setQuestion] = useState<Question | null>(null)
  const [error, setError] = useState(false)
  /** jumlah kata jawaban yang sudah dibuka (mode sendiri) */
  const [shown, setShown] = useState(0)
  const [wrong, setWrong] = useState<Set<number>>(() => new Set())
  const [listening, setListening] = useState(false)
  /** kata yang terdengar cocok (mode suara); null = mode suara tidak dipakai di soal ini */
  const [heard, setHeard] = useState<Set<number> | null>(null)
  const [heardText, setHeardText] = useState("") // teks yang ditangkap pengenal suara, ditampilkan agar bisa dicek
  const [speechError, setSpeechError] = useState<string | null>(null)
  const [results, setResults] = useState<Array<{ q: Question; wrong: number }>>([])
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const recRef = useRef<SpeechRecognitionLike | null>(null)
  const used = useRef(new Set<string>())
  const [speechSupported, setSpeechSupported] = useState(false)

  // WebView APK tidak punya Web Speech API → di Android pakai pengenal suara bawaan HP (plugin)
  const speechImpl = () => (Capacitor.getPlatform() === "android" ? NativeSpeechRecognition : Capacitor.isNativePlatform() ? null : getSpeechRecognition())

  useEffect(() => {
    setSpeechSupported(!!speechImpl())
  }, [])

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

  const stopListening = () => {
    recRef.current?.abort()
    recRef.current = null
    setListening(false)
  }

  // Buat soal baru tiap ronde
  useEffect(() => {
    if (results.length >= TEST_LENGTH) return
    let cancelled = false
    setQuestion(null)
    setShown(0)
    setWrong(new Set())
    setHeard(null)
    setHeardText("")
    setSpeechError(null)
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

  useEffect(
    () => () => {
      audioRef.current?.pause()
      recRef.current?.abort()
    },
    [],
  )

  const total = question?.next.words.length ?? 0
  const allShown = judge === "penyimak" || shown >= total

  const revealTo = (n: number) => {
    if (!question) return
    const to = Math.min(total, n)
    setShown(to)
    if (to >= total) play(question, question.next.key)
  }

  const startListening = () => {
    const SR = speechImpl()
    if (!SR || !question) return
    audioRef.current?.pause()
    const words = question.next.words
    const rec = new SR()
    rec.lang = "ar-SA"
    rec.continuous = true
    rec.interimResults = true
    let transcript = ""
    let failed = false
    rec.onresult = (e) => {
      transcript = Array.from(e.results)
        .map((r) => r[0].transcript)
        .join(" ")
      setHeard(matchRecitation(words, transcript))
      setHeardText(transcript.trim())
    }
    rec.onerror = (e) => {
      if (e.error === "aborted" || e.error === "no-speech") return
      failed = true
      if (e.error === "not-allowed") setSpeechError("Izin mikrofon ditolak. Izinkan mikrofon untuk aplikasi ini, lalu coba lagi.")
      else if (e.error === "service-not-allowed" || e.error === "unavailable")
        setSpeechError(
          Capacitor.isNativePlatform()
            ? "Pengenal suara HP tidak bisa dipakai. Pastikan aplikasi Google terpasang & ada internet, atau nilai manual."
            : "Izin mikrofon ditolak. Izinkan mikrofon di browser.",
        )
      else if (e.error === "network") setSpeechError("Pengenalan suara butuh internet.")
      else setSpeechError("Suara tidak dikenali. Coba lagi atau nilai manual.")
    }
    rec.onend = () => {
      if (recRef.current !== rec) return
      recRef.current = null
      setListening(false)
      if (failed) {
        // gagal (izin/jaringan): kembali ke soal, jangan menilai
        setHeard(null)
        return
      }
      if (!transcript.trim()) {
        // tidak ada suara yang tertangkap sama sekali: jangan anggap semua kata salah
        setHeard(null)
        setSpeechError("Suara tidak terdengar. Dekatkan HP lalu coba lagi, atau nilai manual.")
        return
      }
      // selesai: buka semua; kata yang tidak terdengar ditandai salah (bisa dikoreksi)
      const matched = matchRecitation(words, transcript)
      setHeard(matched)
      setWrong(new Set(words.map((_, i) => i).filter((i) => !matched.has(i))))
      setShown(words.length)
    }
    recRef.current = rec
    setHeard(new Set())
    setHeardText("")
    setSpeechError(null)
    setListening(true)
    try {
      rec.start()
    } catch {
      stopListening()
      setSpeechError("Mikrofon tidak bisa dipakai.")
    }
  }

  const toggleWrong = (i: number) =>
    setWrong((w) => {
      const next = new Set(w)
      if (next.has(i)) next.delete(i)
      else next.add(i)
      return next
    })

  const submit = (wrongSet: Set<number>) => {
    if (!question) return
    audioRef.current?.pause()
    stopListening()
    if (wrongSet.size) {
      flagPageForReview(question.page)
      addMistakes(
        Array.from(wrongSet).map((i) => ({ verseKey: question.next.key, word: i, text: question.next.words[i] })),
      )
    }
    setResults((r) => [...r, { q: question, wrong: wrongSet.size }])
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
        onClick={() => {
          stopListening()
          onExit()
        }}
        className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-semibold text-gray-700 shadow hover:bg-gray-50"
      >
        <ArrowLeft className="h-4 w-4" /> Kembali
      </button>
      <p className="text-right text-sm font-semibold text-white">🎯 Tes Sambung Ayat · {title}</p>
    </div>
  )

  if (results.length >= TEST_LENGTH) {
    const score = results.filter((r) => r.wrong === 0).length
    const wrongPages = Array.from(new Set(results.filter((r) => r.wrong > 0).map((r) => r.q.page))).sort((a, b) => a - b)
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
                {r.wrong === 0 ? <Check className="h-4 w-4 shrink-0 text-green-600" /> : <X className="h-4 w-4 shrink-0 text-rose-600" />}
                <span>
                  {surahName(r.q.next.surah)} ayat {r.q.next.ayah} · Hal. {r.q.page}
                  {r.wrong > 0 && <span className="text-rose-600"> · {r.wrong} kata salah</span>}
                </span>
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
              i < results.length ? (results[i].wrong === 0 ? "bg-green-400" : "bg-rose-400") : i === results.length ? "bg-white" : "bg-white/30"
            }`}
          />
        ))}
      </div>

      {/* Siapa yang menilai */}
      <div className="grid grid-cols-2 gap-1 rounded-full bg-white p-1 text-sm shadow" role="group" aria-label="Siapa yang menilai">
        {(
          [
            ["sendiri", "🙋 Dinilai sendiri"],
            ["penyimak", "👂 Ada penyimak"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={judge === value}
            onClick={() => {
              stopListening()
              setJudge(value)
              setShown(0)
              setWrong(new Set())
              setHeard(null)
            }}
            className={`rounded-full py-2 font-semibold ${judge === value ? "bg-green-600 text-white shadow" : "text-gray-600 hover:bg-gray-50"}`}
          >
            {label}
          </button>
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
              {judge === "penyimak"
                ? `Untuk penyimak · ayat ${question.next.ayah}`
                : allShown
                  ? `Jawaban: ayat ${question.next.ayah}`
                  : `Lanjutkan ayat ${question.next.ayah} dari hafalan Anda`}
            </p>
            <p className="mt-0.5 text-xs leading-snug text-gray-500">
              {judge === "penyimak"
                ? "Jangan perlihatkan layar ke penghafal. Simak bacaannya, ketuk kata yang salah atau terlewat, lalu simpan."
                : listening
                  ? "Mendengarkan... bacalah ayatnya. Kata yang terdengar akan muncul."
                  : allShown
                    ? heard
                      ? "Dicek dari suara Anda. Kata merah = tidak terdengar/berbeda. Ketuk kata untuk mengoreksi."
                      : "Ketuk kata yang tadi salah atau terlupa, lalu lanjut."
                    : "Baca dengan suara, lalu buka jawaban kata demi kata untuk mencocokkan (ketuk kotak / Buka 1 kata)."}
            </p>

            <p dir="rtl" className="font-tertiary pb-[0.3em] pt-[0.5em] text-right text-3xl leading-[2.2] text-gray-900" data-testid="jawaban">
              {question.next.words.map((w, i) => {
                const visible = allShown || i < shown || heard?.has(i)
                if (!visible)
                  return (
                    <span key={i}>
                      <button
                        type="button"
                        disabled={listening}
                        onClick={() => revealTo(i + 1)}
                        aria-label={`Buka sampai kata ${i + 1}`}
                        className="inline-block rounded-lg bg-gray-200 px-1 align-middle leading-[1.1] text-transparent hover:bg-gray-300"
                      >
                        {w}
                      </button>{" "}
                    </span>
                  )
                if (!allShown) return <span key={i} className={heard?.has(i) ? "text-green-700" : ""}>{w} </span>
                const isWrong = wrong.has(i)
                return (
                  <span key={i}>
                    <button
                      type="button"
                      onClick={() => toggleWrong(i)}
                      aria-pressed={isWrong}
                      aria-label={`Kata ${i + 1}${isWrong ? " (salah)" : ""}`}
                      className={`rounded-lg px-1 ${isWrong ? "bg-rose-100 text-rose-700 line-through decoration-2" : "hover:bg-gray-100"}`}
                    >
                      {w}
                    </button>{" "}
                  </span>
                )
              })}
              <span className="text-green-700">﴿{question.next.end}﴾</span>
            </p>

            {heardText && (
              <p className="mb-2 rounded-xl bg-gray-50 px-3 py-2 text-xs text-gray-500">
                Terdengar:{" "}
                <span dir="rtl" className="font-tertiary text-base text-gray-700">
                  {heardText}
                </span>
              </p>
            )}
            {speechError && <p className="mb-2 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{speechError}</p>}

            {!allShown ? (
              <div className="mt-2 space-y-2">
                {speechSupported &&
                  (listening ? (
                    <button
                      type="button"
                      onClick={() => recRef.current?.stop()}
                      className="inline-flex min-h-[3.5rem] w-full items-center justify-center gap-2 rounded-2xl bg-rose-500 py-3 font-semibold text-white"
                    >
                      <Square className="h-4 w-4" /> Selesai membaca
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={startListening}
                      className="flex w-full flex-col items-center justify-center rounded-2xl bg-green-600 px-4 py-2.5 leading-tight text-white hover:bg-green-700"
                    >
                      <span className="inline-flex items-center gap-2 font-semibold">
                        <Mic className="h-5 w-5 shrink-0" /> Baca dengan suara
                      </span>
                      <span className="mt-0.5 text-xs text-green-100">dicek otomatis per kata</span>
                    </button>
                  ))}
                {!listening && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => revealTo(shown + 1)}
                      className="whitespace-nowrap rounded-full border-2 border-green-600 py-2.5 text-sm font-semibold text-green-700 hover:bg-green-50 sm:text-base"
                    >
                      Buka 1 kata
                    </button>
                    <button
                      type="button"
                      onClick={() => revealTo(total)}
                      className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full border-2 border-gray-200 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 sm:text-base"
                    >
                      <Eye className="h-4 w-4" /> Lihat jawaban
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-2 grid grid-cols-[1fr_auto] gap-2">
                <button
                  type="button"
                  onClick={() => submit(wrong)}
                  className={`inline-flex items-center justify-center gap-2 rounded-2xl py-3 font-bold text-white ${wrong.size ? "bg-amber-500" : "bg-green-600"}`}
                >
                  {wrong.size ? (
                    <>Simpan · {wrong.size} kata salah</>
                  ) : (
                    <>
                      <Check className="h-5 w-5" /> Benar semua, lanjut
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => submit(new Set(question.next.words.map((_, i) => i)))}
                  className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-rose-500 px-4 py-3 font-bold text-white"
                >
                  <X className="h-5 w-5" /> Lupa
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
