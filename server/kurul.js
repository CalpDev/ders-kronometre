// Kurul görevlerinden "D2K3 Slaytlar" widget'ındaki hesapların aynısı (Anki hariç).
import { dayOf, iso, parseIso } from "./days.js";

export const SUBJECTS = ["Anatomi", "Histoloji", "Fizyoloji", "Biyokimya", "Mikrobiyoloji", "LAB"];
const clean = s => String(s ?? "").replace(/^\s*(\([^)]*\)\s*)+/, "").trim();
/** Ders adı verilmemişse başlıktan bulunur: "Anatomi 5" → Anatomi. */
export const subjectOf = title => {
  const word = clean(title).split(/[\s-]/)[0].toLocaleLowerCase("tr");
  return SUBJECTS.find(x => x.toLocaleLowerCase("tr") === word) ?? "Other";
};

/** Önce derse göre (SUBJECTS sırası, sonra diğerleri), ders içinde ders numarasına göre: Anatomi 2, 9, 10. */
const rank = t => { const i = SUBJECTS.indexOf(t.subject); return i < 0 ? SUBJECTS.length : i; };
const bySubject = (a, b) => rank(a) - rank(b) || a.subject.localeCompare(b.subject, "tr") || clean(a.title).localeCompare(clean(b.title), "tr", { numeric: true }) || a.id - b.id;

/**
 * Widget'ın bütün sayfaları.
 * settings: { name, exam, target }, tasks: [{ id, title, topic, subject, slides, due, completedAt }]
 */
export function kurulOf(settings, tasks, now, zone) {
  const today = dayOf(now, zone), exam = parseIso(settings.exam), target = parseIso(settings.target);
  const opened = tasks.filter(t => t.completedAt == null), closed = tasks.filter(t => t.completedAt != null);
  const goal = target != null && today < target ? target : exam;
  const subs = new Map(SUBJECTS.map(name => [name, { name, done: 0, total: 0 }])), log = new Map();
  const add = (task, isDone) => {
    const n = task.slides; if (!n) return;
    const name = task.subject, e = subs.get(name) ?? { name, done: 0, total: 0 };
    subs.set(name, e); e.total += n;
    if (!isDone) return;
    e.done += n;
    const day = dayOf(task.completedAt, zone), key = `${name}|${day}`;
    log.set(key, [name, (log.get(key)?.[1] ?? 0) + n, day]);
  };
  opened.forEach(t => add(t, false)); closed.forEach(t => add(t, true));
  const list = [...subs.values()].filter(e => e.total), all = [...log.values()];
  const done = list.reduce((a, e) => a + e.done, 0), total = list.reduce((a, e) => a + e.total, 0);

  // İlk biten dersin bir gün öncesinden hedefe kadar, güne göre kalan slaytın oranı.
  const start = all.length ? Math.min(today, Math.min(...all.map(x => x[2])) - 1) : today;
  const end = goal == null ? Math.max(today + 1, start + 14) : Math.max(goal, start + 1);
  const days = goal == null ? null : goal - today;
  const burn = (name, d, t) => {
    const mine = all.filter(x => !name || x[0] === name), points = [];
    for (let k = start; k <= Math.min(today, end); k++)
      points.push([(k - start) / (end - start), t ? 1 - mine.reduce((a, x) => a + (x[2] <= k ? x[1] : 0), 0) / t : 1]);
    const plan = t * Math.max(0, end - today) / (end - start), left = t - d;
    return { name: name ?? "", done: d, total: t, left, daily: left && days > 0 ? Math.ceil(left / days) : 0, ahead: goal == null ? null : Math.round(plan - left), points };
  };

  const open = opened.map(({ completedAt, ...t }) => { const day = parseIso(t.due); return { ...t, late: day != null && day < today, day }; })
    .sort(bySubject);
  // Bugün ve gecikenler; yoksa en yakın gün; hiç tarih yoksa sıradaki dersler.
  const dueNow = open.filter(t => t.day != null && t.day <= today), later = open.filter(t => t.day != null && t.day > today);
  const near = dueNow.length || !later.length ? null : Math.min(...later.map(t => t.day));
  const rows = dueNow.length ? dueNow : near != null ? later.filter(t => t.day === near) : open.slice(0, 10);

  const per = new Map(); all.forEach(([, n, d]) => per.set(d, (per.get(d) ?? 0) + n));
  const first = per.size ? Math.min(...per.keys()) : today, span = Math.max(1, today - first + 1), pace = done / span, left = total - done;
  const finish = left && pace > 0 ? today + Math.ceil(left / pace) : null, best = [...per].sort((a, b) => b[1] - a[1])[0];
  const from = Math.max(first, today - 13), lessons = closed.filter(t => t.slides).length;
  const strip = ({ day, ...t }) => t;
  return {
    at: now, title: settings.name, exam: exam == null ? null : iso(exam), target: target == null ? null : iso(target), total, done, left,
    toTarget: target == null ? null : target - today, toExam: exam == null ? null : exam - today,
    start: iso(start), end: iso(end), hasGoal: goal != null,
    burns: [burn(null, done, total), ...list.map(e => burn(e.name, e.done, e.total))],
    today: { mode: dueNow.length ? "bugun" : near != null ? "yakin" : rows.length ? "sirada" : "bos", day: near == null ? null : iso(near), slides: rows.reduce((a, t) => a + t.slides, 0), tasks: rows.map(strip) },
    open: open.map(strip),
    closed: closed.sort(bySubject),
    stats: {
      pace: Math.round(pace), need: left && days > 0 ? Math.ceil(left / days) : 0,
      finish: finish == null ? null : iso(finish), late: finish != null && goal != null && finish > goal,
      best: best ? { day: iso(best[0]), n: best[1] } : null, workedDays: per.size, span,
      lessonsDone: lessons, lessonsAll: lessons + opened.filter(t => t.slides).length,
      bars: Array.from({ length: Math.max(7, today - from + 1) }, (_, i) => ({ day: iso(from + i), n: per.get(from + i) ?? 0 })),
    },
  };
}
