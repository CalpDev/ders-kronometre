import ActivityKit
import AppIntents
import SwiftUI
import UserNotifications

/// Kilit ekranı ve Dynamic Island'daki canlı sayaç.
struct TimerActivity: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var subject: String
        var title: String
        var running: Bool
        /// Sayaç çalışırken sıfır noktasının telefon saatine çevrilmiş hali.
        var start: Date
        /// Duraklatılmışken gösterilen süre (ms).
        var banked: Double
        /// Pomodoro: turun ve molanın telefon saatine göre bitişi.
        var focusEnd: Date?
        var restEnd: Date?
        var rest = 5
        /// Uygulama kapalıyken tur biterse iOS görünümü "eskimiş" sayar; mola buradan gösterilir.
        func shown(stale: Bool) -> ContentState {
            guard stale, running, let end = focusEnd else { return self }
            var s = self
            s.running = false; s.focusEnd = nil; s.restEnd = end.addingTimeInterval(Double(rest) * 60)
            s.banked = end.timeIntervalSince(start) * 1000
            return s
        }
    }
}
enum Live {
    /// Canlı sayacı sunucudaki durumla eşitler: başlatır, günceller veya kapatır.
    @MainActor static func sync(_ s: ServerState) async {
        await show(s)
        await Alerts.sync(s)
    }
    @MainActor private static func show(_ s: ServerState) async {
        let t = s.timer
        func local(_ ms: Double?) -> Date? { ms.map { Date().addingTimeInterval(($0 - s.now) / 1000) } }
        guard !t.idle else { await end(); return }
        let state = TimerActivity.ContentState(subject: t.subject, title: t.title, running: t.running, start: Date().addingTimeInterval(-t.elapsed(s.now) / 1000), banked: t.banked, focusEnd: local(t.focusEnd), restEnd: local(t.restEnd), rest: s.pomodoro?.rest ?? 5)
        let content = ActivityContent(state: state, staleDate: state.focusEnd)
        let shown = Activity<TimerActivity>.activities.filter { $0.activityState == .active || $0.activityState == .stale }
        if let first = shown.first {
            await first.update(content)
            for extra in shown.dropFirst() { await extra.end(nil, dismissalPolicy: .immediate) }
        } else if ActivityAuthorizationInfo().areActivitiesEnabled {
            // iOS izin vermezse (kapalı ayar, arka plan) sayaç yine çalışır; yalnızca kilit ekranında görünmez.
            _ = try? Activity.request(attributes: TimerActivity(), content: content, pushType: nil)
        }
    }
    @MainActor static func end() async {
        for a in Activity<TimerActivity>.activities { await a.end(nil, dismissalPolicy: .immediate) }
    }
}

/// Tur ve mola bitince çalan yerel bildirimler.
enum Alerts {
    static var on: Bool { get { Config.defaults.object(forKey: "alerts") as? Bool ?? true } set { Config.defaults.set(newValue, forKey: "alerts") } }
    static func sync(_ s: ServerState) async {
        let center = UNUserNotificationCenter.current(), t = s.timer
        center.removePendingNotificationRequests(withIdentifiers: ["focus", "rest"])
        guard on, let p = s.pomodoro, p.on, t.focusEnd != nil || t.restEnd != nil else { return }
        guard (try? await center.requestAuthorization(options: [.alert, .sound])) == true else { return }
        if let end = t.focusEnd {
            add("focus", "Time for a break", "Take \(p.rest) minutes.", (end - s.now) / 1000)
            add("rest", "Break is over", "Ready for the next round?", (end - s.now) / 1000 + Double(p.rest) * 60)
        } else if let end = t.restEnd { add("rest", "Break is over", "Ready for the next round?", (end - s.now) / 1000) }
    }
    static func clear() { UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: ["focus", "rest"]) }
    private static func add(_ id: String, _ title: String, _ body: String, _ seconds: Double) {
        // Bir saniye erken: sunucunun tam o anda gelen "durdu" mesajı bekleyen bildirimi silmesin.
        let seconds = seconds - 1
        guard seconds > 0 else { return }
        let content = UNMutableNotificationContent()
        content.title = title; content.body = body; content.sound = .default
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: content, trigger: UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)))
    }
}

struct LiveClock: View {
    var state: TimerActivity.ContentState
    var body: some View {
        Group { if let end = state.running ? state.focusEnd : state.restEnd, end > Date() { Text(timerInterval: Date()...end, countsDown: true) } else if state.running { Text(state.start, style: .timer) } else { Text(clock(state.banked)) } }
            .monospacedDigit().lineLimit(1).minimumScaleFactor(0.6).multilineTextAlignment(.trailing)
            .foregroundStyle(state.running || state.restEnd != nil ? Color.ink : Color.dim)
    }
}
struct LiveName: View {
    var state: TimerActivity.ContentState
    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(state.subject).font(.system(size: 17, weight: .semibold)).foregroundStyle(subjectColor(state.subject))
            Text(state.running ? state.title : [state.restEnd == nil ? "Paused" : "Break", state.title].filter { !$0.isEmpty }.joined(separator: ", ")).font(.system(size: 14)).foregroundStyle(Color.dim)
        }.lineLimit(1)
    }
}
struct LiveButtons: View {
    var state: TimerActivity.ContentState
    var body: some View {
        HStack(spacing: 8) {
            Button(intent: TimerAction(state.running ? "pause" : "start")) {
                Text(state.running ? "Pause" : "Resume").foregroundStyle(Color.ground).frame(maxWidth: .infinity).frame(height: 38).background(subjectColor(state.subject), in: RoundedRectangle(cornerRadius: 11))
            }
            Button(intent: TimerAction("stop")) {
                Text("Finish").foregroundStyle(Color.ink).frame(maxWidth: .infinity).frame(height: 38).background(Color.hair, in: RoundedRectangle(cornerRadius: 11))
            }
        }.font(.system(size: 15, weight: .semibold)).buttonStyle(.plain)
    }
}
struct LiveLockView: View {
    var state: TimerActivity.ContentState
    var body: some View {
        VStack(spacing: 12) {
            HStack(spacing: 12) {
                LiveName(state: state).frame(maxWidth: .infinity, alignment: .leading)
                LiveClock(state: state).font(.system(size: 40, weight: .bold)).frame(width: 170, alignment: .trailing)
            }
            LiveButtons(state: state)
        }.padding(16).dynamicTypeSize(.large)
    }
}
