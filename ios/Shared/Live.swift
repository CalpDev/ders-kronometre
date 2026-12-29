import ActivityKit
import AppIntents
import SwiftUI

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
    }
}
enum Live {
    /// Canlı sayacı sunucudaki durumla eşitler: başlatır, günceller veya kapatır.
    @MainActor static func sync(_ s: ServerState) async {
        let t = s.timer
        guard !t.idle else { await end(); return }
        let state = TimerActivity.ContentState(subject: t.subject, title: t.title, running: t.running, start: Date().addingTimeInterval(-t.elapsed(s.now) / 1000), banked: t.banked)
        let content = ActivityContent(state: state, staleDate: nil)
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

struct LiveClock: View {
    var state: TimerActivity.ContentState
    var body: some View {
        Group { if state.running { Text(state.start, style: .timer) } else { Text(clock(state.banked)) } }
            .monospacedDigit().lineLimit(1).minimumScaleFactor(0.6).multilineTextAlignment(.trailing)
            .foregroundStyle(state.running ? Color.ink : Color.dim)
    }
}
struct LiveName: View {
    var state: TimerActivity.ContentState
    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(state.subject).font(.system(size: 17, weight: .semibold)).foregroundStyle(subjectColor(state.subject))
            Text(state.running ? state.title : state.title.isEmpty ? "Paused" : "Paused, \(state.title)").font(.system(size: 14)).foregroundStyle(Color.dim)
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
