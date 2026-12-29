import ActivityKit
import SwiftUI
import WidgetKit

extension WidgetFamily { var size: WidgetSize { switch self { case .systemSmall: .small; case .systemMedium: .medium; case .systemExtraLarge: .extraLarge; default: .large } } }
private let notReady = Config.group == nil ? "The widget can't reach the app's data. The app was signed without its App Group." : "Open the app and connect to your server first"

struct KurulEntry: TimelineEntry { var date: Date; var kurul: Kurul?; var message: String?; var page = 0; var pick = 0 }
struct KurulProvider: TimelineProvider {
    func placeholder(in context: Context) -> KurulEntry { KurulEntry(date: Date()) }
    func getSnapshot(in context: Context, completion: @escaping (KurulEntry) -> Void) { Task { completion(await load()) } }
    func getTimeline(in context: Context, completion: @escaping (Timeline<KurulEntry>) -> Void) {
        Task {
            let midnight = Calendar.current.startOfDay(for: Date()).addingTimeInterval(86402)
            completion(Timeline(entries: [await load()], policy: .after(min(midnight, Date().addingTimeInterval(1800)))))
        }
    }
    private func load() async -> KurulEntry {
        var entry = KurulEntry(date: Date(), page: WidgetState.page, pick: WidgetState.pick)
        guard Config.ready else { entry.message = notReady; return entry }
        let cached = WidgetState.cache.flatMap { try? JSONDecoder().decode(Kurul.self, from: $0) }
        if let cached, Date().timeIntervalSince(WidgetState.touched) < 3 { entry.kurul = cached; return entry }
        do {
            let data = try await API().data("kurul")
            entry.kurul = try JSONDecoder().decode(Kurul.self, from: data)
            WidgetState.cache = data
        } catch { entry.kurul = cached; entry.message = error.localizedDescription }
        return entry
    }
}
struct KurulWidget: Widget {
    struct Content: View {
        @Environment(\.widgetFamily) private var family
        var entry: KurulEntry
        var body: some View {
            KurulWidgetView(kurul: entry.kurul, message: entry.message, page: entry.page, pick: entry.pick, size: family.size)
                .containerBackground(.black, for: .widget).widgetURL(URL(string: "kronometre://kurul"))
        }
    }
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "kurul", provider: KurulProvider()) { Content(entry: $0) }
            .configurationDisplayName("Block").description("Slides left, today's lectures and stats.")
            .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .systemExtraLarge]).contentMarginsDisabled()
    }
}

struct TimerEntry: TimelineEntry { var date: Date; var timer: TimerInfo?; var start = Date(); var message: String? }
struct TimerProvider: TimelineProvider {
    func placeholder(in context: Context) -> TimerEntry { TimerEntry(date: Date()) }
    func getSnapshot(in context: Context, completion: @escaping (TimerEntry) -> Void) { Task { completion(await load()) } }
    func getTimeline(in context: Context, completion: @escaping (Timeline<TimerEntry>) -> Void) {
        Task { completion(Timeline(entries: [await load()], policy: .after(Date().addingTimeInterval(900)))) }
    }
    private func load() async -> TimerEntry {
        guard Config.ready else { return TimerEntry(date: Date(), message: notReady) }
        do {
            let s: ServerState = try await API().get("state"), now = Date()
            return TimerEntry(date: now, timer: s.timer, start: now.addingTimeInterval(-s.timer.elapsed(s.now) / 1000))
        } catch { return TimerEntry(date: Date(), message: error.localizedDescription) }
    }
}
struct TimerWidget: Widget {
    struct Content: View {
        @Environment(\.widgetFamily) private var family
        var entry: TimerEntry
        var body: some View {
            Group {
                if family == .accessoryRectangular {
                    VStack(alignment: .leading) {
                        Text(entry.timer.map { $0.idle ? "Timer" : $0.subject } ?? "Timer").font(.headline).lineLimit(1)
                        if let t = entry.timer { if t.running { Text(entry.start, style: .timer).font(.title2).monospacedDigit() } else { Text(clock(t.banked)).font(.title2).monospacedDigit() } }
                    }.frame(maxWidth: .infinity, alignment: .leading)
                } else { TimerWidgetView(timer: entry.timer, start: entry.start, message: entry.message, size: family.size) }
            }.containerBackground(.black, for: .widget).widgetURL(URL(string: "kronometre://sayac"))
        }
    }
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "sayac", provider: TimerProvider()) { Content(entry: $0) }
            .configurationDisplayName("Timer").description("Start, pause and finish the study timer.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular]).contentMarginsDisabled()
    }
}

struct TimerLive: Widget {
    private let link = URL(string: "kronometre://sayac")
    private func icon(_ s: TimerActivity.ContentState) -> some View { Image(systemName: s.running ? "stopwatch.fill" : "pause.fill").foregroundStyle(subjectColor(s.subject)) }
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: TimerActivity.self) { context in
            LiveLockView(state: context.state.shown(stale: context.isStale)).activityBackgroundTint(.black).activitySystemActionForegroundColor(Color.ink).widgetURL(link)
        } dynamicIsland: { context in
            let state = context.state.shown(stale: context.isStale)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { LiveName(state: state).padding(.leading, 6) }
                DynamicIslandExpandedRegion(.trailing) { LiveClock(state: state).font(.system(size: 30, weight: .bold)).frame(width: 130, alignment: .trailing).padding(.trailing, 6) }
                DynamicIslandExpandedRegion(.bottom) { LiveButtons(state: state).padding(.top, 6) }
            } compactLeading: {
                icon(state)
            } compactTrailing: {
                LiveClock(state: state).font(.system(size: 14, weight: .semibold)).frame(width: 54, alignment: .trailing)
            } minimal: {
                icon(state)
            }.keylineTint(subjectColor(state.subject)).widgetURL(link)
        }
    }
}

@main struct Widgets: WidgetBundle { var body: some Widget { KurulWidget(); TimerWidget(); TimerLive() } }
