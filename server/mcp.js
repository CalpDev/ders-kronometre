// Claude eklentisi: durumsuz "streamable HTTP" MCP sunucusu.
const ZONE = "Europe/Istanbul";
const str = description => ({ type: "string", description });
const ids = { type: "array", items: { type: "integer" }, minItems: 1, maxItems: 200, description: "Görev kimlikleri" };
const fields = {
  title: str("Kısa ders adı, ör. 'Anatomi 5'"), topic: str("Konu, ör. 'Üst ekstremite kasları'"),
  subject: str("Ders. Boş bırakılırsa başlıktan bulunur"), slides: { type: "integer", minimum: 0, description: "Slayt sayısı" },
  due: str("YYYY-AA-GG; boş metin tarihi siler"),
};
const TOOLS = [
  { name: "kurul", readOnly: true, description: "Kurul görevleri (kimlikleriyle), kalan slayt, plana göre durum, sınava kalan gün.", props: {}, run: room => room.kurul(ZONE) },
  { name: "gorev_ekle", description: "Bir veya daha çok kurul görevi ekler.", required: ["tasks"],
    props: { tasks: { type: "array", minItems: 1, maxItems: 200, items: { type: "object", properties: { ...fields, completedAt: str("Zaten bitmiş görevin bitiş anı, ISO 8601") }, required: ["title"] } } }, run: (room, a) => ({ ids: room.addTodos(a.tasks) }) },
  { name: "gorev_guncelle", description: "Bir görevin yalnızca verilen alanlarını değiştirir.", required: ["id"], props: { id: { type: "integer" }, ...fields, done: { type: "integer", minimum: 0, description: "Bitirilen slayt sayısı (yarım kalan ders)" } }, run: (room, { id, ...b }) => { room.editTodo(id, b); return { ok: true }; } },
  { name: "gorev_bitir", description: "Görevleri bitti işaretler; done=false geri açar.", required: ["ids"], props: { ids, done: { type: "boolean" } }, run: (room, a) => { room.finishTodos(a.ids, a.done !== false); return { ok: true }; } },
  { name: "gorev_sil", destructive: true, description: "Görevleri siler; yalnızca bir gün içinde geri alınabilir. Biten görev için gorev_bitir kullan.", required: ["ids"], props: { ids }, run: (room, a) => { room.deleteTodos(a.ids); return { ok: true }; } },
  { name: "kurul_ayarla", description: "Kurul adını, sınav gününü veya slaytların bitmesi gereken hedef günü değiştirir.", props: { name: str("Kurul adı"), exam: str("Sınav günü, YYYY-AA-GG"), target: str("Hedef gün, YYYY-AA-GG"), slidesPerDay: { type: "integer", minimum: 0, description: "Günlük slayt hedefi; 0 otomatik hesaplar" } }, run: (room, a) => room.setSettings(a) },
  { name: "sayac", description: "Ders kronometresinin durumu. action verilirse uygular: start başlatır veya devam ettirir, stop bitirip kaydeder, discard kaydetmeden siler.",
    props: { action: { type: "string", enum: ["start", "pause", "stop", "discard"] }, subject: str("Ders (start ile)"), title: str("Konu (start ile)"), taskId: { type: "integer", description: "Kurul görevi (start ile)" } },
    run: async (room, a) => { if (a.action) await room.act(a); return room.state(); } },
  { name: "istatistik", readOnly: true, description: "Çalışma süreleri (milisaniye): bugün, hafta, dersler, son oturumlar.", props: {}, run: room => room.stats(ZONE) },
];
const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];

async function answer(room, { method, params }) {
  if (method === "initialize") return {
    protocolVersion: VERSIONS.includes(params?.protocolVersion) ? params.protocolVersion : VERSIONS[0],
    capabilities: { tools: {} }, serverInfo: { name: "ders-kronometre", version: "1.0.0" },
    instructions: "Kullanıcının ders kronometresi ve kurul görevleri. Bir görevi değiştirmeden önce kimliğini 'kurul' aracından al.",
  };
  if (method === "ping") return {};
  if (method === "tools/list") return { tools: TOOLS.map(t => ({
    name: t.name, description: t.description, inputSchema: { type: "object", properties: t.props, required: t.required ?? [] },
    annotations: { readOnlyHint: !!t.readOnly, destructiveHint: !!t.destructive, openWorldHint: false },
  })) };
  if (method === "tools/call") {
    const tool = TOOLS.find(t => t.name === params?.name);
    if (!tool) return null;
    const args = params.arguments ?? {}, missing = (tool.required ?? []).filter(k => args[k] == null);
    try {
      if (missing.length) throw new RangeError(`Eksik alan: ${missing.join(", ")}`);
      if (args.ids && !Array.isArray(args.ids)) throw new RangeError("ids bir liste olmalı");
      return { content: [{ type: "text", text: JSON.stringify(await tool.run(room, args)) }] };
    } catch (e) {
      if (!(e instanceof RangeError)) throw e;
      return { isError: true, content: [{ type: "text", text: e.message }] };
    }
  }
  return null;
}

export async function mcp(room, request) {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
  const m = await request.json();
  if (m?.id === undefined || !m.method) return new Response(null, { status: 202 });
  const result = await answer(room, m);
  return Response.json({ jsonrpc: "2.0", id: m.id, ...(result ? { result } : { error: { code: -32601, message: "Bilinmeyen yöntem veya araç" } }) });
}
