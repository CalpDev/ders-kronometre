const $ = s => document.querySelector(s);
const KEY = "anahtar", ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const PAGES = [["sayac", "Timer", "M12 8v5l3 2M9 2h6M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z"], ["kurul", "Block", "M3 5l6 6 4-4 8 10M21 11v6h-6"], ["gorevler", "Tasks", "M4 6l1.5 1.5L8 5M4 13l1.5 1.5L8 12M12 6.5h8M12 13.5h8M4 20h16"], ["istatistik", "Stats", "M5 20v-7M12 20V4M19 20v-11"]];
let key = localStorage.getItem(KEY), page = PAGES.some(p => p[0] === location.hash.slice(1)) ? location.hash.slice(1) : "sayac";
let state = null, stats = null, kurul = null, offset = 0, socket = null, retry = 0, online = true, busy = false;
let pick = "General", note = "", weekly = false, part = 0, shown = null, waited = false;

/** Güvenli DOM kurucu: metinler hiçbir zaman HTML olarak yorumlanmaz. */
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "style") el.style.cssText = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...kids.flat(3).filter(k => k != null && k !== false));
  return el;
}
const num = n => new Intl.NumberFormat("en-GB").format(n);
const asDate = iso => new Date(iso + "T12:00:00");
const shortDay = iso => asDate(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const dur = ms => { const m = Math.floor(ms / 60000), s = Math.floor(ms / 1000); return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : m ? `${m} min` : `${s} s`; };
const clock = ms => { const s = Math.max(0, Math.floor(ms / 1000)), p = n => String(n).padStart(2, "0"); return `${s >= 3600 ? Math.floor(s / 3600) + ":" : ""}${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`; };
const elapsed = () => { const t = state?.timer; return !t ? 0 : t.banked + (t.status === "running" ? Math.max(0, Date.now() + offset - t.since) : 0); };

function notice(text) { const n = $("#notice"); n.hidden = !text; n.textContent = text ?? ""; }
async function api(path, method = "GET", body) {
  let r;
  try {
    r = await fetch(`/api/${path}${path.includes("?") ? "&" : "?"}tz=${encodeURIComponent(ZONE)}`, { method, headers: { Authorization: `Bearer ${key}` }, body: body && JSON.stringify(body) });
  } catch { throw new Error("Can't reach the server"); }
  const data = await r.json().catch(() => ({}));
  if (r.status === 401) { logout(); throw new Error(data.error); }
  if (!r.ok) throw new Error(data.error ?? "Server error");
  return data;
}
/** Düğmelerin ortak yolu: çift basışı önler, hatayı gösterir. */
async function run(work) {
  if (busy) return;
  busy = true;
  try { await work(); notice(online ? "" : OFFLINE); } catch (e) { notice(e.message); } finally { busy = false; }
}
function applyState(s) {
  if (state && s.timer.rev < state.timer.rev) return;
  offset = s.now - Date.now(); state = s;
  if (page === "sayac") draw(); else tick();
}
const timer = (action, extra) => run(async () => applyState(await api("timer", "POST", { action, ...extra })));
const loadStats = async () => { stats = await api("stats"); if (page === "istatistik" || page === "sayac") draw(); };
const loadKurul = async () => { kurul = await api("kurul"); if (part >= kurul.burns.length) part = 0; if (page !== "istatistik") draw(); };
const quietly = p => p.catch(e => { if (key) notice(e.message); });

const OFFLINE = "Connection lost, retrying…";
function connect() {
  if (!key || (socket && socket.readyState < 2)) return;
  const ws = socket = new WebSocket(location.origin.replace(/^http/, "ws") + "/api/ws", ["kronometre", key]);
  let heard = Date.now();
  const beat = setInterval(() => { if (Date.now() - heard > 45000) ws.close(); else if (ws.readyState === 1) ws.send("ping"); }, 15000);
  ws.onmessage = ({ data }) => {
    heard = Date.now();
    if (data === "pong") return;
    const m = JSON.parse(data);
    if (m.type === "state") { if (!online || retry) { online = true; retry = 0; notice(""); } applyState(m); }
    if (m.type === "stats") quietly(loadStats());
    if (m.type === "kurul") quietly(loadKurul());
  };
  setTimeout(() => { waited = true; if (page === "sayac") draw(); }, 1500);
  ws.onopen = () => { state = null; quietly(loadStats()); quietly(loadKurul()); };
  ws.onclose = () => {
    clearInterval(beat);
    if (socket !== ws || !key) return;
    online = false; notice(OFFLINE);
    setTimeout(connect, Math.min(15000, 500 * 2 ** retry++));
  };
}
function logout() { key = null; localStorage.removeItem(KEY); socket?.close(); socket = null; state = stats = kurul = shown = null; draw(); }

// --- Parçalar ---
// Her dersin sabit bir rengi var; iOS uygulaması aynı sırayı kullanır (ios/Shared/Look.swift).
const KNOWN = ["Anatomi", "Histoloji", "Fizyoloji", "Biyokimya", "Mikrobiyoloji", "LAB"];
const colorOf = name => { const i = KNOWN.indexOf(name); return `var(--c${i >= 0 ? i : 6 + [...name].reduce((a, c) => a + c.codePointAt(0), 0) % 4})`; };
const accent = name => `--accent:${colorOf(name)}`;
const DAY = 86400000, midnight = iso => new Date(iso + "T00:00:00").getTime();
const todayIso = () => new Date().toLocaleDateString("sv");
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Bir günün 24 saati; segs: [[ders, başlangıç, bitiş], ...] */
function strip(iso, segs) {
  const from = midnight(iso);
  return h("div", { class: "strip", role: "img", "aria-label": `${shortDay(iso)} study hours` }, segs.filter(([, a, b]) => b > from && a < from + DAY).map(([name, a, b]) => {
    const l = Math.max(a, from), r = Math.min(b, from + DAY);
    return h("i", { title: `${name}, ${hm(a)}–${hm(b)}`, style: `left:${(l - from) / DAY * 100}%;width:${(r - l) / DAY * 100}%;--accent:${colorOf(name)}` });
  }));
}
const hours = () => h("div", { class: "hours", "aria-hidden": "true" }, ["00", "06", "12", "18", "24"].map(x => h("span", {}, x)));
const hm = ms => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const segsOf = () => (stats?.sessions ?? []).flatMap(s => s.segments.map(([a, b]) => [s.subject, a, b]));
const field = (text, props) => h("label", {}, text, h("input", props));
const loading = () => h("p", { class: "dim wait" }, "Loading…");
const card = (title, aside, ...kids) => h("section", { class: "card" }, title && h("div", { class: "split head" }, h("h2", {}, title), aside), kids);
/** Sayfa açılırken sıfırdan yükselen büyük sayı. */
const count = n => h("span", { "data-count": n }, num(n));
const track = (name, part) => h("span", { class: "track", style: accent(name) }, h("i", { style: `width:${part * 100}%` }));
const tiles = list => h("dl", { class: "tiles" }, list.map(([a, v]) => h("div", {}, h("dt", {}, a), h("dd", {}, v))));
function tik() { const b = h("span"); b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`; return b.firstChild; }

// --- Sayfalar ---
function login() {
  const input = h("input", { type: "password", autocomplete: "current-password", required: true, name: "key" });
  return h("form", { class: "login card", style: "--accent:var(--brand)", onsubmit: e => { e.preventDefault(); run(async () => {
    key = input.value.trim(); await api("state"); localStorage.setItem(KEY, key); draw(); connect();
  }); } }, h("h1", {}, "Study Stopwatch"), h("label", { class: "dim" }, "Access key", input), h("button", { class: "go" }, "Log in"));
}
/** 24 saatlik kadran: dış halka günün çalışılan saatleri, iç çizgiler geçen saniyeler. */
function dial() {
  const el = h("div", { class: "dial" }), line = (cls, deg, a, b) => `<line class="${cls}" x1="200" y1="${200 - a}" x2="200" y2="${200 - b}" transform="rotate(${deg} 200 200)"/>`;
  el.innerHTML = `<svg viewBox="0 0 400 400" role="img" aria-label="Study hours today on a 24-hour dial"><circle class="rail" cx="200" cy="200" r="184"/><g id="day"></g><g id="ticks">${Array.from({ length: 60 }, (_, i) => line("", i * 6, 156, i % 5 ? 164 : 168)).join("")}</g>
    ${[["00", 200, 64], ["06", 340, 204], ["12", 200, 344], ["18", 60, 204]].map(([t, x, y]) => `<text x="${x}" y="${y}">${t}</text>`).join("")}</svg>`;
  el.append(h("div", { class: "face" }, h("div", { class: "clock", id: "clock", role: "timer" }), h("p", { class: "dim", id: "today" })));
  return el;
}
const arc = (name, a, b) => `<circle class="arc" cx="200" cy="200" r="184" pathLength="1440" transform="rotate(-90 200 200)" style="--accent:${colorOf(name)};stroke-dasharray:${Math.max(1, (b - a) / 60000)} 1440;stroke-dashoffset:${-a / 60000}"/>`;
/** Bugünün ders dağılımı; gün sınırını aşan süreler kırpılır. */
function todayBySubject() {
  const from = midnight(todayIso()), sum = new Map();
  for (const [name, a, b] of segsOf()) { const ms = Math.min(b, from + DAY) - Math.max(a, from); if (ms > 0) sum.set(name, (sum.get(name) ?? 0) + ms); }
  return [...sum].sort((a, b) => b[1] - a[1]);
}
function timerPage() {
  const t = state?.timer;
  if (!t || !((stats && kurul) || waited)) return loading();
  const idle = t.status === "idle", going = t.status === "running", name = idle ? pick : t.subject;
  const all = [...new Set(["General", ...state.subjects, pick])];
  const due = kurul?.today.tasks ?? [], split = todayBySubject(), most = split[0]?.[1] ?? 1;
  return h("div", { class: "home" },
    h("section", { class: `stage ${t.status}`, style: accent(name) },
      idle ? h("div", { class: "subjects", role: "group", "aria-label": "Subject" }, all.map(s => h("button", { "aria-pressed": String(s === pick), style: accent(s), onclick: () => { pick = s; draw(); } }, s)), h("button", { class: "add", onclick: subjectSheet }, "+ Subject"))
        : h("p", { class: "studying" }, h("b", {}, t.subject), t.title ? h("span", {}, t.title) : null),
      dial(),
      idle ? h("form", { class: "act", onsubmit: e => { e.preventDefault(); timer("start", { subject: pick, title: note }); note = ""; } }, h("input", { id: "note", "aria-label": "Topic", placeholder: "What are you studying?", maxlength: 200, value: note, oninput: e => { note = e.target.value; } }), h("button", { class: "go" }, "Start"))
        : h("div", { class: "act" }, h("button", { class: "go", onclick: () => timer(going ? "pause" : "start") }, going ? "Pause" : "Resume"), h("button", { class: "alt", onclick: () => timer("stop") }, "Finish"), h("button", { class: "link", onclick: () => { if (confirm("Discard this session without saving?")) timer("discard"); } }, "Discard"))),
    h("div", { class: "side" },
      card("Today", stats?.streak > 1 ? h("span", { class: "dim" }, `${stats.streak} days in a row`) : null,
        split.length ? h("ul", { class: "rows" }, split.map(([n, ms]) => h("li", {}, h("span", { class: "grow" }, n), track(n, ms / most), h("span", { class: "end num" }, dur(ms))))) : h("p", { class: "dim" }, "Finish a session and it shows up here.")),
      kurul ? card(taskHead(), due.length ? h("span", { class: "dim num" }, `${num(kurul.today.slides)} slides`) : null, h("ul", { class: "rows" }, due.slice(0, 5).map(taskRow)),
        kurul.open.length > 5 ? h("button", { class: "link", onclick: () => go("gorevler") }, `All ${kurul.open.length} tasks`) : null) : null));
}
function burnChart(b) {
  const W = 1000, H = 300, y = k => H - k * (H - 6), pts = b.points.map(([x, k]) => `${x * W},${y(k)}`), [lx, lk] = b.points.at(-1), box = h("div", { class: "burn", style: `--accent:${part ? colorOf(b.name) : "var(--brand)"}` });
  const line = (x1, y1, x2, y2, cls) => `<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" vector-effect="non-scaling-stroke"/>`;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Slides left chart"><defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".34"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>
    ${[0, .5, 1].map(k => line(0, y(k), W, y(k), "grid")).join("")}${kurul.hasGoal ? line(0, y(1), W, y(0), "plan") : ""}
    <g class="draw"><polygon points="0,${H} ${pts.join(" ")} ${lx * W},${H}" fill="url(#fade)"/><polyline points="${pts.join(" ")}" vector-effect="non-scaling-stroke"/></g></svg>
    <i class="tip" style="left:${lx * 100}%;top:${y(lk) / H * 100}%"></i>`;
  return box;
}
const countdown = (n, some, one, zero) => n == null || n < 0 ? null : n > 1 ? `${n} days ${some}` : n ? one : zero;
function kurulPage() {
  if (!kurul) return loading();
  const settings = h("button", { class: "link", onclick: settingsSheet }, "Edit dates");
  if (!kurul.total) return card(kurul.title, settings, h("p", { class: "dim" }, "No tasks with slides yet. Add some on the Tasks page and your progress shows up here."));
  const b = kurul.burns[part], s = kurul.stats, max = Math.max(1, ...s.bars.map(x => x.n)), late = !part && b.ahead < 0;
  const status = part || b.ahead == null || !b.left ? `${num(b.done)} of ${num(b.total)} slides done` : late ? `${num(-b.ahead)} slides behind plan` : b.ahead ? `${num(b.ahead)} slides ahead of plan` : "Right on plan";
  return [h("section", { class: "card hero", style: part ? accent(b.name) : "--accent:var(--brand)" }, h("div", { class: "split head" }, h("h2", {}, kurul.title, part ? h("span", { class: "hue" }, ` ${b.name}`) : null), settings),
      h("p", { class: "lead" }, b.left ? count(b.left) : "Done", b.left ? h("small", {}, " slides left") : null),
      h("div", { class: "split under" }, h("p", { class: late ? "warn" : "dim" }, status), h("p", { class: "dim num" }, [countdown(kurul.toTarget, "to target", "target is tomorrow", "target is today"), countdown(kurul.toExam, "to exam", "exam is tomorrow", "exam is today")].filter(Boolean).join(", "))),
      burnChart(b), h("div", { class: "axis" }, h("span", {}, shortDay(kurul.start)), b.daily ? h("span", {}, `${num(b.daily)} a day to make it`) : null, h("span", {}, shortDay(kurul.end)))),
    h("div", { class: "cols" }, card("Subjects", null, h("ul", { class: "rows" }, kurul.burns.slice(1).map((e, i) => h("li", {}, h("button", { class: "pickrow", "aria-pressed": String(part === i + 1), title: "Show on chart", style: accent(e.name), onclick: () => { part = part === i + 1 ? 0 : i + 1; draw(); scrollTo({ top: 0, behavior: calm() ? "auto" : "smooth" }); } }, h("span", { class: "grow" }, e.name), track(e.name, e.done / e.total), h("span", { class: "end dim" }, `${num(e.done)}/${num(e.total)}`)))))),
      card(`${num(s.pace)} slides a day`, h("span", { class: s.late ? "warn" : "dim" }, !kurul.left ? "All done" : s.finish ? `Done by ${shortDay(s.finish)} at this pace` : "Nothing finished yet"),
        h("div", { class: "bars" }, s.bars.map(x => h("div", { class: x.n ? "" : "none", title: `${shortDay(x.day)}: ${num(x.n)} slides` }, x.n ? num(x.n) : "", h("i", { style: `height:${x.n / max * 74}%` }), asDate(x.day).getDate()))))),
    tiles([["Best day", s.best ? `${num(s.best.n)} slides, ${shortDay(s.best.day)}` : "—"], ["Days worked", `${s.workedDays} / ${s.span}`], ["Lectures done", `${s.lessonsDone} / ${s.lessonsAll}`], ["Completed", `${Math.round(kurul.done / kurul.total * 100)}%`]])];
}
const todo = (path, method = "POST", body) => run(async () => { await api(`todos${path}`, method, body); await loadKurul(); });
const taskHead = () => ({ bugun: "Due today", yakin: `Today is clear. Next up ${kurul.today.day ? shortDay(kurul.today.day) : ""}`, sirada: "Next up", bos: "No open tasks" })[kurul.today.mode];
/** Önce tik yanar ve satır kapanır, sonra sunucuya yazılır; hata olursa satır geri gelir. */
async function finish(t, row) {
  if (busy || row.classList.contains("leaving")) return;
  row.querySelector(".check").append(tik());
  row.style.height = `${row.offsetHeight}px`; row.offsetHeight; row.classList.add("leaving");
  if (!calm()) await new Promise(done => setTimeout(done, 620));
  await todo(`/${t.id}/close`);
  if (row.isConnected) draw();
}
function taskRow(t) {
  return h("li", { style: accent(t.subject) }, h("button", { class: "check", "aria-label": `Finish ${t.title}`, title: "Done", onclick: e => finish(t, e.currentTarget.closest("li")) }),
    h("button", { class: "grow", "aria-label": `Edit ${t.title}`, onclick: () => taskSheet(t) }, t.title, t.topic ? h("small", {}, t.topic) : null),
    h("span", { class: "end" }, t.slides ? `${num(t.slides)} slides` : null, t.due ? h("small", { class: t.late ? "warn" : "dim" }, `${shortDay(t.due)}${t.late ? ", late" : ""}`) : null),
    h("button", { class: "start", disabled: state?.timer.status !== "idle", "aria-label": `Start timer for ${t.title}`, onclick: () => { timer("start", { subject: t.subject, title: [t.title, t.topic].filter(Boolean).join(", "), taskId: t.id }); go("sayac"); } }, "Start"));
}
const values = form => Object.fromEntries(new FormData(form));
function sheet(name, body, save, extra, action = "Save") {
  const d = $("#sheet"), close = h("button", { type: "button", class: save ? "link" : "alt", onclick: () => d.close() }, save ? "Cancel" : "Close");
  d.replaceChildren(h("form", { style: "--accent:var(--brand)", onsubmit: e => { e.preventDefault(); d.close(); save?.(values(e.target)); } }, h("h2", {}, name), ...body, h("div", { class: "foot" }, ...[extra, close, save && h("button", { class: "go" }, action)].filter(Boolean))));
  d.setAttribute("aria-label", name); d.showModal();
}
const subjectSheet = () => sheet("New subject", [field("Subject name", { name: "s", required: true, maxlength: 40 })], b => { pick = b.s.trim() || pick; draw(); }, null, "Add");
function taskSheet(t) {
  sheet(t ? "Edit task" : "New task", [field("Title", { name: "title", required: true, maxlength: 200, value: t?.title, placeholder: "Anatomi 5" }), field("Topic", { name: "topic", maxlength: 300, value: t?.topic }),
    h("div", { class: "two" }, field("Slides", { name: "slides", type: "number", min: 0, max: 10000, inputmode: "numeric", value: t?.slides || null }), field("Date", { name: "due", type: "date", value: t?.due }))],
    b => { if (t && b.title !== t.title) b.subject = ""; todo(t ? `/${t.id}` : "", t ? "PATCH" : "POST", b); },
    t && h("button", { type: "button", class: "link", onclick: () => { if (confirm(`Delete "${t.title}"?`)) { $("#sheet").close(); todo(`/${t.id}`, "DELETE"); } } }, "Delete"), t ? "Save" : "Add");
}
const settingsSheet = () => sheet("Block", [field("Name", { name: "name", required: true, maxlength: 30, value: kurul.title }), field("Finish slides by", { name: "target", type: "date", value: kurul.target }), field("Exam date", { name: "exam", type: "date", value: kurul.exam }), h("p", { class: "dim" }, "Once that date passes, the plan counts down to the exam.")],
  b => run(async () => { await api("settings", "POST", b); await loadKurul(); }));
$("#connect").onclick = () => run(async () => {
  const { svg, link } = await api("qr"), box = h("div", { class: "qr" });
  box.innerHTML = svg;
  sheet("Connect your phone", [h("p", { class: "dim" }, "After installing the app, scan this with the iPhone camera. The code contains your access key, so don't share it."), box, h("a", { href: link, style: "color:inherit" }, "On your phone? Open it here")], null,
    h("button", { type: "button", class: "link", onclick: () => { $("#sheet").close(); logout(); } }, "Log out"));
});
/** Sunucu derse ve slayta göre sıralı yollar; burada yalnızca ders kartlarına bölünür. */
function bySubject(tasks, row) {
  return h("div", { class: "groups" }, [...Map.groupBy(tasks, t => t.subject)].map(([name, list]) => h("section", { class: "card group", style: accent(name) },
    h("div", { class: "split head" }, h("h3", {}, name), h("span", { class: "dim num" }, `${num(list.reduce((a, t) => a + t.slides, 0))} slides`)), h("ul", { class: "rows" }, list.map(row)))));
}
function doneRow(t) {
  return h("li", {}, h("button", { class: "check done", "aria-label": `Reopen ${t.title}`, title: "Reopen", onclick: () => todo(`/${t.id}/reopen`) }, tik()), h("span", { class: "grow dim" }, t.title, t.topic ? h("small", {}, t.topic) : null),
    h("span", { class: "end dim" }, t.slides ? `${num(t.slides)} slides` : null, h("small", {}, new Date(t.completedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" }))));
}
function tasksPage() {
  if (!kurul) return loading();
  return [h("div", { class: "split title" }, h("h1", {}, kurul.open.length ? "To do" : "No open tasks"), h("button", { class: "go", style: "--accent:var(--brand)", onclick: () => taskSheet() }, "Add task")),
    bySubject(kurul.open, taskRow), kurul.closed.length ? h("section", { class: "finished" }, h("div", { class: "split title" }, h("h1", {}, "Done"), h("span", { class: "dim num" }, `${kurul.closed.length} tasks`)), bySubject(kurul.closed, doneRow)) : null];
}
function statsPage() {
  if (!stats) return loading();
  if (!stats.sessions.length) return card("No sessions yet", null, h("p", { class: "dim" }, "Start and finish the timer and it shows up here."));
  const segs = segsOf(), max = Math.max(1, ...stats.weeks.map(w => w.ms));
  const chart = weekly
    ? h("div", { class: "days" }, stats.weeks.toReversed().flatMap(w => [h("span", { class: "dim" }, `Week of ${shortDay(w.day)}`), h("div", { class: "strip" }, w.ms ? h("i", { style: `left:0;width:${w.ms / max * 100}%;--accent:var(--brand)` }) : null), h("span", {}, w.ms ? dur(w.ms) : "—")]))
    : h("div", { class: "days" }, stats.days.toReversed().flatMap(d => [h("span", { class: "dim" }, asDate(d.day).toLocaleDateString("en-GB", { day: "numeric", weekday: "short" })), strip(d.day, segs), h("span", {}, d.ms ? dur(d.ms) : "—")]), hours());
  return [h("section", { class: "card hero", style: "--accent:var(--brand)" }, h("div", { class: "split head" }, h("h2", {}, "This week")), h("p", { class: "lead" }, dur(stats.week)),
      tiles([["Today", dur(stats.today)], ["Total", dur(stats.total)], ["Streak", `${stats.streak} ${stats.streak === 1 ? "day" : "days"}`], ["Best day", stats.best ? `${dur(stats.best.ms)}, ${shortDay(stats.best.day)}` : "—"]])),
    card(weekly ? "Last 8 weeks" : "Last 14 days", h("div", { class: "pick", role: "group", "aria-label": "Range" }, [["Days", false], ["Weeks", true]].map(([a, v]) => h("button", { "aria-pressed": String(weekly === v), onclick: () => { weekly = v; draw(); } }, a))), chart),
    h("div", { class: "cols" }, card("Subjects", null, h("div", { class: "share", "aria-hidden": "true" }, stats.subjects.map(s => h("i", { style: `flex:${s.total};${accent(s.name)}` }))),
        h("ul", { class: "rows" }, stats.subjects.map(s => h("li", { style: accent(s.name) }, h("span", { class: "dot" }), h("span", { class: "grow" }, s.name, h("small", {}, s.week ? `${dur(s.week)} this week` : "None this week")), h("span", { class: "end" }, dur(s.total), h("small", { class: "dim" }, `${Math.round(s.total / stats.total * 100)}%`)))))),
      card("Sessions", null, h("ul", { class: "rows" }, stats.sessions.map(s => h("li", { style: accent(s.subject) }, h("span", { class: "dot" }), h("span", { class: "grow" }, s.subject, s.title ? h("small", {}, s.title) : null),
        h("span", { class: "end" }, dur(s.ms), h("small", { class: "dim" }, `${new Date(s.startedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${hm(s.startedAt)}–${hm(s.endedAt)}`)),
        h("button", { class: "link", "aria-label": `Delete ${s.subject} session`, onclick: () => { if (confirm("Delete this session?")) run(async () => { await api(`sessions/${s.id}`, "DELETE"); await loadStats(); }); } }, "Delete"))))))];
}

function go(p) { page = p; history.replaceState(null, "", "#" + p); draw(); scrollTo(0, 0); }
$("#mini").onclick = () => go("sayac");
// Sekmeler bir kez kurulur; seçim göstergesi böylece kayarak yer değiştirir.
for (const [id, name, icon] of PAGES) {
  const b = h("button", { "data-page": id, onclick: () => go(id) });
  b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icon}"/></svg>`;
  b.append(name); $("#tabs").append(b);
}
/** Büyük sayılar sayfa açılışında hedefe doğru sayar. */
function countUp(el) {
  const to = +el.dataset.count, began = performance.now();
  const step = now => { const k = Math.min(1, (now - began) / 900); el.textContent = num(Math.round(to * (1 - (1 - k) ** 4))); if (k < 1 && el.isConnected) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function light() {
  const t = state?.timer, on = t && t.status !== "idle";
  const color = page === "kurul" && part && kurul ? colorOf(kurul.burns[part].name) : on ? colorOf(t.subject) : page === "sayac" && key ? colorOf(pick) : "var(--brand)";
  document.documentElement.style.setProperty("--glow", color);
  document.body.dataset.timer = t?.status ?? "idle";
}
function draw() {
  $("#bar").hidden = !key;
  $("#tabs").style.setProperty("--i", PAGES.findIndex(p => p[0] === page));
  for (const b of $("#tabs").children) if (b.dataset.page === page) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  // Yeniden çizimde yazılmakta olan konu ve odak korunur.
  const active = document.activeElement, caret = active?.id === "note" ? active.selectionStart : null;
  const body = !key ? login() : { sayac: timerPage, kurul: kurulPage, gorevler: tasksPage, istatistik: statsPage }[page]();
  const kids = [body].flat(3).filter(Boolean), now = key ? page : "login", fresh = shown !== now && !kids[0].classList.contains("wait");
  // Giriş animasyonu yalnızca sayfa açılırken oynar; veri yenilenince oynamaz.
  if (fresh) shown = now;
  $("main").className = fresh ? "enter" : "";
  $("main").replaceChildren(...kids);
  if (fresh && !calm()) document.querySelectorAll("[data-count]").forEach(countUp);
  if (caret != null && $("#note")) { $("#note").focus(); $("#note").setSelectionRange(caret, caret); }
  light(); drawnStrip = 0; tick();
}
let drawnStrip = 0, drawnTick = -1;
function tick() {
  const ms = elapsed(), on = state?.timer.status, face = $("#clock"), today = $("#today"), day = $("#day"), now = Date.now() + offset;
  if (face) { face.textContent = clock(ms); face.classList.toggle("long", ms >= 3600000); }
  if (today) today.textContent = stats ? `${dur(stats.today + ms)} today` : "";
  const lit = ms > 0 ? Math.floor(ms / 1000) % 60 : -1;
  if (lit !== drawnTick || drawnStrip === 0) { drawnTick = lit; [...($("#ticks")?.children ?? [])].forEach((l, i) => { l.setAttribute("class", i === lit ? "on head" : i < lit ? "on" : ""); }); }
  // Kadran saniyede bir yenilenir; canlı oturum "şimdi" çizgisine kadar uzar.
  if (day && now - drawnStrip > 1000) {
    drawnStrip = now;
    const t = state?.timer, live = t && on !== "idle" ? t.segments.concat(on === "running" ? [[t.since, now]] : []).map(([a, b]) => [t.subject, a, b]) : [];
    const from = midnight(todayIso()), segs = [...segsOf(), ...live].map(([n, a, b]) => [n, Math.max(a - from, 0), Math.min(b - from, DAY)]).filter(([, a, b]) => b > a);
    day.innerHTML = segs.map(([n, a, b]) => arc(n, a, b)).join("") + `<circle class="now" cx="200" cy="16" r="6" transform="rotate(${(now - from) / DAY * 360} 200 200)"/>`;
  }
  $("#mini").hidden = page === "sayac" || !on || on === "idle"; $("#mini").textContent = `${clock(ms)} ${state?.timer.subject ?? ""}`;
  document.title = on && on !== "idle" ? `${clock(ms)} ${on === "paused" ? "⏸ " : ""}${state.timer.subject}` : "Study Stopwatch";
}
setInterval(tick, 250);
setInterval(() => { if (key && !document.hidden) { quietly(loadStats()); quietly(loadKurul()); } }, 600000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && key) { connect(); quietly(loadStats()); } });
draw(); connect();
