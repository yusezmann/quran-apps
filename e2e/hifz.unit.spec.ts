import { test, expect } from "@playwright/test"
import { addDays, nextSchedule, type SurahHifz } from "../lib/belajar/hifz"

const day = "2026-12-10"
const at = (level: number): SurahHifz => ({ level, due: day, history: [] })

test("jadwal murāja'ah: Lancar naik tingkat dengan jeda 1 → 3 → 7 → 14 → 30 hari", () => {
  expect(nextSchedule(undefined, "lancar", day)).toEqual({ level: 1, due: addDays(day, 1) })
  expect(nextSchedule(at(1), "lancar", day)).toEqual({ level: 2, due: addDays(day, 3) })
  expect(nextSchedule(at(2), "lancar", day)).toEqual({ level: 3, due: addDays(day, 7) })
  expect(nextSchedule(at(3), "lancar", day)).toEqual({ level: 4, due: addDays(day, 14) })
  expect(nextSchedule(at(4), "lancar", day)).toEqual({ level: 5, due: addDays(day, 30) })
  expect(nextSchedule(at(5), "lancar", day)).toEqual({ level: 5, due: addDays(day, 30) }) // batas atas
})

test("jadwal murāja'ah: Ragu tetap di tingkatnya & diulang besok; Lupa kembali ke awal", () => {
  expect(nextSchedule(at(3), "ragu", day)).toEqual({ level: 3, due: "2026-12-11" })
  expect(nextSchedule(at(4), "lupa", day)).toEqual({ level: 0, due: "2026-12-11" })
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01")
})
