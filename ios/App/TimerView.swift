import SwiftUI

/// Bir günün 24 saati; çalışılan süreler dersin renginde.
struct DayStrip: View {
    var day: Date
    var segments: [(name: String, from: Double, to: Double)]
    var now: Double? = nil
    var body: some View {
        Canvas { c, size in
            let bar = CGRect(x: 0, y: (size.height - 10) / 2, width: size.width, height: 10)
            c.fill(Path(roundedRect: bar, cornerRadius: 5), with: .color(.hair))
            let start = Calendar.current.startOfDay(for: day).timeIntervalSince1970 * 1000, x = { (ms: Double) in (ms - start) / 86_400_000 * size.width }
            for s in segments where s.to > start && s.from < start + 86_400_000 {
                let l = max(0, x(s.from)), r = min(size.width, x(s.to))
                c.fill(Path(roundedRect: CGRect(x: l, y: bar.minY, width: max(4, r - l), height: 10), cornerRadius: 5), with: .color(subjectColor(s.name)))
            }
            if let now { c.fill(Path(roundedRect: CGRect(x: x(now) - 2, y: bar.minY - 5, width: 4, height: 20), cornerRadius: 2), with: .color(.ink)) }
        }.accessibilityHidden(true)
    }
}
struct Hours: View {
    var body: some View { HStack { ForEach(["00", "06", "12", "18"], id: \.self) { Text($0); Spacer() }; Text("24") }.font(.caption2).monospacedDigit().foregroundStyle(Color.dim).accessibilityHidden(true) }
}
extension Stats { var segments: [(name: String, from: Double, to: Double)] { sessions.flatMap { s in s.segments.filter { $0.count == 2 }.map { (s.subject, $0[0], $0[1]) } } } }

struct Controls: View {
    @EnvironmentObject private var store: Store
    var timer: TimerInfo
    var start: () -> Void
    var body: some View {
        HStack(spacing: 12) {
            Button { timer.running ? store.act("pause") : timer.idle ? start() : store.act("start") } label: { Text(timer.running ? "Pause" : timer.idle ? "Start" : "Resume").foregroundStyle(Color.ground).frame(maxWidth: .infinity, minHeight: 34) }
                .buttonStyle(.borderedProminent)
            if !timer.idle { Button { store.act("stop") } label: { Text("Finish").foregroundStyle(Color.ink).frame(maxWidth: .infinity, minHeight: 34) }.buttonStyle(.bordered).tint(.dim) }
        }.font(.headline).controlSize(.large).buttonBorderShape(.roundedRectangle(radius: 14))
    }
}
struct TimerView: View {
    @EnvironmentObject private var store: Store
    @AppStorage("subject") private var subject = "General"
    @State private var title = ""
    @State private var full = false
    @State private var adding = false
    @State private var newSubject = ""
    @State private var discarding = false
    var body: some View {
        NavigationStack {
            Group { if let t = store.timer { list(t) } else { ProgressView() } }
                .navigationTitle(store.online ? "Timer" : "Connecting…").navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .topBarLeading) { Menu { Button("Disconnect", role: .destructive) { store.disconnect() } } label: { Label("More", systemImage: "ellipsis") } }
                    ToolbarItem(placement: .topBarTrailing) { Button { full = true } label: { Label("Full screen", systemImage: "arrow.up.left.and.arrow.down.right") } }
                }
                .fullScreenCover(isPresented: $full) { FullTimer() }
                .alert("New subject", isPresented: $adding) { TextField("Subject name", text: $newSubject); Button("Add") { let s = newSubject.trimmingCharacters(in: .whitespaces); if !s.isEmpty { subject = s }; newSubject = "" }; Button("Cancel", role: .cancel) { newSubject = "" } }
                .confirmationDialog("Discard this session without saving?", isPresented: $discarding, titleVisibility: .visible) { Button("Discard session", role: .destructive) { store.act("discard") } }
        }
    }
    private func list(_ t: TimerInfo) -> some View {
        let color = subjectColor(t.idle ? subject : t.subject), names = store.state?.subjects ?? []
        return List {
            Section {
                VStack(alignment: .leading, spacing: 18) {
                    TimelineView(.periodic(from: .now, by: 1)) { c in
                        Text(clock(store.elapsed(max(c.date, Date())))).font(.system(size: 104, weight: .bold)).fontWidth(.condensed).monospacedDigit().lineLimit(1).minimumScaleFactor(0.4)
                            .foregroundStyle(t.status == "paused" ? Color.dim : Color.ink).frame(maxWidth: .infinity, alignment: .leading)
                    }
                    Controls(timer: t) { store.act("start", ["subject": subject, "title": title]); title = "" }.tint(color)
                }.listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
            }
            Section {
                if t.idle {
                    Picker("Subject", selection: Binding(get: { subject }, set: { if $0 == "\u{0}" { adding = true } else { subject = $0 } })) {
                        ForEach(["General"] + names.filter { $0 != "General" } + (names.contains(subject) || subject == "General" ? [] : [subject]), id: \.self) { Text($0).tag($0) }
                        Text("New subject…").tag("\u{0}")
                    }.tint(color)
                    TextField("What are you studying?", text: $title)
                } else {
                    LabeledContent("Subject") { Text(t.subject).foregroundStyle(color) }
                    if !t.title.isEmpty { LabeledContent("Topic", value: t.title) }
                    Button("Discard", role: .destructive) { discarding = true }
                }
            }
            Section("Today") {
                TimelineView(.periodic(from: .now, by: 1)) { c in
                    let now = store.serverNow(c.date), live = t.segments.filter { $0.count == 2 }.map { (name: t.subject, from: $0[0], to: $0[1]) } + (t.running ? [(name: t.subject, from: t.since ?? now, to: now)] : [])
                    VStack(spacing: 8) {
                        LabeledContent("Total", value: dur((store.stats?.today ?? 0) + store.elapsed(c.date))).monospacedDigit()
                        DayStrip(day: c.date, segments: (store.stats?.segments ?? []) + live, now: now).frame(height: 24)
                        Hours()
                    }.padding(.vertical, 4)
                }
            }
        }
    }
}
/// Yatay tutulabilen, ekranı açık tutan büyük sayaç. Dokununca düğmeler gizlenir.
struct FullTimer: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    @AppStorage("subject") private var subject = "General"
    @State private var controls = true
    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if let t = store.timer {
                VStack(alignment: .leading, spacing: 0) {
                    HStack {
                        VStack(alignment: .leading) { Text(t.idle ? subject : t.subject).font(.title2.weight(.semibold)).foregroundStyle(subjectColor(t.idle ? subject : t.subject)); if !t.title.isEmpty { Text(t.title).foregroundStyle(Color.dim).lineLimit(1) } }
                        Spacer()
                        Button { dismiss() } label: { Image(systemName: "xmark").font(.title3.weight(.semibold)).frame(width: 44, height: 44) }.accessibilityLabel("Close").opacity(controls ? 1 : 0)
                    }
                    Spacer(minLength: 0)
                    TimelineView(.periodic(from: .now, by: 1)) { c in
                        Text(clock(store.elapsed(max(c.date, Date())))).font(.system(size: 420, weight: .bold)).fontWidth(.condensed).monospacedDigit().lineLimit(1).minimumScaleFactor(0.05)
                            .foregroundStyle(t.status == "paused" ? Color.dim : Color.ink).frame(maxWidth: .infinity)
                    }
                    Spacer(minLength: 0)
                    Controls(timer: t) { store.act("start", ["subject": subject]) }.tint(subjectColor(t.idle ? subject : t.subject)).frame(maxWidth: 460).opacity(controls ? 1 : 0).allowsHitTesting(controls)
                }.padding(24)
            }
        }
        .contentShape(Rectangle()).onTapGesture { withAnimation(.easeOut(duration: 0.2)) { controls.toggle() } }
        .statusBarHidden().persistentSystemOverlays(.hidden).preferredColorScheme(.dark)
        .onAppear { UIApplication.shared.isIdleTimerDisabled = true }.onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
    }
}
