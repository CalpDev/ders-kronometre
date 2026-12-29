import { DurableObject } from "cloudflare:workers";
import qrcode from "qrcode-generator";
import { SUBJECTS, kurulOf, subjectOf } from "./kurul.js";
import { mcp } from "./mcp.js";
import { statsOf } from "./stats.js";
import { iso, parseIso, validZone } from "./days.js";

const json = (data, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const fail = (error, status) => json({ error }, status);
const text = (v, max) => String(v ?? "").trim().slice(0, max);
/** Boş değer tarihi siler; bozuk tarih hatadır. */
const date = v => {
  if (v == null || v === "") return null;
  const day = parseIso(v);
  if (day == null || iso(day) !== String(v)) throw new RangeError(`Date must be YYYY-MM-DD: ${v}`);
  return iso(day);
};
const count = v => { const n = Math.floor(Number(v ?? 0)); if (!(n >= 0 && n <= 10000)) throw new RangeError("Invalid slide count"); return n; };

/** Başka yerden aktarılan bitmiş görevin bitiş anı (ISO); yoksa görev açıktır. */
const finished = v => {
  if (v == null || v === "") return null;
  const at = Date.parse(v);
  if (!(at > 0 && at <= Date.now())) throw new RangeError(`Invalid completion time: ${v}`);
  return at;
};

async function sameKey(given, expected) {
  const hash = s => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  const [a, b] = await Promise.all([hash(given), hash(expected)]);
  return crypto.subtle.timingSafeEqual(a, b);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/") && url.pathname !== "/mcp") return env.ASSETS.fetch(request);
    if (!env.APP_KEY || env.APP_KEY.length < 16) return fail("APP_KEY is not set on the server (at least 16 characters)", 500);
    // Tarayıcı WebSocket'e başlık ekleyemez; anahtarı alt protokol olarak yollar.
    const protocols = (request.headers.get("Sec-WebSocket-Protocol") ?? "").split(",").map(s => s.trim());
    const given = (request.headers.get("Authorization") ?? "").replace(/^Bearer /, "") || (protocols[0] === "kronometre" ? protocols[1] ?? "" : "");
    if (!(await sameKey(given, env.APP_KEY))) return fail("Wrong key", 401);
    if (url.pathname === "/api/qr") {
      const link = `kronometre://bagla?sunucu=${encodeURIComponent(url.origin)}&anahtar=${encodeURIComponent(env.APP_KEY)}`;
      const qr = qrcode(0, "M"); qr.addData(link); qr.make();
      return json({ link, svg: qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true }) });
    }
    return env.ROOM.get(env.ROOM.idFromName("ev")).fetch(request);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, subject TEXT NOT NULL, title TEXT NOT NULL, started_at INTEGER NOT NULL, ended_at INTEGER NOT NULL, segments TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS todos (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, topic TEXT NOT NULL, subject TEXT NOT NULL, slides INTEGER NOT NULL, due TEXT, completed_at INTEGER);
      CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL);
    `);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }
  get(k) { const r = this.sql.exec("SELECT v FROM kv WHERE k = ?", k).toArray()[0]; return r ? JSON.parse(r.v) : null; }
  set(k, v) { this.sql.exec("INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v", k, JSON.stringify(v)); }

  // timer: { status: "idle"|"running"|"paused", subject, title, taskId, startedAt, since, segments, rev }
  timer() { return this.get("timer") ?? { status: "idle", subject: "", title: "", taskId: null, startedAt: null, since: null, segments: [], rev: 0 }; }
  state() {
    const t = this.timer(), { segments } = t;
    const used = this.sql.exec("SELECT subject FROM sessions GROUP BY subject ORDER BY MAX(ended_at) DESC LIMIT 30").toArray().map(r => r.subject);
    return { type: "state", now: Date.now(), timer: { ...t, banked: segments.reduce((a, [f, e]) => a + e - f, 0) }, subjects: [...new Set([...SUBJECTS, ...used])] };
  }
  broadcast(message) {
    const body = JSON.stringify(message);
    for (const ws of this.ctx.getWebSockets()) try { ws.send(body); } catch {}
  }

  act({ action, subject, title, taskId }) {
    const t = this.timer(), now = Date.now();
    const bank = () => { if (t.status === "running" && now > t.since) t.segments.push([t.since, now]); t.since = null; };
    const label = () => { t.subject = text(subject, 40) || "General"; t.title = text(title, 200); t.taskId = Number(taskId) || null; };
    // İki cihaz aynı düğmeye basarsa ikincisi bir şeyi bozmaz.
    switch (action) {
      case "start":
        if (t.status === "idle") { label(); Object.assign(t, { status: "running", startedAt: now, since: now, segments: [] }); }
        else if (t.status === "paused") Object.assign(t, { status: "running", since: now });
        else return;
        break;
      case "pause": if (t.status !== "running") return; bank(); t.status = "paused"; break;
      case "label": if (t.status === "idle") return; label(); break;
      case "stop":
      case "discard":
        if (t.status === "idle") return;
        bank();
        if (action === "stop" && t.segments.length)
          this.sql.exec("INSERT INTO sessions (subject, title, started_at, ended_at, segments) VALUES (?, ?, ?, ?, ?)", t.subject, t.title, t.startedAt, t.segments.at(-1)[1], JSON.stringify(t.segments));
        Object.assign(t, { status: "idle", subject: "", title: "", taskId: null, startedAt: null, since: null, segments: [] });
        break;
      default: throw new RangeError("Unknown action");
    }
    t.rev++;
    this.set("timer", t);
    this.broadcast(this.state());
    if (action === "stop") this.broadcast({ type: "stats" });
  }

  settings() { return { name: this.env.KURUL_NAME, target: this.env.TARGET_DATE, exam: null, ...this.get("settings") }; }
  setSettings(b) {
    const s = this.settings();
    if ("name" in b) s.name = text(b.name, 30) || s.name;
    if ("exam" in b) s.exam = date(b.exam);
    if ("target" in b) s.target = date(b.target);
    this.set("settings", s);
    this.broadcast({ type: "kurul" });
    return s;
  }
  kurul(zone) {
    const tasks = this.sql.exec("SELECT * FROM todos").toArray().map(({ completed_at, ...t }) => ({ ...t, completedAt: completed_at }));
    return kurulOf(this.settings(), tasks, Date.now(), zone);
  }
  addTodos(list) {
    if (!Array.isArray(list) || !list.length || list.length > 200) throw new RangeError("1-200 tasks required");
    // Önce hepsi denetlenir; biri bozuksa hiçbiri eklenmez.
    const rows = list.map(b => {
      const title = text(b?.title, 200);
      if (!title) throw new RangeError("Task title is empty");
      return [title, text(b.topic, 300), text(b.subject, 40) || subjectOf(title), count(b.slides), date(b.due), finished(b.completedAt)];
    });
    const ids = rows.map(r => this.sql.exec("INSERT INTO todos (title, topic, subject, slides, due, completed_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id", ...r).one().id);
    this.broadcast({ type: "kurul" });
    return ids;
  }
  todo(id) {
    const t = this.sql.exec("SELECT * FROM todos WHERE id = ?", Number(id) || 0).toArray()[0];
    if (!t) throw new RangeError(`No such task: ${id}`);
    return t;
  }
  editTodo(id, b) {
    const t = this.todo(id);
    if ("title" in b) t.title = text(b.title, 200) || t.title;
    if ("topic" in b) t.topic = text(b.topic, 300);
    if ("subject" in b) t.subject = text(b.subject, 40) || subjectOf(t.title);
    if ("slides" in b) t.slides = count(b.slides);
    if ("due" in b) t.due = date(b.due);
    this.sql.exec("UPDATE todos SET title = ?, topic = ?, subject = ?, slides = ?, due = ? WHERE id = ?", t.title, t.topic, t.subject, t.slides, t.due, t.id);
    this.broadcast({ type: "kurul" });
  }
  finishTodos(ids, done) {
    const found = ids.map(id => this.todo(id));
    // Zaten bitmiş görevin bitiş günü değişmez.
    for (const t of found) if (done !== (t.completed_at != null)) this.sql.exec("UPDATE todos SET completed_at = ? WHERE id = ?", done ? Date.now() : null, t.id);
    this.broadcast({ type: "kurul" });
  }
  deleteTodos(ids) {
    const found = ids.map(id => this.todo(id));
    for (const t of found) this.sql.exec("DELETE FROM todos WHERE id = ?", t.id);
    this.broadcast({ type: "kurul" });
  }
  stats(zone) {
    const rows = this.sql.exec("SELECT * FROM sessions ORDER BY started_at DESC").toArray();
    return statsOf(rows.map(r => ({ id: r.id, subject: r.subject, title: r.title, startedAt: r.started_at, endedAt: r.ended_at, segments: JSON.parse(r.segments) })), Date.now(), zone);
  }

  async fetch(request) {
    try { return await this.route(request); }
    catch (e) {
      if (e instanceof RangeError || e instanceof SyntaxError) return fail(e.message, 400);
      throw e;
    }
  }
  async route(request) {
    const url = new URL(request.url), at = `${request.method} ${url.pathname}`, zone = validZone(url.searchParams.get("tz") || "Europe/Istanbul");
    let m;
    if (url.pathname === "/api/ws") {
      if (request.headers.get("Upgrade") !== "websocket") return fail("WebSocket expected", 426);
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server);
      server.send(JSON.stringify(this.state()));
      const headers = request.headers.has("Sec-WebSocket-Protocol") ? { "Sec-WebSocket-Protocol": "kronometre" } : {};
      return new Response(null, { status: 101, webSocket: client, headers });
    }
    if (at === "GET /api/state") return json(this.state());
    if (at === "POST /api/timer") { this.act((await request.json()) ?? {}); return json(this.state()); }
    if (at === "GET /api/stats") return json(this.stats(zone));
    if (url.pathname === "/mcp") return mcp(this, request);
    if (request.method === "DELETE" && (m = /^\/api\/sessions\/(\d+)$/.exec(url.pathname))) {
      this.sql.exec("DELETE FROM sessions WHERE id = ?", +m[1]);
      this.broadcast({ type: "stats" });
      return json({ ok: true });
    }
    if (at === "GET /api/kurul") return json(this.kurul(zone));
    if (at === "POST /api/settings") return json(this.setSettings((await request.json()) ?? {}));
    if (at === "POST /api/todos") return json({ ids: this.addTodos([await request.json()]) }, 201);
    if ((m = /^\/api\/todos\/(\d+)(?:\/(close|reopen))?$/.exec(url.pathname))) {
      if (request.method === "POST" && m[2]) this.finishTodos([m[1]], m[2] === "close");
      else if (request.method === "PATCH" && !m[2]) this.editTodo(m[1], (await request.json()) ?? {});
      else if (request.method === "DELETE" && !m[2]) this.deleteTodos([m[1]]);
      else return fail("Not found", 404);
      return json({ ok: true });
    }
    return fail("Not found", 404);
  }
  webSocketMessage() {}
  webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch {} }
}
