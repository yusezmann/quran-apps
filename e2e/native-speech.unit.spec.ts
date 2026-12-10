import { test, expect } from "@playwright/test"
import { NativeSpeechRecognition } from "../lib/quran/native-speech"

/** Plugin palsu meniru perilaku SpeechRecognizer Android lewat @capacitor-community/speech-recognition. */
function fakePlugin(opts: { granted?: boolean; available?: boolean } = {}) {
  const listeners: Record<string, ((d: unknown) => void)[]> = {}
  const state = { listening: false, starts: 0, stops: 0 }
  const plugin = {
    available: async () => ({ available: opts.available ?? true }),
    checkPermissions: async () => ({ speechRecognition: "prompt" as const }),
    requestPermissions: async () => ({ speechRecognition: (opts.granted ?? true) ? ("granted" as const) : ("denied" as const) }),
    addListener: async (name: string, fn: (d: unknown) => void) => {
      ;(listeners[name] ??= []).push(fn)
      return { remove: async () => void (listeners[name] = listeners[name].filter((f) => f !== fn)) }
    },
    start: async () => {
      state.starts++
      state.listening = true
      return {}
    },
    stop: async () => {
      state.stops++
      state.listening = false
    },
    isListening: async () => ({ listening: state.listening }),
  }
  const fire = (name: string, d: unknown) => (listeners[name] ?? []).forEach((f) => f(d))
  return { plugin: plugin as never, state, fire }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

function session(plugin: never) {
  const rec = new NativeSpeechRecognition(plugin)
  const log = { transcript: "", errors: [] as string[], ended: false }
  rec.onresult = (e) => (log.transcript = Array.from(e.results).map((r) => r[0].transcript).join(" "))
  rec.onerror = (e) => log.errors.push(e.error)
  rec.onend = () => (log.ended = true)
  return { rec, log }
}

test("menyambung beberapa sesi Android (berhenti saat jeda napas) jadi satu bacaan", async () => {
  const { plugin, state, fire } = fakePlugin()
  const { rec, log } = session(plugin)
  rec.start()
  await wait(50)
  expect(state.starts).toBe(1)

  fire("partialResults", { matches: ["قل هو"] })
  expect(log.transcript).toBe("قل هو")
  // jeda: Android mengakhiri sesi, hasil akhir datang sesudahnya
  state.listening = false
  fire("listeningState", { status: "stopped" })
  fire("partialResults", { matches: ["قل هو الله"] })
  await wait(800)
  expect(state.starts).toBe(2) // otomatis mendengar lagi

  fire("partialResults", { matches: ["احد"] })
  expect(log.transcript).toBe("قل هو الله احد")

  rec.stop()
  fire("partialResults", { matches: ["احد الله الصمد"] }) // hasil akhir setelah tombol Selesai
  await wait(800)
  expect(log.ended).toBe(true)
  expect(log.errors).toEqual([])
  expect(log.transcript).toBe("قل هو الله احد الله الصمد")
  expect(state.starts).toBe(2) // tidak mulai lagi setelah selesai
})

test("izin mikrofon ditolak → error not-allowed, tanpa mendengar", async () => {
  const { plugin, state } = fakePlugin({ granted: false })
  const { rec, log } = session(plugin)
  rec.start()
  await wait(50)
  expect(log.errors).toEqual(["not-allowed"])
  expect(log.ended).toBe(true)
  expect(state.starts).toBe(0)
})

test("pengenal suara tidak tersedia di HP → error", async () => {
  const { plugin } = fakePlugin({ available: false })
  const { rec, log } = session(plugin)
  rec.start()
  await wait(50)
  expect(log.errors).toEqual(["service-not-allowed"])
  expect(log.ended).toBe(true)
})

test("sesi kosong yang langsung gagal berulang → berhenti dengan error, tidak berputar terus", async () => {
  test.setTimeout(20_000)
  const { plugin, state } = fakePlugin()
  // tiap sesi langsung gagal (mis. bahasa Arab tidak tersedia): listening langsung false

  const p = plugin as unknown as { start: () => Promise<object> }
  p.start = async () => {
    state.starts++
    state.listening = false
    return {}
  }
  const { rec, log } = session(plugin)
  rec.start()
  for (let i = 0; i < 40 && !log.ended; i++) await wait(250)
  expect(log.errors).toEqual(["unavailable"])
  expect(log.ended).toBe(true)
  const starts = state.starts
  await wait(2000)
  expect(state.starts).toBe(starts)
})

test("abort (keluar dari tes) langsung selesai", async () => {
  const { plugin, state } = fakePlugin()
  const { rec, log } = session(plugin)
  rec.start()
  await wait(50)
  rec.abort()
  expect(log.ended).toBe(true)
  expect(state.stops).toBe(1)
})
