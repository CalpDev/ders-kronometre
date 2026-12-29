import AppIntents
import WidgetKit

/// Widget'ın görünüm seçimi. Dokunuştan hemen sonra ağ beklenmez, son veri gösterilir.
enum WidgetState {
    static var page: Int { get { Config.defaults.integer(forKey: "page") } set { Config.defaults.set(newValue, forKey: "page") } }
    static var pick: Int { get { Config.defaults.integer(forKey: "pick") } set { Config.defaults.set(newValue, forKey: "pick") } }
    static var cache: Data? { get { Config.defaults.data(forKey: "kurul") } set { Config.defaults.set(newValue, forKey: "kurul") } }
    static var touched: Date { get { Date(timeIntervalSince1970: Config.defaults.double(forKey: "touched")) } set { Config.defaults.set(newValue.timeIntervalSince1970, forKey: "touched") } }
}
struct ShowPage: AppIntent {
    static var title: LocalizedStringResource = "Show page"
    static var isDiscoverable = false
    @Parameter(title: "Page") var page: Int
    init() {}
    init(_ page: Int) { self.page = page }
    func perform() async throws -> some IntentResult { WidgetState.page = page; WidgetState.touched = Date(); return .result() }
}
struct NextSubject: AppIntent {
    static var title: LocalizedStringResource = "Next subject"
    static var isDiscoverable = false
    func perform() async throws -> some IntentResult { WidgetState.pick += 1; WidgetState.touched = Date(); return .result() }
}
struct RefreshKurul: AppIntent {
    static var title: LocalizedStringResource = "Refresh"
    static var isDiscoverable = false
    func perform() async throws -> some IntentResult { .result() }
}
struct FinishTask: AppIntent {
    static var title: LocalizedStringResource = "Finish task"
    static var isDiscoverable = false
    @Parameter(title: "Task") var task: Int
    init() {}
    init(_ task: Int) { self.task = task }
    func perform() async throws -> some IntentResult { try await API().data("todos/\(task)/close", "POST"); return .result() }
}
/// LiveActivityIntent uygulamanın sürecinde çalışır; canlı sayaç yalnızca oradan güncellenebilir.
struct TimerAction: LiveActivityIntent {
    static var title: LocalizedStringResource = "Study timer"
    static var isDiscoverable = false
    @Parameter(title: "Action") var action: String
    init() {}
    init(_ action: String) { self.action = action }
    func perform() async throws -> some IntentResult {
        await Live.sync(try await API().timer(action))
        WidgetCenter.shared.reloadTimelines(ofKind: "sayac")
        return .result()
    }
}
