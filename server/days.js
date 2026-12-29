export const DAY = 86400000;
const formats = new Map();
const format = zone => {
  if (!formats.has(zone)) formats.set(zone, new Intl.DateTimeFormat("en-US", {
    timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
  }));
  return formats.get(zone);
};
const parts = (ms, zone) => Object.fromEntries(format(zone).formatToParts(ms).map(p => [p.type, +p.value]));
export const dayAt = (y, m, d) => Date.UTC(y, m - 1, d) / DAY;
/** Verilen anın o saat dilimindeki günü (1970'ten beri gün sayısı). */
export const dayOf = (ms, zone) => { const p = parts(ms, zone); return dayAt(p.year, p.month, p.day); };
/** Günün o saat diliminde başladığı an. */
export const startOf = (day, zone) => {
  const offset = ms => { const p = parts(ms, zone); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000; };
  const utc = day * DAY, guess = utc - offset(utc);
  return utc - offset(guess);
};
export const iso = day => new Date(day * DAY).toISOString().slice(0, 10);
export const parseIso = s => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(s ?? "")); return m ? dayAt(+m[1], +m[2], +m[3]) : null; };
export const validZone = zone => { try { format(zone); return zone; } catch { return "Europe/Istanbul"; } };
