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
    var color: Color
    var start: () -> Void
    var body: some View {
        HStack(spacing: 12) {
            Button(timer.running ? "Pause" : timer.idle ? "Start" : "Resume") { if timer.running { store.act("pause") } else if timer.idle { start() } else { store.act("start") } }
                .buttonStyle(GlowButton(color: color))
            if !timer.idle { Button("Finish") { store.act("stop") }.buttonStyle(GlowButton(color: color, filled: false)).transition(.scale(scale: 0.8).combined(with: .opacity)) }
        }
        .animation(.spring(duration: 0.4), value: timer.status)
        .sensoryFeedback(.impact, trigger: timer.status)
    }
}
/// Kadran, ortasındaki süre ve arkasındaki ışıma.
struct Face: View {
    @EnvironmentObject private var store: Store
    var timer: TimerInfo
    var color: Color
    var body: some View {
        ZStack {
            Circle().fill(color).padding(50).blur(radius: 55).modifier(Breathe(on: timer.running, rest: 0, low: 0.1, high: 0.24))
            TimelineView(.periodic(from: .now, by: 1)) { c in
                let date = max(c.date, Date()), now = store.serverNow(date), elapsed = store.elapsed(date)
                ZStack {
                    Dial(color: color, segments: segments(now), now: now, elapsed: elapsed, paused: timer.status == "paused")
                    VStack(spacing: 4) {
                        Text(clock(elapsed)).font(.system(size: 60, weight: .bold)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.4)
                            .contentTransition(.numericText()).animation(.snappy(duration: 0.3), value: Int(elapsed / 1000))
                            .foregroundStyle(timer.status == "paused" ? Color.dim : Color.ink)
                        Text(line(now, elapsed)).font(.subheadline).monospacedDigit().foregroundStyle(Color.dim)
                    }.padding(.horizontal, 74)
                }
            }
        }.frame(maxWidth: 380)
    }
    private func line(_ now: Double, _ elapsed: Double) -> String {
        if let end = timer.focusEnd { return "\(clock(max(0, end - now) + 999)) to break" }
        if let end = timer.restEnd { return end > now ? "Break, \(clock(end - now + 999)) left" : "Break is over" }
        return "\(dur((store.stats?.today ?? 0) + elapsed)) today"
    }
    private func segments(_ now: Double) -> [(name: String, from: Double, to: Double)] {
        var all = store.stats?.segments ?? []
        for s in timer.segments where s.count == 2 { all.append((name: timer.subject, from: s[0], to: s[1])) }
        if timer.running, let since = timer.since { all.append((name: timer.subject, from: since, to: now)) }
        return all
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
    @Environment(\.horizontalSizeClass) private var width
    private var color: Color {
        guard let t = store.timer, !t.idle else { return subjectColor(subject) }
        return subjectColor(t.subject)
    }
    var body: some View {
        NavigationStack {
            Group { if let t = store.timer { page(t) } else { ProgressView() } }
                .stage()
                .navigationTitle(store.online ? "Timer" : "Connecting…").navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .topBarTrailing) { Button { full = true } label: { Label("Full screen", systemImage: "arrow.up.left.and.arrow.down.right") } }
                }
                .fullScreenCover(isPresented: $full) { FullTimer() }
                .alert("New subject", isPresented: $adding) { TextField("Subject name", text: $newSubject); Button("Add") { let s = newSubject.trimmingCharacters(in: .whitespaces); if !s.isEmpty { subject = s }; newSubject = "" }; Button("Cancel", role: .cancel) { newSubject = "" } }
                .confirmationDialog("Discard this session without saving?", isPresented: $discarding, titleVisibility: .visible) { Button("Discard session", role: .destructive) { store.act("discard") } }
        }
    }
    @ViewBuilder private func page(_ t: TimerInfo) -> some View {
        // iPad'de kadran solda sabit, bugün ve sıradaki görevler sağda.
        if width == .regular {
            HStack(alignment: .center, spacing: 20) {
                ScrollView { main(t).padding(.vertical, 24) }.scrollBounceBehavior(.basedOnSize).defaultScrollAnchor(.center)
                ScrollView { side.padding(.vertical, 24).padding(.trailing, 24) }.scrollBounceBehavior(.basedOnSize).defaultScrollAnchor(.center)
            }.frame(maxWidth: 1100)
        } else {
            ScrollView { VStack(spacing: 22) { main(t); side.padding(.horizontal, 20) }.padding(.vertical, 12) }.scrollDismissesKeyboard(.interactively)
        }
    }
    private func main(_ t: TimerInfo) -> some View {
        VStack(spacing: 22) {
            if t.idle { chips } else {
                VStack(spacing: 2) { Text(t.subject).font(.title3.weight(.semibold)).foregroundStyle(color); if !t.title.isEmpty { Text(t.title).foregroundStyle(Color.dim).multilineTextAlignment(.center) } }.frame(minHeight: 48).padding(.horizontal, 20)
            }
            Face(timer: t, color: color)
            VStack(spacing: 14) {
                if t.idle {
                    TextField("What are you studying?", text: $title).padding(.horizontal, 16).frame(height: 52)
                        .background(Color.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                        .overlay { RoundedRectangle(cornerRadius: 18, style: .continuous).strokeBorder(Color.hair, lineWidth: 1) }
                }
                Controls(timer: t, color: color) { store.act("start", ["subject": subject, "title": title]); title = "" }
                HStack(spacing: 20) {
                    if let p = store.state?.pomodoro {
                        Button { store.setting(["pomodoro": ["on": !p.on]]) } label: { Label("Pomodoro \(p.focus)/\(p.rest)", systemImage: p.on ? "checkmark" : "timer").foregroundStyle(p.on ? Color.ink : Color.dim).padding(.horizontal, 14).frame(height: 38).background(p.on ? Color.hair : Color.clear, in: Capsule()) }.accessibilityValue(p.on ? "On" : "Off")
                    }
                    if !t.idle { Button("Discard") { discarding = true }.foregroundStyle(Color.dim).frame(minHeight: 40) }
                }.font(.subheadline.weight(.medium)).buttonStyle(.plain)
            }.padding(.horizontal, 20).frame(maxWidth: 460)
        }.animation(.spring(duration: 0.5), value: t.status)
    }
    private var side: some View { VStack(spacing: 16) { today; next } }
    @ViewBuilder private var next: some View {
        if let k = store.kurul, !k.today.tasks.isEmpty {
            VStack(alignment: .leading, spacing: 14) {
                Text(k.today.mode == "bugun" ? "Due today" : k.daily?.left ?? 0 > 0 ? "For today's goal" : "Next up").font(.headline)
                if let d = k.daily { GoalBar(daily: d) }
                ForEach(k.today.tasks.prefix(5)) { t in
                    HStack(spacing: 12) {
                        Button { store.finish(t.id, t.title) } label: { Image(systemName: "square").font(.title2).foregroundStyle(subjectColor(t.subject)) }.accessibilityLabel("Finish \(t.title)")
                        VStack(alignment: .leading, spacing: 1) { Text(t.title); if t.slides > 0 { Text(t.amount).font(.subheadline).foregroundStyle(Color.dim) } }.frame(maxWidth: .infinity, alignment: .leading)
                        if store.timer?.idle == true { Button("Start") { store.start(t) }.font(.subheadline.weight(.semibold)).foregroundStyle(subjectColor(t.subject)).padding(.horizontal, 14).frame(height: 34).background(subjectColor(t.subject).opacity(0.14), in: Capsule()).accessibilityLabel("Start timer for \(t.title)") }
                    }.buttonStyle(.plain)
                }
            }.cardBox()
        }
    }
    private var names: [String] {
        let known = (store.state?.subjects ?? []).filter { $0 != "General" }
        return ["General"] + known + (known.contains(subject) || subject == "General" ? [] : [subject])
    }
    private var chips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(names, id: \.self) { name in
                    Chip(name: name, color: subjectColor(name), on: name == subject) { withAnimation(.spring(duration: 0.35)) { subject = name } }
                }
                Chip(name: "+ Subject", color: Color.dim, on: false) { adding = true }
            }.padding(.horizontal, 20).padding(.vertical, 12)
        }.sensoryFeedback(.selection, trigger: subject)
    }
    /// Bugünün ders dağılımı; gün sınırını aşan süreler kırpılır.
    private var split: [(name: String, ms: Double)] {
        let start = Calendar.current.startOfDay(for: Date()).timeIntervalSince1970 * 1000
        var sum: [String: Double] = [:]
        for s in store.stats?.segments ?? [] {
            let ms = min(s.to, start + 86_400_000) - max(s.from, start)
            if ms > 0 { sum[s.name, default: 0] += ms }
        }
        return sum.map { (name: $0.key, ms: $0.value) }.sorted { $0.ms > $1.ms }
    }
    private var today: some View {
        let list = split, most = max(1, list.first?.ms ?? 1)
        return VStack(alignment: .leading, spacing: 14) {
            Text("Today").font(.headline)
            if list.isEmpty { Text("Finish a session and it shows up here.").foregroundStyle(Color.dim) }
            ForEach(list, id: \.name) { x in
                HStack(spacing: 12) {
                    Text(x.name).lineLimit(1)
                    Spacer()
                    Track(part: x.ms / most, color: subjectColor(x.name)).frame(width: 90)
                    Text(dur(x.ms)).monospacedDigit().frame(width: 84, alignment: .trailing)
                }
            }
        }.cardBox()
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
                        Text(clock(store.elapsed(max(c.date, Date())))).font(.system(size: 420, weight: .bold)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.05)
                            .contentTransition(.numericText()).foregroundStyle(t.status == "paused" ? Color.dim : Color.ink).frame(maxWidth: .infinity)
                    }
                    Spacer(minLength: 0)
                    Controls(timer: t, color: subjectColor(t.idle ? subject : t.subject)) { store.act("start", ["subject": subject]) }.frame(maxWidth: 460).opacity(controls ? 1 : 0).allowsHitTesting(controls)
                }.padding(24)
            }
        }
        .contentShape(Rectangle()).onTapGesture { withAnimation(.easeOut(duration: 0.2)) { controls.toggle() } }
        .statusBarHidden().persistentSystemOverlays(.hidden).preferredColorScheme(.dark)
        .onAppear { UIApplication.shared.isIdleTimerDisabled = true }.onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
    }
}
