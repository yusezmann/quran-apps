import { test, expect } from "@playwright/test"
import { matchRecitation, normalizeArabic } from "../lib/quran/recite-match"

const words = (s: string) => s.split(" ")

test("normalisasi rasm Utsmani ke ejaan biasa", () => {
  expect(normalizeArabic("ٱلرَّحْمَـٰنِ")).toBe("الرحمن")
  expect(normalizeArabic("ذَٰلِكَ")).toBe("ذلك")
  expect(normalizeArabic("ٱعْبُدُوا۟")).toBe("اعبدوا")
  expect(normalizeArabic("الصلاة")).toBe("الصلاه")
})

test("bacaan lengkap → semua kata cocok (termasuk beda rasm)", () => {
  const ayah = words("ٱلَّذِينَ يُؤْمِنُونَ بِٱلْغَيْبِ وَيُقِيمُونَ ٱلصَّلَوٰةَ وَمِمَّا رَزَقْنَـٰهُمْ يُنفِقُونَ")
  const got = matchRecitation(ayah, "الذين يؤمنون بالغيب ويقيمون الصلاة ومما رزقناهم ينفقون")
  expect(got.size).toBe(ayah.length)
})

test("kata terlewat / salah ditandai tidak cocok", () => {
  const ayah = words("ٱلَّذِينَ يُؤْمِنُونَ بِٱلْغَيْبِ وَيُقِيمُونَ ٱلصَّلَوٰةَ وَمِمَّا رَزَقْنَـٰهُمْ يُنفِقُونَ")
  const got = matchRecitation(ayah, "الذين يؤمنون ويقيمون الصلاة ومما رزقناهم يعملون")
  expect(Array.from({ length: ayah.length }, (_, i) => i).filter((i) => !got.has(i))).toEqual([2, 7])
})

test("kata digabung/dipisah oleh pengenal suara tetap cocok", () => {
  const ayah = words("يَـٰٓأَيُّهَا ٱلنَّاسُ ٱعْبُدُوا۟ رَبَّكُمُ")
  expect(matchRecitation(ayah, "يا أيها الناس اعبدوا ربكم").size).toBe(4)
  expect(matchRecitation(words("قُلْ أَعُوذُ بِرَبِّ ٱلنَّاسِ"), "قل أعوذ برب الناس").size).toBe(4)
})

test("kata mirip (يلد / يولد): yang terlewat tetap ditandai dengan tepat", () => {
  const got = matchRecitation(words("لَمْ يَلِدْ وَلَمْ يُولَدْ"), "لم ولم يولد")
  expect([0, 1, 2, 3].filter((i) => !got.has(i))).toEqual([1])
})

test("ucapan kosong → tidak ada yang cocok", () => {
  expect(matchRecitation(words("قُلْ هُوَ ٱللَّهُ أَحَدٌ"), "").size).toBe(0)
})
