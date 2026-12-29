const $ = s => document.querySelector(s);
const KEY = "anahtar", ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const PAGES = [["sayac", "Timer"], ["kurul", "Block"], ["gorevler", "Tasks"], ["istatistik", "Stats"]];
let key = localStorage.getItem(KEY), page = PAGES.some(p => p[0] === location.hash.slice(1)) ? location.hash.slice(1) : "sayac";
let state = null, stats = null, kurul = null, offset = 0, socket = null, retry = 0, online = true, busy = false;
let pick = "General", note = "", weekly = false, part = 0;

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
  ws.onopen = () => { state = null; quietly(loadStats()); quietly(loadKurul()); };
  ws.onclose = () => {
    clearInterval(beat);
    if (socket !== ws || !key) return;
    online = false; notice(OFFLINE);
    setTimeout(connect, Math.min(15000, 500 * 2 ** retry++));
  };
}
function logout() { key = null; localStorage.removeItem(KEY); socket?.close(); socket = null; state = stats = kurul = null; draw(); }

// --- Parçalar ---
// Her dersin sabit bir rengi var; iOS uygulaması aynı sırayı kullanır (ios/Shared/Look.swift).
const KNOWN = ["Anatomi", "Histoloji", "Fizyoloji", "Biyokimya", "Mikrobiyoloji", "LAB"];
const colorOf = name => { const i = KNOWN.indexOf(name); return `var(--c${i >= 0 ? i : 6 + [...name].reduce((a, c) => a + c.codePointAt(0), 0) % 4})`; };
const accent = name => `--accent:${colorOf(name)}`;
const DAY = 86400000, midnight = iso => new Date(iso + "T00:00:00").getTime();
const todayIso = () => new Date().toLocaleDateString("sv");
/** Bir günün 24 saati; segs: [[ders, başlangıç, bitiş], ...] */
function strip(iso, segs, tall) {
  const from = midnight(iso);
  return h("div", { class: `strip ${tall ? "tall" : ""}`, role: "img", "aria-label": `${shortDay(iso)} study hours` }, segs.filter(([, a, b]) => b > from && a < from + DAY).map(([name, a, b]) => {
    const l = Math.max(a, from), r = Math.min(b, from + DAY);
    return h("i", { title: `${name}, ${hm(a)}–${hm(b)}`, style: `left:${(l - from) / DAY * 100}%;width:${(r - l) / DAY * 100}%;background:${colorOf(name)}` });
  }));
}
const hours = () => h("div", { class: "hours", "aria-hidden": "true" }, ["00", "06", "12", "18", "24"].map(x => h("span", {}, x)));
const hm = ms => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const segsOf = () => (stats?.sessions ?? []).flatMap(s => s.segments.map(([a, b]) => [s.subject, a, b]));
const field = (text, props) => h("label", {}, text, h("input", props));
const loading = () => h("p", { class: "dim" }, "Loading…");
const block = (...kids) => h("section", { class: "block" }, kids);
/** Sayfanın ilk ekranı ve kaydırınca gelen ayrıntılar. */
const pageOf = (view, more, hint) => [h("div", { class: "view" }, view, more && hint ? h("button", { class: "link down", onclick: () => $(".more").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }) }, hint, h("span", { "aria-hidden": "true" }, " ↓")) : null), more ? h("div", { class: "more" }, more) : null];
const track = (name, part) => h("span", { class: "track", style: accent(name) }, h("i", { style: `width:${part * 100}%` }));
const facts = list => h("ul", { class: "rows" }, list.map(([a, v]) => h("li", {}, h("span", { class: "grow dim" }, a), h("span", { class: "end" }, v))));
function tik() { const b = h("span"); b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`; return b.firstChild; }

// --- Sayfalar ---
function login() {
  const input = h("input", { type: "password", autocomplete: "current-password", required: true, name: "key" });
  return h("form", { class: "login", style: accent("Fizyoloji"), onsubmit: e => { e.preventDefault(); run(async () => {
    key = input.value.trim(); await api("state"); localStorage.setItem(KEY, key); draw(); connect();
  }); } }, h("h1", {}, "Study Stopwatch"), h("label", { class: "dim" }, "Access key", input), h("button", { class: "go" }, "Log in"));
}
function timerPage() {
  const t = state?.timer;
  if (!t) return loading();
  const idle = t.status === "idle", going = t.status === "running", name = idle ? pick : t.subject;
  const all = [...new Set(["General", ...state.subjects, pick])];
  const due = kurul?.today.tasks ?? [];
  return pageOf([h("div", { class: "stage", style: accent(name) },
    idle ? h("div", { class: "subjects", role: "group", "aria-label": "Subject" }, all.map(s => h("button", { "aria-pressed": String(s === pick), style: accent(s), onclick: () => { pick = s; draw(); } }, s)), h("button", { onclick: subjectSheet }, "+ Subject"))
      : h("p", { class: "studying" }, h("b", {}, t.subject), t.title ? ` ${t.title}` : ""),
    h("div", { class: `clock ${t.status === "paused" ? "held" : ""}`, id: "clock", role: "timer" }),
    idle ? h("form", { class: "act", onsubmit: e => { e.preventDefault(); timer("start", { subject: pick, title: note }); note = ""; } }, h("button", { class: "go" }, "Start"), h("input", { id: "note", "aria-label": "Topic", placeholder: "What are you studying?", maxlength: 200, value: note, oninput: e => { note = e.target.value; } }))
      : h("div", { class: "act" }, h("button", { class: "go", onclick: () => timer(going ? "pause" : "start") }, going ? "Pause" : "Resume"), h("button", { class: "alt", onclick: () => timer("stop") }, "Finish"), h("button", { class: "link", onclick: () => { if (confirm("Discard this session without saving?")) timer("discard"); } }, "Discard"))),
    h("section", {}, h("div", { class: "split" }, h("h2", {}, "Today"), h("span", { class: "num", id: "today" })), h("div", { id: "day" }), hours())],
    due.length ? [h("h2", {}, taskHead()), h("ul", { class: "rows" }, due.map(taskRow))] : null, `${due.length} ${due.length === 1 ? "task" : "tasks"}`);
}
function burnChart(b) {
  const W = 1000, H = 300, y = k => H - k * (H - 6), pts = b.points.map(([x, k]) => `${x * W},${y(k)}`), [lx, lk] = b.points.at(-1), box = h("div");
  const c = part ? colorOf(b.name) : "var(--text)", line = (x1, y1, x2, y2, style) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" vector-effect="non-scaling-stroke" style="${style}"/>`;
  box.innerHTML = `<svg class="burn" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Slides left chart">${line(0, H, W, H, "stroke:var(--line)")}
    <polygon points="0,${H} ${pts.join(" ")} ${lx * W},${H}" style="fill:${c};opacity:.13"/>${kurul.hasGoal ? line(0, y(1), W, y(0), "stroke:var(--dim);stroke-dasharray:2 6;stroke-width:1.5") : ""}
    <polyline points="${pts.join(" ")}" fill="none" vector-effect="non-scaling-stroke" style="stroke:${c};stroke-width:3"/>${line(lx * W, y(lk), lx * W, y(lk), `stroke:${c};stroke-width:12;stroke-linecap:round`)}</svg>`;
  return box.firstChild;
}
const countdown = (n, some, one, zero) => n == null || n < 0 ? null : n > 1 ? `${n} days ${some}` : n ? one : zero;
function kurulPage() {
  if (!kurul) return loading();
  const settings = h("button", { class: "link", onclick: settingsSheet }, "Edit dates");
  if (!kurul.total) return [h("div", { class: "split" }, h("h1", { class: "lead" }, kurul.title), settings), h("p", { class: "under dim" }, "No tasks with slides yet. Add some on the Tasks page and your progress shows up here.")];
  const b = kurul.burns[part], s = kurul.stats, max = Math.max(1, ...s.bars.map(x => x.n)), late = !part && b.ahead < 0;
  const status = part || b.ahead == null || !b.left ? `${num(b.done)} of ${num(b.total)} slides done` : late ? `${num(-b.ahead)} slides behind plan` : b.ahead ? `${num(b.ahead)} slides ahead of plan` : "Right on plan";
  return pageOf([h("div", { class: "split" }, h("h1", { class: "studying" }, kurul.title, part ? h("span", { style: `color:${colorOf(b.name)}` }, ` ${b.name}`) : null), settings),
    h("p", { class: "lead" }, b.left ? num(b.left) : "Done", b.left ? h("small", {}, " slides left") : null),
    h("div", { class: "split under" }, h("p", { class: late ? "warn" : "dim" }, status), h("p", { class: "dim num" }, [countdown(kurul.toTarget, "to target", "target is tomorrow", "target is today"), countdown(kurul.toExam, "to exam", "exam is tomorrow", "exam is today")].filter(Boolean).join(", "))),
    burnChart(b), h("div", { class: "axis" }, h("span", {}, shortDay(kurul.start)), b.daily ? h("span", { style: "color:var(--text)" }, `${num(b.daily)} a day to make it`) : null, h("span", {}, shortDay(kurul.end)))],
    h("div", { class: "cols" }, h("section", {}, h("h2", {}, "Subjects"), h("ul", { class: "rows" }, kurul.burns.slice(1).map((e, i) => h("li", {}, h("button", { class: "grow", "aria-pressed": String(part === i + 1), title: "Show on chart", style: `min-height:40px;${part === i + 1 ? `color:${colorOf(e.name)}` : ""}`, onclick: () => { part = part === i + 1 ? 0 : i + 1; draw(); scrollTo({ top: 0 }); } }, e.name), track(e.name, e.done / e.total), h("span", { class: "end dim", style: "min-width:72px" }, `${num(e.done)}/${num(e.total)}`))))),
      h("section", {}, h("div", { class: "split" }, h("h2", {}, `${num(s.pace)} slides a day`), h("span", { class: s.late ? "warn" : "dim" }, !kurul.left ? "All done" : s.finish ? `Done by ${shortDay(s.finish)} at this pace` : "Nothing finished yet")),
        h("div", { class: "bars" }, s.bars.map(x => h("div", { class: x.n ? "" : "none", title: `${shortDay(x.day)}: ${num(x.n)} slides` }, x.n ? num(x.n) : "", h("i", { style: `height:${x.n / max * 74}%` }), asDate(x.day).getDate()))),
        facts([["Best day", s.best ? `${shortDay(s.best.day)}, ${num(s.best.n)} slides` : "—"], ["Days worked", `${s.workedDays} / ${s.span}`], ["Lectures done", `${s.lessonsDone} / ${s.lessonsAll}`], ["Completed", `${Math.round(kurul.done / kurul.total * 100)}%`]]))), "Subjects and pace");
}
const todo = (path, method = "POST", body) => run(async () => { await api(`todos${path}`, method, body); await loadKurul(); });
const taskHead = () => ({ bugun: "Due today", yakin: `Today is clear. Next up ${kurul.today.day ? shortDay(kurul.today.day) : ""}`, sirada: "Next up", bos: "No open tasks" })[kurul.today.mode];
function taskRow(t) {
  return h("li", { style: accent(t.subject) }, h("button", { class: "check", "aria-label": `Finish ${t.title}`, title: "Done", onclick: () => todo(`/${t.id}/close`) }), h("span", { class: "swatch" }),
    h("button", { class: "grow", "aria-label": `Edit ${t.title}`, onclick: () => taskSheet(t) }, t.title, t.topic ? h("small", {}, t.topic) : null),
    h("span", { class: "end" }, t.slides ? `${num(t.slides)} slides` : null, t.due ? h("small", { class: t.late ? "warn" : "dim" }, `${shortDay(t.due)}${t.late ? ", late" : ""}`) : null),
    h("button", { class: "start", disabled: state?.timer.status !== "idle", "aria-label": `Start timer for ${t.title}`, onclick: () => { timer("start", { subject: t.subject, title: [t.title, t.topic].filter(Boolean).join(", "), taskId: t.id }); go("sayac"); } }, "Start"));
}
const values = form => Object.fromEntries(new FormData(form));
function sheet(name, body, save, extra, action = "Save") {
  const d = $("#sheet"), close = h("button", { type: "button", class: save ? "link" : "alt", onclick: () => d.close() }, save ? "Cancel" : "Close");
  d.replaceChildren(h("form", { style: accent("Fizyoloji"), onsubmit: e => { e.preventDefault(); d.close(); save?.(values(e.target)); } }, h("h2", {}, name), ...body, h("div", { class: "foot" }, ...[extra, close, save && h("button", { class: "go" }, action)].filter(Boolean))));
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
function tasksPage() {
  if (!kurul) return loading();
  const d = kurul.today, shown = new Set(d.tasks.map(t => t.id)), rest = kurul.open.filter(t => !shown.has(t.id));
  return [h("div", { class: "split", style: "margin-bottom:28px;align-items:center" }, h("h1", { class: "lead", style: "font-size:clamp(34px,5vw,64px)" }, taskHead()), h("button", { class: "alt", onclick: () => taskSheet() }, "Add task")),
    d.tasks.length ? h("ul", { class: "rows" }, d.tasks.map(taskRow)) : null, rest.length ? block(h("h2", {}, "Later"), h("ul", { class: "rows" }, rest.map(taskRow))) : null,
    kurul.closed.length ? block(h("h2", {}, "Done"), h("ul", { class: "rows" }, kurul.closed.map(t => h("li", {}, h("button", { class: "check done", "aria-label": `Reopen ${t.title}`, title: "Reopen", onclick: () => todo(`/${t.id}/reopen`) }, tik()), h("span", { class: "grow dim" }, t.title, t.topic ? h("small", {}, t.topic) : null), h("span", { class: "end dim" }, new Date(t.completedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })))))) : null];
}
function statsPage() {
  if (!stats) return loading();
  if (!stats.sessions.length) return [h("h1", { class: "lead" }, "No sessions yet"), h("p", { class: "under dim" }, "Start and finish the timer and it shows up here.")];
  const segs = segsOf(), max = Math.max(1, ...stats.weeks.map(w => w.ms));
  const chart = weekly
    ? h("div", { class: "days" }, stats.weeks.toReversed().flatMap(w => [h("span", { class: "dim" }, `Week of ${shortDay(w.day)}`), h("div", { class: "strip" }, w.ms ? h("i", { style: `left:0;width:${w.ms / max * 100}%;background:var(--text)` }) : null), h("span", {}, w.ms ? dur(w.ms) : "—")]))
    : h("div", { class: "days" }, stats.days.toReversed().flatMap(d => [h("span", { class: "dim" }, asDate(d.day).toLocaleDateString("en-GB", { day: "numeric", weekday: "short" })), strip(d.day, segs), h("span", {}, d.ms ? dur(d.ms) : "—")]), hours());
  return pageOf([h("p", { class: "studying" }, "This week"), h("h1", { class: "lead" }, dur(stats.week)),
    h("p", { class: "under dim" }, `${dur(stats.today)} today, ${dur(stats.total)} in total.${stats.streak > 1 ? ` ${stats.streak} days in a row.` : ""}`),
    block(h("div", { class: "split" }, h("h2", {}, weekly ? "Last 8 weeks" : "Last 14 days"), h("div", { class: "pick", role: "group", "aria-label": "Range" }, [["Days", false], ["Weeks", true]].map(([a, v]) => h("button", { "aria-pressed": String(weekly === v), onclick: () => { weekly = v; draw(); } }, a)))), chart)],
    h("div", { class: "cols" }, h("section", {}, h("h2", {}, "Subjects"), h("div", { class: "share", "aria-hidden": "true" }, stats.subjects.map(s => h("i", { style: `flex:${s.total};background:${colorOf(s.name)}` }))),
        h("ul", { class: "rows" }, stats.subjects.map(s => h("li", { style: accent(s.name) }, h("span", { class: "swatch" }), h("span", { class: "grow" }, s.name, h("small", {}, s.week ? `${dur(s.week)} this week` : "None this week")), h("span", { class: "end" }, dur(s.total), h("small", { class: "dim" }, `${Math.round(s.total / stats.total * 100)}%`)))))),
      h("section", {}, h("h2", {}, "Sessions"), h("ul", { class: "rows" }, stats.sessions.map(s => h("li", { style: accent(s.subject) }, h("span", { class: "swatch" }), h("span", { class: "grow" }, s.subject, s.title ? h("small", {}, s.title) : null),
        h("span", { class: "end" }, dur(s.ms), h("small", { class: "dim" }, `${new Date(s.startedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${hm(s.startedAt)}–${hm(s.endedAt)}`)),
        h("button", { class: "link", "aria-label": `Delete ${s.subject} session`, onclick: () => { if (confirm("Delete this session?")) run(async () => { await api(`sessions/${s.id}`, "DELETE"); await loadStats(); }); } }, "Delete")))))), "Subjects and sessions");
}

function go(p) { page = p; history.replaceState(null, "", "#" + p); draw(); scrollTo(0, 0); }
$("#mini").onclick = () => go("sayac");
function draw() {
  $("#bar").hidden = !key;
  $("#tabs").replaceChildren(...PAGES.map(([id, name]) => h("button", { "aria-current": id === page ? "page" : null, onclick: () => go(id) }, name)));
  // Yeniden çizimde yazılmakta olan konu ve odak korunur.
  const active = document.activeElement, caret = active?.id === "note" ? active.selectionStart : null;
  const body = !key ? login() : { sayac: timerPage, kurul: kurulPage, gorevler: tasksPage, istatistik: statsPage }[page]();
  $("main").replaceChildren(...[body].flat(3).filter(Boolean));
  if (caret != null && $("#note")) { $("#note").focus(); $("#note").setSelectionRange(caret, caret); }
  drawnStrip = 0; tick();
}
let drawnStrip = 0;
function tick() {
  const ms = elapsed(), on = state?.timer.status, face = $("#clock"), today = $("#today"), day = $("#day"), now = Date.now() + offset;
  if (face) { face.textContent = clock(ms); face.classList.toggle("long", ms >= 3600000); }
  if (today) today.textContent = stats ? dur(stats.today + ms) : "";
  // Şerit saniyede bir yenilenir; canlı oturum "şimdi" çizgisine kadar uzar.
  if (day && now - drawnStrip > 1000) {
    drawnStrip = now;
    const t = state?.timer, live = t && on !== "idle" ? t.segments.concat(on === "running" ? [[t.since, now]] : []).map(([a, b]) => [t.subject, a, b]) : [];
    const el = strip(todayIso(), [...segsOf(), ...live], true);
    el.append(h("i", { class: "now", style: `left:${(now - midnight(todayIso())) / DAY * 100}%` })); day.replaceChildren(el);
  }
  $("#mini").hidden = page === "sayac" || !on || on === "idle"; $("#mini").textContent = `${clock(ms)} ${state?.timer.subject ?? ""}`;
  document.title = on && on !== "idle" ? `${clock(ms)} ${on === "paused" ? "⏸ " : ""}${state.timer.subject}` : "Study Stopwatch";
}
setInterval(tick, 250);
setInterval(() => { if (key && !document.hidden) { quietly(loadStats()); quietly(loadKurul()); } }, 600000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && key) { connect(); quietly(loadStats()); } });
draw(); connect();
