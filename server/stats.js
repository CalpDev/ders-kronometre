import { dayOf, startOf, iso } from "./days.js";

/**
 * sessions: [{ id, subject, title, startedAt, endedAt, segments: [[başlangıç, bitiş], ...] }], en yenisi başta.
 * Gece yarısını geçen süreler iki güne bölünür; molalar sayılmaz.
 */
export function statsOf(sessions, now, zone) {
  const today = dayOf(now, zone), monday = today - ((today + 3) % 7);
  const perDay = new Map(), subjects = new Map();
  let total = 0, week = 0, best = null;
  for (const s of sessions) {
    for (const [from, to] of s.segments) {
      let at = from;
      while (at < to) {
        const day = dayOf(at, zone), end = Math.min(to, startOf(day + 1, zone)), ms = end - at;
        perDay.set(day, (perDay.get(day) ?? 0) + ms);
        total += ms;
        const e = subjects.get(s.subject) ?? { name: s.subject, total: 0, week: 0 };
        e.total += ms;
        if (day >= monday && day <= today) { week += ms; e.week += ms; }
        subjects.set(s.subject, e);
        at = end;
      }
    }
  }
  for (const [day, ms] of perDay) if (!best || ms > best.ms) best = { day: iso(day), ms };
  // Bugün henüz çalışılmadıysa seri dünden sayılır.
  let streak = 0;
  for (let d = perDay.get(today) ? today : today - 1; perDay.get(d); d--) streak++;
  const last = n => Array.from({ length: n }, (_, i) => { const d = today - n + 1 + i; return { day: iso(d), ms: perDay.get(d) ?? 0 }; });
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const from = monday - 7 * (7 - i);
    let ms = 0; for (let d = from; d < from + 7; d++) ms += perDay.get(d) ?? 0;
    return { day: iso(from), ms };
  });
  return {
    today: perDay.get(today) ?? 0, week, total, streak, best, workedDays: perDay.size,
    days: last(14), weeks,
    subjects: [...subjects.values()].sort((a, b) => b.total - a.total),
    sessions: sessions.slice(0, 100).map(s => ({ ...s, ms: s.segments.reduce((a, [f, t]) => a + t - f, 0) })),
  };
}
