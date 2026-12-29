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
 * settings: { name, exam, target, slidesPerDay }, tasks: [{ id, title, topic, subject, slides, due, completedAt, log }]
 * log: yarım ilerleme, [[an, slayt], ...]
 */
export function kurulOf(settings, tasks, now, zone) {
  const today = dayOf(now, zone), exam = parseIso(settings.exam), target = parseIso(settings.target);
  const opened = tasks.filter(t => t.completedAt == null), closed = tasks.filter(t => t.completedAt != null);
  const goal = target != null && today < target ? target : exam;
  const subs = new Map(SUBJECTS.map(name => [name, { name, done: 0, total: 0 }])), log = new Map();
  const add = task => {
    const n = task.slides; if (!n) return;
    const name = task.subject, e = subs.get(name) ?? { name, done: 0, total: 0 };
    subs.set(name, e); e.total += n;
    let sum = 0;
    const put = (at, k) => {
      k = Math.min(k, n - sum);
      if (k <= 0) return;
      const day = dayOf(at, zone), key = `${name}|${day}`;
      sum += k; log.set(key, [name, (log.get(key)?.[1] ?? 0) + k, day]);
    };
    (task.log ?? []).forEach(([at, k]) => put(at, k));
    if (task.completedAt != null) put(task.completedAt, n);
    e.done += sum;
  };
  tasks.forEach(add);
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

  const open = opened.map(({ completedAt, log = [], ...t }) => { const day = parseIso(t.due); return { ...t, done: Math.min(t.slides, log.reduce((a, [, k]) => a + k, 0)), late: day != null && day < today, day }; })
    .sort(bySubject);
  const per = new Map(); all.forEach(([, n, d]) => per.set(d, (per.get(d) ?? 0) + n));
  // Günün hedefi: elle verilmediyse sabah kalan slaytın kalan günlere payı; gün içinde değişmez.
  const doneToday = per.get(today) ?? 0, morning = total - done + doneToday;
  const share = settings.slidesPerDay ?? (days != null && days >= 0 ? Math.ceil(morning / Math.max(1, days)) : 0), quota = Math.min(share, morning);
  const daily = quota ? { goal: quota, done: doneToday, left: Math.max(0, quota - doneToday), custom: settings.slidesPerDay != null } : null;
  /** Hedefi doldurmaya yetecek kadar ders; hedef yoksa sıradaki on ders. */
  const plan = () => {
    if (!daily) return open.slice(0, 10);
    let need = daily.left, n = 0;
    while (n < open.length && n < 10 && (need > 0 || !n)) { need -= open[n].slides - open[n].done; n++; }
    return open.slice(0, n);
  };
  // Bugün ve gecikenler; yoksa en yakın gün; hiç tarih yoksa günün hedefine yetecek dersler.
  const dueNow = open.filter(t => t.day != null && t.day <= today), later = open.filter(t => t.day != null && t.day > today);
  const near = dueNow.length || !later.length ? null : Math.min(...later.map(t => t.day));
  const rows = dueNow.length ? dueNow : near != null ? later.filter(t => t.day === near) : plan();

  const first = per.size ? Math.min(...per.keys()) : today, span = Math.max(1, today - first + 1), pace = done / span, left = total - done;
  const finish = left && pace > 0 ? today + Math.ceil(left / pace) : null, best = [...per].sort((a, b) => b[1] - a[1])[0];
  const from = Math.max(first, today - 13), lessons = closed.filter(t => t.slides).length;
  const strip = ({ day, ...t }) => t;
  return {
    at: now, title: settings.name, exam: exam == null ? null : iso(exam), target: target == null ? null : iso(target), total, done, left,
    toTarget: target == null ? null : target - today, toExam: exam == null ? null : exam - today,
    start: iso(start), end: iso(end), hasGoal: goal != null,
    burns: [burn(null, done, total), ...list.map(e => burn(e.name, e.done, e.total))],
    today: { mode: dueNow.length ? "bugun" : near != null ? "yakin" : rows.length ? "sirada" : "bos", day: near == null ? null : iso(near), slides: rows.reduce((a, t) => a + t.slides - t.done, 0), tasks: rows.map(strip) },
    daily, slidesPerDay: settings.slidesPerDay ?? null,
    open: open.map(strip),
    closed: closed.sort(bySubject).map(({ log, ...t }) => t),
    stats: {
      pace: Math.round(pace), need: left && days > 0 ? Math.ceil(left / days) : 0,
      finish: finish == null ? null : iso(finish), late: finish != null && goal != null && finish > goal,
      best: best ? { day: iso(best[0]), n: best[1] } : null, workedDays: per.size, span,
      lessonsDone: lessons, lessonsAll: lessons + opened.filter(t => t.slides).length,
      bars: Array.from({ length: Math.max(7, today - from + 1) }, (_, i) => ({ day: iso(from + i), n: per.get(from + i) ?? 0 })),
    },
  };
}
