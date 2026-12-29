import test from "node:test";
import assert from "node:assert/strict";
import { statsOf } from "../server/stats.js";
import { kurulOf, subjectOf } from "../server/kurul.js";
import { dayOf, startOf, iso } from "../server/days.js";
const Z = "Europe/Istanbul", at = s => Date.parse(s + "+03:00"), H = 3600000;

test("gün başlangıcı yaz saati geçişinde de doğru", () => {
  for (const [zone, s] of [["Europe/Berlin", "2026-03-29"], ["Europe/Berlin", "2026-10-25"], [Z, "2026-12-29"]]) {
    const day = Date.parse(s) / 86400000, ms = startOf(day, zone);
    assert.equal(dayOf(ms, zone), day); assert.equal(dayOf(ms - 1, zone), day - 1);
  }
});
test("gece yarısını geçen oturum bölünür, mola sayılmaz", () => {
  const s = statsOf([
    { id: 2, subject: "Anatomi", segments: [[at("2026-12-28T23:00:00"), at("2026-12-29T01:00:00")], [at("2026-12-29T02:00:00"), at("2026-12-29T02:30:00")]] },
    { id: 1, subject: "Fizyoloji", segments: [[at("2026-12-27T10:00:00"), at("2026-12-27T13:00:00")]] },
  ], at("2026-12-29T12:00:00"), Z);
  assert.equal(s.today, 1.5 * H); assert.equal(s.week, 2.5 * H); // Pazartesi 28 Aralık
  assert.equal(s.total, 5.5 * H); assert.equal(s.streak, 3);
  assert.deepEqual(s.best, { day: "2026-12-27", ms: 3 * H });
  assert.deepEqual(s.subjects.map(x => [x.name, x.total / H, x.week / H]), [["Fizyoloji", 3, 0], ["Anatomi", 2.5, 2.5]]);
  assert.equal(s.weeks.at(-1).ms, 2.5 * H); assert.equal(s.weeks.at(-2).ms, 3 * H);
  assert.equal(s.sessions[0].ms, 2.5 * H);
});
const settings = { name: "D2K3", exam: "2027-01-15", target: "2027-01-01" };
const task = (id, title, topic, subject, slides, due, completedAt = null) => ({ id, title, topic, subject, slides, due, completedAt });
const tasks = [
  task(1, "Anatomi 5", "Kaslar", "Anatomi", 40, "2026-12-28"), task(2, "LAB 2", "Mikroskop", "LAB", 20, "2026-12-30"),
  task(3, "Kitap al", "", "Other", 0, null), task(4, "Anatomi 4", "Kemik", "Anatomi", 60, null, Date.parse("2026-12-27T21:30:00Z"))];
test("kurul hesabı widget ile aynı", () => {
  const k = kurulOf(settings, tasks, at("2026-12-29T12:00:00"), Z);
  assert.deepEqual([k.total, k.done, k.left, k.toTarget, k.toExam], [120, 60, 60, 3, 17]);
  // İlk iş 28 Aralık'ta (TR) bitti: 27 Aralık - 1 Ocak = 5 gün, plana göre bugün 120*3/5 = 72 kalmalıydı.
  assert.equal(k.burns[0].ahead, 12); assert.equal(k.burns[0].daily, 20);
  assert.deepEqual(k.burns[0].points, [[0, 1], [0.2, 0.5], [0.4, 0.5]]);
  assert.equal(k.today.mode, "bugun"); assert.deepEqual(k.today.tasks.map(t => [t.id, t.late]), [[1, true]]);
  assert.deepEqual([k.stats.pace, k.stats.need, k.stats.lessonsDone, k.stats.lessonsAll], [30, 20, 1, 3]);
});
test("yılbaşından sonra hedef sınav, bugün boşsa en yakın gün, boş liste", () => {
  const k = kurulOf(settings, tasks.slice(1), at("2026-12-29T12:00:00"), Z);
  assert.equal(k.today.mode, "yakin"); assert.equal(k.today.day, "2026-12-30");
  assert.equal(kurulOf(settings, tasks, at("2027-01-02T12:00:00"), Z).end, "2027-01-15");
  assert.equal(kurulOf({ ...settings, exam: null }, [], at("2027-01-02T12:00:00"), Z).today.mode, "bos");
});
test("görevler önce derse, sonra ders numarasına göre sıralanır; bitenlerin hepsi gelir", () => {
  const mixed = [task(1, "LAB 1", "", "LAB", 5, null), task(2, "Anatomi 10 - Mide", "", "Anatomi", 10, null), task(3, "Kitap", "", "Other", 0, null), task(4, "Anatomi 9 - Peritoneum", "", "Anatomi", 93, "2026-12-31"), task(6, "(Gün 2'den) Anatomi 5 - Karaciğer", "", "Anatomi", 119, null), task(5, "Histoloji 1", "", "Histoloji", 50, "2026-12-30")];
  const k = kurulOf(settings, mixed, at("2026-12-29T12:00:00"), Z);
  assert.deepEqual(k.open.map(t => t.id), [6, 4, 2, 5, 1, 3]);
  assert.equal(k.today.day, "2026-12-30"); // En yakın gün sıralamadan bağımsız
  const done = Array.from({ length: 20 }, (_, i) => task(i + 1, `Anatomi ${20 - i}`, "", "Anatomi", 20, null, at("2026-12-28T12:00:00")));
  assert.deepEqual(kurulOf(settings, done, at("2026-12-29T12:00:00"), Z).closed.map(t => t.title), Array.from({ length: 20 }, (_, i) => `Anatomi ${i + 1}`));
});
test("ders başlıktan bulunur", () => assert.deepEqual(["(Gün 1'den) Anatomi 5", "LAB 2", "lab-3", "Kitap al"].map(subjectOf), ["Anatomi", "LAB", "LAB", "Other"]));
