import { SpeechRecognition as NativeSR } from "@capacitor-community/speech-recognition"
import type { PluginListenerHandle } from "@capacitor/core"
import type { SpeechRecognitionLike } from "./recite-match"

/**
 * Pengenalan suara bawaan Android (APK) dengan antarmuka yang sama seperti Web Speech API,
 * supaya komponen tes tidak perlu tahu bedanya.
 *
 * SpeechRecognizer Android tidak "continuous": ia berhenti sendiri setelah jeda (napas, waqaf)
 * dan error-nya tidak sampai ke JS saat partialResults aktif. Maka tiap sesi berhenti kita
 * simpan teksnya lalu mulai sesi baru — sampai pengguna menekan "Selesai membaca".
 */
export class NativeSpeechRecognition implements SpeechRecognitionLike {
  lang = "ar-SA"
  continuous = true
  interimResults = true
  onresult: SpeechRecognitionLike["onresult"] = null
  onend: SpeechRecognitionLike["onend"] = null
  onerror: SpeechRecognitionLike["onerror"] = null

  private segments: string[] = [] // teks sesi-sesi yang sudah selesai
  private current = "" // teks sementara sesi yang sedang berjalan
  private active = false
  private ended = false
  private restarting = false
  private handles: PluginListenerHandle[] = []
  private poll: ReturnType<typeof setInterval> | null = null
  private segmentStart = 0
  private quickFails = 0 // sesi kosong yang langsung berhenti berturut-turut → pengenal suara bermasalah

  /** `plugin` bisa diganti (tes unit); bawaan = plugin Capacitor. */
  constructor(private sr: Pick<typeof NativeSR, "available" | "checkPermissions" | "requestPermissions" | "addListener" | "start" | "stop" | "isListening"> = NativeSR) {}

  start() {
    this.active = true
    void this.begin()
  }

  stop() {
    if (!this.active) return
    this.active = false
    void this.sr.stop().catch(() => {})
    // beri waktu hasil akhir sesi terakhir datang
    setTimeout(() => this.finish(), 700)
  }

  abort() {
    this.active = false
    void this.sr.stop().catch(() => {})
    this.finish()
  }

  private emit() {
    const text = [...this.segments, this.current].filter(Boolean).join(" ")
    this.onresult?.({ results: [[{ transcript: text }]] })
  }

  private fail(error: string) {
    this.active = false
    this.onerror?.({ error })
    this.finish()
  }

  private finish() {
    if (this.ended) return
    this.ended = true
    if (this.poll) clearInterval(this.poll)
    this.handles.forEach((h) => void h.remove())
    this.handles = []
    this.onend?.()
  }

  private async begin() {
    try {
      const { available } = await this.sr.available()
      if (!available) return this.fail("service-not-allowed")
      let perm = await this.sr.checkPermissions()
      if (perm.speechRecognition !== "granted") perm = await this.sr.requestPermissions()
      if (perm.speechRecognition !== "granted") return this.fail("not-allowed")
      if (!this.active) return this.finish()

      this.handles.push(
        await this.sr.addListener("partialResults", (d) => {
          const text = d.matches?.[0]
          if (!text || this.ended) return
          this.current = text
          this.emit()
        }),
        await this.sr.addListener("listeningState", (d) => {
          if (d.status === "stopped") this.nextSegment(600)
        }),
      )
      // Sesi yang berakhir karena error (mis. diam terlalu lama) tidak memberi kabar: cek berkala.
      this.poll = setInterval(async () => {
        if (!this.active || this.restarting) return
        const { listening } = await this.sr.isListening().catch(() => ({ listening: true }))
        if (!listening) this.nextSegment(600)
      }, 1200)

      await this.listen()
    } catch {
      this.fail("unavailable")
    }
  }

  private async listen() {
    this.segmentStart = Date.now()
    await this.sr.start({ language: this.lang, partialResults: true, popup: false, maxResults: 1 })
  }

  private nextSegment(delay: number) {
    if (!this.active || this.restarting) return
    this.restarting = true
    setTimeout(async () => {
      if (this.current) {
        this.segments.push(this.current)
        this.quickFails = 0
      } else if (Date.now() - this.segmentStart < 2000) {
        this.quickFails++
      }
      this.current = ""
      if (this.quickFails >= 3) {
        this.restarting = false
        return this.fail("unavailable")
      }
      if (!this.active) return (this.restarting = false)
      try {
        await this.listen()
      } catch {
        this.restarting = false
        return this.fail("unavailable")
      }
      this.restarting = false
    }, delay)
  }
}
