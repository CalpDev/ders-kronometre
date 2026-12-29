import SwiftUI
import WidgetKit

@MainActor final class Store: ObservableObject {
    @Published var state: ServerState?
    @Published var kurul: Kurul?
    @Published var stats: Stats?
    @Published var error: String?
    @Published var online = true
    @Published var ready = Config.ready
    /// Birkaç saniye görünen "geri al" çubuğu.
    struct Undo: Equatable { var id = UUID(); var text: String; var path: String }
    @Published var undo: Undo?
    private var offset = 0.0
    private var link: Task<Void, Never>?

    var timer: TimerInfo? { state?.timer }
    func serverNow(_ date: Date = Date()) -> Double { date.timeIntervalSince1970 * 1000 + offset }
    func elapsed(_ date: Date = Date()) -> Double { state?.timer.elapsed(serverNow(date)) ?? 0 }

    private func apply(_ s: ServerState) {
        if let old = state, s.timer.rev < old.timer.rev { return }
        let changed = state?.timer.rev != s.timer.rev
        offset = s.now - Date().timeIntervalSince1970 * 1000
        state = s
        if changed { WidgetCenter.shared.reloadTimelines(ofKind: "sayac"); Task { await Live.sync(s) } }
    }
    func loadStats() async { do { stats = try await API().get("stats") } catch { report(error) } }
    func loadKurul() async {
        do {
            let data = try await API().data("kurul")
            kurul = try JSONDecoder().decode(Kurul.self, from: data)
            if data != WidgetState.cache { WidgetState.cache = data; WidgetCenter.shared.reloadTimelines(ofKind: "kurul") }
        } catch { report(error) }
    }
    func refresh() async { async let a: Void = loadStats(); async let b: Void = loadKurul(); _ = await (a, b) }
    private func report(_ e: Error) { if !(e is CancellationError) { error = e.localizedDescription } }

    func act(_ action: String, _ extra: [String: Any] = [:]) { Task { do { apply(try await API().timer(action, extra)) } catch { report(error) } } }
    func start(_ t: KTask) { act("start", ["subject": t.subject, "title": [t.title, t.topic].filter { !$0.isEmpty }.joined(separator: ", "), "taskId": t.id]) }
    /// Görev ve ayar değişiklikleri; ardından kurul yeniden okunur.
    func change(_ path: String, _ method: String = "POST", _ body: [String: Any]? = nil) {
        Task { await send(path, method, body) }
    }
    @discardableResult private func send(_ path: String, _ method: String, _ body: [String: Any]? = nil) async -> Bool {
        do {
            try await API().data(path, method, body)
            if path.hasPrefix("sessions") { await loadStats() } else { await loadKurul() }
            return true
        } catch { report(error); return false }
    }
    /// Geri alınabilen değişiklik: başarılı olunca çubuk çıkar.
    func change(_ path: String, _ method: String = "POST", undo text: String, with back: String) {
        Task { if await send(path, method) { show(Undo(text: text, path: back)) } }
    }
    private func show(_ u: Undo) {
        withAnimation(.spring(duration: 0.35)) { undo = u }
        Task { try? await Task.sleep(for: .seconds(7)); if undo?.id == u.id { withAnimation { undo = nil } } }
    }
    func takeBack() {
        guard let u = undo else { return }
        withAnimation { undo = nil }
        change(u.path)
    }
    func finish(_ id: Int, _ title: String) { change("todos/\(id)/close", undo: "\(title) is done", with: "todos/\(id)/reopen") }
    /// Ayar değişikliği; pomodoro sayacın durumunu da etkiler.
    func setting(_ body: [String: Any]) {
        // Art arda basışlar kaybolmasın diye pomodoro cevabı beklemeden güncellenir.
        if let p = body["pomodoro"] as? [String: Any], var now = state?.pomodoro {
            now.on = p["on"] as? Bool ?? now.on; now.focus = p["focus"] as? Int ?? now.focus; now.rest = p["rest"] as? Int ?? now.rest
            state?.pomodoro = now
        }
        Task { if await send("settings", "POST", body) { do { apply(try await API().get("state")) } catch { report(error) } } }
    }

    func connect(server: String, key: String) async throws {
        var address = server.trimmingCharacters(in: .whitespaces)
        while address.hasSuffix("/") { address.removeLast() }
        if !address.contains("://") { address = "https://" + address }
        let s: ServerState = try await API(server: address, key: key.trimmingCharacters(in: .whitespaces)).get("state")
        stop(); state = nil
        Config.server = address; Config.key = key.trimmingCharacters(in: .whitespaces)
        apply(s); ready = true; start()
        WidgetCenter.shared.reloadAllTimelines()
    }
    func disconnect() {
        stop(); Config.server = ""; Config.key = ""; WidgetState.cache = nil
        state = nil; kurul = nil; stats = nil; undo = nil; ready = false
        Task { await Live.end() }
        WidgetCenter.shared.reloadAllTimelines()
    }

    // Uygulama ekrandayken açık kalan canlı bağlantı.
    func start() {
        guard ready, link == nil else { return }
        link = Task { [weak self] in
            var wait = 0.5
            while !Task.isCancelled {
                if await self?.listen() == true { wait = 0.5 }
                if Task.isCancelled { return }
                self?.online = false
                try? await Task.sleep(for: .seconds(wait)); wait = min(15, wait * 2)
            }
        }
    }
    func stop() { link?.cancel(); link = nil }
    /// Bağlantı kapanana kadar dinler; en az bir mesaj geldiyse true.
    private func listen() async -> Bool {
        guard var request = try? API().request("ws"), let url = request.url, var parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return false }
        parts.scheme = "wss"; request.url = parts.url
        let socket = URLSession.shared.webSocketTask(with: request)
        socket.resume()
        let beat = Task { while !Task.isCancelled { try? await Task.sleep(for: .seconds(20)); try? await socket.send(.string("ping")) } }
        defer { beat.cancel(); socket.cancel(with: .goingAway, reason: nil) }
        return await withTaskCancellationHandler {
            var heard = false
            while !Task.isCancelled, let message = try? await socket.receive() {
                guard case .string(let text) = message, let data = text.data(using: .utf8), let kind = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["type"] as? String else { continue }
                if !heard { heard = true; online = true; Task { await refresh() } }
                switch kind {
                case "state": if let s = try? JSONDecoder().decode(ServerState.self, from: data) { apply(s) }
                case "stats": await loadStats()
                case "kurul": await loadKurul()
                default: break
                }
            }
            return heard
        } onCancel: { socket.cancel(with: .goingAway, reason: nil) }
    }

    #if DEBUG
    /// CI ekran görüntüleri: sunucu yerine Demo klasöründeki örnek cevaplar.
    func loadDemo() {
        func read<T: Decodable>(_ name: String) -> T {
            let url = Bundle.main.url(forResource: name, withExtension: "json", subdirectory: "Demo")!
            return try! JSONDecoder().decode(T.self, from: Data(contentsOf: url))
        }
        apply(read("state")); kurul = read("kurul"); stats = read("stats"); ready = true
    }
    #endif
}
