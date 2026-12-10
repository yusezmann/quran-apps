import { test, expect } from "@playwright/test"
import { dailyPlan, mapStatus } from "../lib/belajar/daily"
import type { SurahHifz } from "../lib/belajar/hifz"

const on = "2026-12-10"
const order = [1, 114, 113, 112, 111, 110, 109, 108]
const h = (level: number, due: string, last?: string): SurahHifz => ({
  level,
  due,
  history: last ? [{ date: last, grade: "lancar", mistakes: 0 }] : [],
})

test("anak baru mulai: hanya sabaq = surat pertama yang belum hafal", () => {
  expect(dailyPlan(order, [], {}, {}, on)).toEqual([{ surah: 1, kind: "baru", done: false }])
  expect(dailyPlan(order, [1], {}, {}, on)).toEqual([{ surah: 114, kind: "baru", done: false }])
})

test("sabaq = surat belum-hafal yang terakhir dilatih (anak boleh mulai dari An-Nas)", () => {
  expect(dailyPlan(order, [], {}, { 114: "2026-12-08", 113: "2026-12-09" }, on)[0]).toEqual({ surah: 113, kind: "baru", done: false })
  expect(dailyPlan(order, [113], {}, { 114: "2026-12-08", 113: "2026-12-09" }, on)[0].surah).toBe(114)
  // setoran "Ragu" juga dihitung sebagai latihan; surat itu tidak masuk daftar murāja'ah
  const plan = dailyPlan(order, [], { 112: h(1, "2026-12-01", "2026-12-07") }, {}, on)
  expect(plan).toEqual([{ surah: 112, kind: "baru", done: false }])
})

test("sabaq selesai bila sudah dilatih sampai akhir hari ini", () => {
  expect(dailyPlan(order, [1], {}, { 114: on }, on)[0]).toEqual({ surah: 114, kind: "baru", done: true })
  expect(dailyPlan(order, [1], {}, { 114: "2026-12-09" }, on)[0].done).toBe(false)
})

test("murāja'ah: sabqi (tingkat ≤2) maks 3, manzil (tingkat ≥3) maks 2, yang paling terlambat dulu", () => {
  const hifz = {
    1: h(4, "2026-12-01"),
    114: h(1, "2026-12-10"),
    113: h(2, "2026-12-08"),
    112: h(0, "2026-12-09"),
    111: h(1, "2026-12-05"),
    110: h(3, "2026-12-09"),
    109: h(5, "2026-12-03"),
    108: h(2, "2026-12-20"), // belum waktunya
  }
  const memorized = [1, 114, 113, 112, 111, 110, 109, 108]
  const plan = dailyPlan(order, memorized, hifz, {}, on)
  expect(plan.filter((p) => p.kind === "baru")).toEqual([]) // semua sudah hafal
  expect(plan.filter((p) => p.kind === "ulang-baru").map((p) => p.surah)).toEqual([111, 113, 112])
  expect(plan.filter((p) => p.kind === "ulang-lama").map((p) => p.surah)).toEqual([1, 109])
})

test("setelah disetor hari ini, surat tetap di rencana dengan centang (kuota tidak bertambah)", () => {
  const hifz = { 114: h(2, "2026-12-13", on), 113: h(1, "2026-12-09"), 112: h(1, "2026-12-09"), 111: h(1, "2026-12-09") }
  const plan = dailyPlan(order, [1, 114, 113, 112, 111], hifz, {}, on)
  const sabqi = plan.filter((p) => p.kind === "ulang-baru")
  expect(sabqi).toHaveLength(3)
  expect(sabqi[0]).toEqual({ surah: 114, kind: "ulang-baru", done: true })
})

test("peta hafalan: belum / sedang / hafal / ulang", () => {
  const hifz = { 114: h(2, "2026-12-13"), 113: h(1, "2026-12-09") }
  expect(mapStatus(112, [], hifz, on)).toBe("belum")
  expect(mapStatus(112, [], hifz, on, 112)).toBe("sedang")
  expect(mapStatus(114, [114], hifz, on)).toBe("hafal")
  expect(mapStatus(113, [113], hifz, on)).toBe("ulang")
})
