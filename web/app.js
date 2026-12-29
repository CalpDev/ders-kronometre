const $ = s => document.querySelector(s);
const KEY = "anahtar", ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const PAGES = [["sayac", "Timer", "M12 8v5l3 2M9 2h6M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z"], ["kurul", "Block", "M3 5l6 6 4-4 8 10M21 11v6h-6"], ["gorevler", "Tasks", "M4 6l1.5 1.5L8 5M4 13l1.5 1.5L8 12M12 6.5h8M12 13.5h8M4 20h16"], ["istatistik", "Stats", "M5 20v-7M12 20V4M19 20v-11"], ["ayarlar", "Settings", "M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4"]];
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
/** Düğmelerin ortak yolu: çift basışı önler, hatayı gösterir; iş bittiyse true döner. */
async function run(work) {
  if (busy) return false;
  busy = true;
  try { await work(); notice(online ? "" : OFFLINE); return true; } catch (e) { notice(e.message); return false; } finally { busy = false; }
}
function applyState(s) {
  if (state && s.timer.rev < state.timer.rev) return;
  offset = s.now - Date.now(); state = s;
  if (page === "sayac") draw(); else tick();
  askSheet();
}
const timer = (action, extra) => run(async () => applyState(await api("timer", "POST", { action, ...extra })));
const loadStats = async () => { stats = await api("stats"); if (page === "istatistik" || page === "sayac") draw(); };
const loadKurul = async () => { kurul = await api("kurul"); if (part >= kurul.burns.length) part = 0; if (page !== "istatistik") draw(); };
let undoTimer;
/** Birkaç saniye görünen "geri al" çubuğu. */
function undo(text, path) {
  const bar = $("#undo");
  bar.replaceChildren(h("span", {}, text), h("button", { onclick: () => { bar.hidden = true; run(async () => { await api(path, "POST"); await (path.startsWith("todos") ? loadKurul() : loadStats()); }); } }, "Undo"));
  bar.hidden = true; bar.offsetHeight; bar.hidden = false;
  clearTimeout(undoTimer); undoTimer = setTimeout(() => { bar.hidden = true; }, 7000);
}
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
        : h("div", { class: "act" }, h("button", { class: "go", onclick: () => timer(going ? "pause" : "start") }, going ? "Pause" : "Resume"), h("button", { class: "alt", onclick: () => timer("stop") }, "Finish"), h("button", { class: "link", onclick: () => { if (confirm("Discard this session without saving?")) timer("discard"); } }, "Discard")),
      h("button", { class: "pomo", "aria-pressed": String(state.pomodoro.on), title: "Pauses the timer for a break after each round", onclick: () => saveSettings({ pomodoro: { on: !state.pomodoro.on } }) }, `Pomodoro ${state.pomodoro.focus}/${state.pomodoro.rest}`, h("span", {}, state.pomodoro.on ? "On" : "Off"))),
    h("div", { class: "side" },
      card("Today", stats?.streak > 1 ? h("span", { class: "dim" }, `${stats.streak} days in a row`) : null,
        split.length ? h("ul", { class: "rows" }, split.map(([n, ms]) => h("li", {}, h("span", { class: "grow" }, n), track(n, ms / most), h("span", { class: "end num" }, dur(ms))))) : h("p", { class: "dim" }, "Finish a session and it shows up here.")),
      kurul ? card(taskHead(), due.length ? h("span", { class: "dim num" }, `${num(kurul.today.slides)} slides`) : null, goalBar(), h("ul", { class: "rows" }, due.slice(0, 5).map(taskRow)),
        kurul.open.length > 5 ? h("button", { class: "link", onclick: () => go("gorevler") }, `All ${kurul.open.length} tasks`) : null) : null));
}
/** Bugünün slayt hedefi ve ne kadarının bittiği. */
function goalBar() {
  const d = kurul.daily;
  return d ? h("div", { class: "goal" }, h("div", { class: "split" }, h("span", {}, d.left ? `${num(d.left)} slides to go today` : "Today's goal is done"), h("span", { class: "dim num" }, `${num(d.done)} / ${num(d.goal)}`)), h("span", { class: "bar" }, h("i", { style: `width:${Math.min(1, d.done / d.goal) * 100}%` }))) : null;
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
  const settings = h("button", { class: "link", onclick: () => go("ayarlar") }, "Edit dates");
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
const saveSettings = b => run(async () => { await api("settings", "POST", b); await loadKurul(); applyState(await api("state")); });
const todo = (path, method = "POST", body) => run(async () => { await api(`todos${path}`, method, body); await loadKurul(); });
const taskHead = () => ({ bugun: "Due today", yakin: `Today is clear. Next up ${kurul.today.day ? shortDay(kurul.today.day) : ""}`, sirada: kurul.daily?.left ? "For today's goal" : "Next up", bos: "No open tasks" })[kurul.today.mode];
/** Önce tik yanar ve satır kapanır, sonra sunucuya yazılır; hata olursa satır geri gelir. */
async function finish(t, row) {
  if (busy || row.classList.contains("leaving")) return;
  row.querySelector(".check").append(tik());
  row.style.height = `${row.offsetHeight}px`; row.offsetHeight; row.classList.add("leaving");
  if (!calm()) await new Promise(done => setTimeout(done, 620));
  if (await todo(`/${t.id}/close`)) undo(`${t.title} is done`, `todos/${t.id}/reopen`);
  if (row.isConnected) draw();
}
function taskRow(t) {
  return h("li", { style: accent(t.subject) }, h("button", { class: "check", "aria-label": `Finish ${t.title}`, title: "Done", onclick: e => finish(t, e.currentTarget.closest("li")) }),
    h("button", { class: "grow", "aria-label": `Edit ${t.title}`, onclick: () => taskSheet(t) }, t.title, t.topic ? h("small", {}, t.topic) : null),
    h("span", { class: "end" }, t.slides ? `${t.done ? `${num(t.done)}/` : ""}${num(t.slides)} slides` : null, t.due ? h("small", { class: t.late ? "warn" : "dim" }, `${shortDay(t.due)}${t.late ? ", late" : ""}`) : null),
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
    h("div", { class: "two" }, field("Slides", { name: "slides", type: "number", min: 0, max: 10000, inputmode: "numeric", value: t?.slides || null }), t && field("Slides done", { name: "done", type: "number", min: 0, max: 10000, inputmode: "numeric", value: t.done || null }), field("Date", { name: "due", type: "date", value: t?.due }))],
    b => { if (t && b.title !== t.title) b.subject = ""; if (t && +b.done === t.done) delete b.done; todo(t ? `/${t.id}` : "", t ? "PATCH" : "POST", b); },
    t && h("button", { type: "button", class: "link", onclick: async () => { $("#sheet").close(); if (await todo(`/${t.id}`, "DELETE")) undo(`${t.title} deleted`, `todos/${t.id}/restore`); } }, "Delete"), t ? "Save" : "Add");
}
/** Bir görevle başlatılan oturum bitince sorulur; başka cihazda cevaplanırsa kapanır. */
function askSheet() {
  const d = $("#sheet"), a = state?.ask;
  if (!a) { if (d.dataset.ask) d.close(); return; }
  if (d.open) return;
  const later = () => timer("answered"), save = done => run(async () => { await api(`todos/${a.id}`, "PATCH", { done }); await loadKurul(); });
  const finished = async () => { d.close(); if (await todo(`/${a.id}/close`)) undo(`${a.title} is done`, `todos/${a.id}/reopen`); };
  sheet("Did you finish it?", [h("p", { class: "dim", style: "margin-bottom:20px" }, a.title),
    h("button", { type: "button", class: "go wide", onclick: finished }, "Yes, it's done"),
    a.slides ? field(`Not yet. Slides done so far, out of ${num(a.slides)}`, { name: "done", type: "number", required: true, min: 0, max: a.slides, inputmode: "numeric", value: a.done || null }) : null],
    a.slides ? b => save(+b.done) : null, h("button", { type: "button", class: "link", onclick: () => { d.close(); later(); } }, "Not now"), "Save progress");
  d.dataset.ask = a.id; d.oncancel = later;
  d.querySelector(".foot").children[1].remove();
}
$("#sheet").addEventListener("close", e => { delete e.target.dataset.ask; e.target.oncancel = null; if (state?.ask) setTimeout(askSheet, 1500); });
/** Oturum ekleme ve düzeltme. Değiştirilmeyen saatin saniyesi korunur. */
function sessionSheet(s) {
  const day = ms => new Date(ms).toLocaleDateString("sv"), now = Date.now(), from = s?.startedAt ?? now - 3600000, to = s?.endedAt ?? now;
  sheet(s ? "Edit session" : "Add session", [field("Subject", { name: "subject", required: true, maxlength: 40, list: "names", value: s?.subject ?? pick }), h("datalist", { id: "names" }, state.subjects.map(x => h("option", { value: x }))), field("Topic", { name: "title", maxlength: 200, value: s?.title }),
    field("Date", { name: "date", type: "date", required: true, value: day(from) }), h("div", { class: "two" }, field("Started", { name: "from", type: "time", required: true, value: hm(from) }), field("Ended", { name: "to", type: "time", required: true, value: hm(to) })), h("p", { class: "dim" }, s?.segments.length > 1 ? "Breaks inside the session are kept." : "An end before the start counts as the next day.")],
    b => run(async () => {
      const same = b.date === day(from), startedAt = same && b.from === hm(from) ? from : new Date(`${b.date}T${b.from}`).getTime();
      let endedAt = same && b.to === hm(to) ? to : new Date(`${b.date}T${b.to}`).getTime();
      if (endedAt <= startedAt) endedAt += DAY;
      await api(s ? `sessions/${s.id}` : "sessions", s ? "PATCH" : "POST", { subject: b.subject, title: b.title, startedAt, endedAt }); await loadStats();
    }),
    s && h("button", { type: "button", class: "link", onclick: async () => { $("#sheet").close(); if (await run(async () => { await api(`sessions/${s.id}`, "DELETE"); await loadStats(); })) undo(`${s.subject} session deleted`, `sessions/${s.id}/restore`); } }, "Delete"), s ? "Save" : "Add");
}
const phoneSheet = () => run(async () => {
  const { svg, link } = await api("qr"), box = h("div", { class: "qr" });
  box.innerHTML = svg;
  sheet("Connect your phone", [h("p", { class: "dim" }, "After installing the app, scan this with the iPhone camera. The code contains your access key, so don't share it."), box, h("a", { href: link, style: "color:inherit" }, "On your phone? Open it here")]);
});

// --- Uyarılar: bu cihazın seçimi ---
const wants = k => localStorage.getItem(k) !== "off";
let audio, rang = 0;
document.addEventListener("pointerdown", () => { audio ??= new AudioContext(); if (audio.state === "suspended") audio.resume(); });
function chime() {
  if (!audio || !wants("ses")) return;
  [[0, 660], [.22, 880]].forEach(([at, hz]) => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
    o.frequency.value = hz; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.25, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + .7);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + .75);
  });
}
/** Tur ya da mola bittiğinde bir kez çalar. */
function ring(at, text) {
  if (rang === at || Date.now() + offset - at > 5000) return;
  rang = at; chime();
  if (localStorage.getItem("bildirim") === "on" && window.Notification?.permission === "granted" && document.hidden) new Notification(text);
}
function settingsPage() {
  if (!kurul || !state) return loading();
  const p = state.pomodoro, line = (label, hint, control) => h("li", {}, h("label", { class: "line" }, h("span", { class: "grow" }, label, hint ? h("small", {}, hint) : null), control));
  const input = (props, save) => h("input", { ...props, onchange: e => { if (e.target.reportValidity()) save(e.target.value); } });
  const toggle = (on, save) => h("input", { type: "checkbox", class: "switch", role: "switch", checked: on, onchange: e => save(e.target.checked, e.target) });
  const minutes = (value, max, save) => input({ type: "number", min: 1, max, required: true, inputmode: "numeric", value }, v => save(+v));
  return [h("div", { class: "split title" }, h("h1", {}, "Settings")), h("div", { class: "cols" },
    card("Block", null, h("ul", { class: "rows" },
      line("Name", null, input({ required: true, maxlength: 30, value: kurul.title }, name => saveSettings({ name }))),
      line("Finish slides by", "After this day the plan counts down to the exam", input({ type: "date", value: kurul.target }, target => saveSettings({ target }))),
      line("Exam date", null, input({ type: "date", value: kurul.exam }, exam => saveSettings({ exam }))),
      line("Slides a day", "Leave empty to split what's left over the days you have", input({ type: "number", min: 0, max: 10000, inputmode: "numeric", placeholder: kurul.daily && !kurul.daily.custom ? `Auto (${num(kurul.daily.goal)})` : "Auto", value: kurul.slidesPerDay }, slidesPerDay => saveSettings({ slidesPerDay }))))),
    card("Pomodoro", null, h("ul", { class: "rows" },
      line("Use pomodoro", "The timer pauses itself when a round is over", toggle(p.on, on => saveSettings({ pomodoro: { on } }))),
      line("Focus, minutes", null, minutes(p.focus, 180, focus => saveSettings({ pomodoro: { focus } }))),
      line("Break, minutes", null, minutes(p.rest, 60, rest => saveSettings({ pomodoro: { rest } }))))),
    card("Alerts on this device", null, h("ul", { class: "rows" },
      line("Sound", "Plays when a round or a break ends", toggle(wants("ses"), on => { localStorage.setItem("ses", on ? "on" : "off"); if (on) chime(); })),
      line("Notifications", "Shown when this tab is in the background", toggle(localStorage.getItem("bildirim") === "on" && window.Notification?.permission === "granted", async (on, el) => {
        const ok = on && window.Notification && await Notification.requestPermission() === "granted";
        localStorage.setItem("bildirim", ok ? "on" : "off"); el.checked = ok;
        if (on && !ok) notice("Your browser blocked notifications for this site");
      })))),
    card("Devices", null, h("ul", { class: "rows" },
      h("li", {}, h("span", { class: "grow" }, "iPhone or iPad", h("small", {}, "Connect the app by scanning a code")), h("button", { class: "alt small", onclick: phoneSheet }, "Show code")),
      h("li", {}, h("span", { class: "grow" }, "This browser", h("small", {}, "You'll need the access key to log in again")), h("button", { class: "alt small", onclick: logout }, "Log out")))))];
}
/** Sunucu derse ve ders numarasına göre sıralı yollar; burada yalnızca ders kartlarına bölünür. */
function bySubject(tasks, row) {
  return h("div", { class: "groups" }, [...Map.groupBy(tasks, t => t.subject)].map(([name, list]) => h("section", { class: "card group", style: accent(name) },
    h("div", { class: "split head" }, h("h3", {}, name), h("span", { class: "dim num" }, `${num(list.reduce((a, t) => a + t.slides - (t.done ?? 0), 0))} slides`)), h("ul", { class: "rows" }, list.map(row)))));
}
function doneRow(t) {
  return h("li", {}, h("button", { class: "check done", "aria-label": `Reopen ${t.title}`, title: "Reopen", onclick: () => todo(`/${t.id}/reopen`) }, tik()), h("span", { class: "grow dim" }, t.title, t.topic ? h("small", {}, t.topic) : null),
    h("span", { class: "end dim" }, t.slides ? `${num(t.slides)} slides` : null, h("small", {}, new Date(t.completedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" }))));
}
function tasksPage() {
  if (!kurul) return loading();
  return [h("div", { class: "split title" }, h("h1", {}, kurul.open.length ? "To do" : "No open tasks"), h("button", { class: "go", style: "--accent:var(--brand)", onclick: () => taskSheet() }, "Add task")),
    kurul.daily ? h("section", { class: "card" }, goalBar()) : null, bySubject(kurul.open, taskRow), kurul.closed.length ? h("section", { class: "finished" }, h("div", { class: "split title" }, h("h1", {}, "Done"), h("span", { class: "dim num" }, `${kurul.closed.length} tasks`)), bySubject(kurul.closed, doneRow)) : null];
}
function statsPage() {
  if (!stats) return loading();
  const add = h("button", { class: "link", onclick: () => sessionSheet() }, "Add session");
  if (!stats.sessions.length) return card("No sessions yet", add, h("p", { class: "dim" }, "Start and finish the timer and it shows up here."));
  const segs = segsOf(), max = Math.max(1, ...stats.weeks.map(w => w.ms));
  const chart = weekly
    ? h("div", { class: "days" }, stats.weeks.toReversed().flatMap(w => [h("span", { class: "dim" }, `Week of ${shortDay(w.day)}`), h("div", { class: "strip" }, w.ms ? h("i", { style: `left:0;width:${w.ms / max * 100}%;--accent:var(--brand)` }) : null), h("span", {}, w.ms ? dur(w.ms) : "—")]))
    : h("div", { class: "days" }, stats.days.toReversed().flatMap(d => [h("span", { class: "dim" }, asDate(d.day).toLocaleDateString("en-GB", { day: "numeric", weekday: "short" })), strip(d.day, segs), h("span", {}, d.ms ? dur(d.ms) : "—")]), hours());
  return [h("section", { class: "card hero", style: "--accent:var(--brand)" }, h("div", { class: "split head" }, h("h2", {}, "This week")), h("p", { class: "lead" }, dur(stats.week)),
      tiles([["Today", dur(stats.today)], ["Total", dur(stats.total)], ["Streak", `${stats.streak} ${stats.streak === 1 ? "day" : "days"}`], ["Best day", stats.best ? `${dur(stats.best.ms)}, ${shortDay(stats.best.day)}` : "—"]])),
    card(weekly ? "Last 8 weeks" : "Last 14 days", h("div", { class: "pick", role: "group", "aria-label": "Range" }, [["Days", false], ["Weeks", true]].map(([a, v]) => h("button", { "aria-pressed": String(weekly === v), onclick: () => { weekly = v; draw(); } }, a))), chart),
    h("div", { class: "cols" }, card("Subjects", null, h("div", { class: "share", "aria-hidden": "true" }, stats.subjects.map(s => h("i", { style: `flex:${s.total};${accent(s.name)}` }))),
        h("ul", { class: "rows" }, stats.subjects.map(s => h("li", { style: accent(s.name) }, h("span", { class: "dot" }), h("span", { class: "grow" }, s.name, h("small", {}, s.week ? `${dur(s.week)} this week` : "None this week")), h("span", { class: "end" }, dur(s.total), h("small", { class: "dim" }, `${Math.round(s.total / stats.total * 100)}%`)))))),
      card("Sessions", add, h("ul", { class: "rows" }, stats.sessions.map(s => h("li", { style: accent(s.subject) }, h("span", { class: "dot" }), h("span", { class: "grow" }, s.subject, s.title ? h("small", {}, s.title) : null),
        h("span", { class: "end" }, dur(s.ms), h("small", { class: "dim" }, `${new Date(s.startedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${hm(s.startedAt)}–${hm(s.endedAt)}`)),
        h("button", { class: "link", "aria-label": `Edit ${s.subject} session`, onclick: () => sessionSheet(s) }, "Edit"))))))];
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
function draw() {
  $("#bar").hidden = !key;
  $("#tabs").style.setProperty("--i", PAGES.findIndex(p => p[0] === page));
  for (const b of $("#tabs").children) if (b.dataset.page === page) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  // Ayarlarda yazarken gelen veri kutuyu silmesin.
  const typing = document.activeElement;
  if (key && page === "ayarlar" && shown === page && typing?.matches("main input:not(.switch)")) { tick(); return; }
  // Yeniden çizimde yazılmakta olan konu ve odak korunur.
  const active = document.activeElement, caret = active?.id === "note" ? active.selectionStart : null;
  const body = !key ? login() : { sayac: timerPage, kurul: kurulPage, gorevler: tasksPage, istatistik: statsPage, ayarlar: settingsPage }[page]();
  const kids = [body].flat(3).filter(Boolean), now = key ? page : "login", fresh = shown !== now && !kids[0].classList.contains("wait");
  // Giriş animasyonu yalnızca sayfa açılırken oynar; veri yenilenince oynamaz.
  if (fresh) shown = now;
  $("main").className = fresh ? "enter" : "";
  $("main").replaceChildren(...kids);
  if (fresh && !calm()) document.querySelectorAll("[data-count]").forEach(countUp);
  if (caret != null && $("#note")) { $("#note").focus(); $("#note").setSelectionRange(caret, caret); }
  drawnStrip = 0; tick();
}
let drawnStrip = 0, drawnTick = -1;
function tick() {
  const ms = elapsed(), on = state?.timer.status, face = $("#clock"), today = $("#today"), day = $("#day"), now = Date.now() + offset;
  if (face) { face.textContent = clock(ms); face.classList.toggle("long", ms >= 3600000); }
  const { focusEnd, restEnd } = state?.timer ?? {};
  if (focusEnd && now >= focusEnd) ring(focusEnd, "Time for a break"); else if (restEnd && now >= restEnd) ring(restEnd, "Break is over");
  if (today) today.textContent = focusEnd ? `${clock(Math.max(0, focusEnd - now) + 999)} to break` : restEnd ? (restEnd > now ? `Break, ${clock(restEnd - now + 999)} left` : "Break is over") : stats ? `${dur(stats.today + ms)} today` : "";
  const lit = ms > 0 ? Math.floor(ms / 1000) % 60 : -1;
  if (lit !== drawnTick || drawnStrip === 0) { drawnTick = lit; [...($("#ticks")?.children ?? [])].forEach((l, i) => { l.setAttribute("class", i === lit ? "on head" : i < lit ? "on" : ""); }); }
  // Kadran saniyede bir yenilenir; canlı oturum "şimdi" çizgisine kadar uzar.
  if (day && now - drawnStrip > 1000) {
    drawnStrip = now;
    const t = state?.timer, live = t && on !== "idle" ? t.segments.concat(on === "running" ? [[t.since, now]] : []).map(([a, b]) => [t.subject, a, b]) : [];
    const from = midnight(todayIso()), segs = [...segsOf(), ...live].map(([n, a, b]) => [n, Math.max(a - from, 0), Math.min(b - from, DAY)]).filter(([, a, b]) => b > a);
    day.innerHTML = segs.map(([n, a, b]) => arc(n, a, b)).join("") + `<circle class="now" cx="200" cy="16" r="6" transform="rotate(${(now - from) / DAY * 360} 200 200)"/>`;
  }
  $("#mini").style.setProperty("--accent", colorOf(state?.timer.subject ?? ""));
  $("#mini").hidden = page === "sayac" || !on || on === "idle"; $("#mini").textContent = `${clock(ms)} ${state?.timer.subject ?? ""}`;
  document.title = on && on !== "idle" ? `${clock(ms)} ${on === "paused" ? "⏸ " : ""}${state.timer.subject}` : "Study Stopwatch";
}
setInterval(tick, 250);
setInterval(() => { if (key && !document.hidden) { quietly(loadStats()); quietly(loadKurul()); } }, 600000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && key) { connect(); quietly(loadStats()); } });
draw(); connect();
