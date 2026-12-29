import SwiftUI

struct KurulView: View {
    @EnvironmentObject private var store: Store
    @State private var picked = ""
    @Binding var tab: String
    init(tab: Binding<String>) { _tab = tab }
    @State private var drawn = 0.0
    @Environment(\.accessibilityReduceMotion) private var calm
    var body: some View {
        NavigationStack {
            Group {
                if let k = store.kurul { if k.total > 0 { list(k) } else { ContentUnavailableView("No slides yet", systemImage: "chart.line.downtrend.xyaxis", description: Text("Add tasks with a slide count and your progress shows up here.")) } } else { ProgressView() }
            }
            .stage()
            .navigationTitle(store.kurul?.title ?? "Block")
            .toolbar { Button { tab = "ayarlar" } label: { Label("Dates", systemImage: "calendar") } }
            .refreshable { await store.loadKurul() }
        }
    }
    private func planText(_ b: Burn, whole: Bool) -> String {
        guard whole, b.left > 0, let ahead = b.ahead else { return "\(num(b.done)) of \(num(b.total)) slides done" }
        if ahead == 0 { return "Right on plan" }
        return ahead < 0 ? "\(num(-ahead)) slides behind plan" : "\(num(ahead)) slides ahead of plan"
    }
    private func bestText(_ s: Kurul.Pace) -> String {
        guard let best = s.best else { return "—" }
        return "\(shortDay(best.day)), \(num(best.n)) slides"
    }
    private func paceText(_ k: Kurul) -> String {
        if k.left == 0 { return "All done" }
        guard let finish = k.stats.finish else { return "Nothing finished yet" }
        return "Done by \(shortDay(finish)) at this pace"
    }
    private func subjectRow(_ e: Burn) -> some View {
        let on = picked == e.name, color = subjectColor(e.name)
        return Button { withAnimation { picked = on ? "" : e.name } } label: {
            HStack(spacing: 12) {
                Text(e.name).foregroundStyle(on ? color : Color.ink)
                Spacer()
                Text("\(num(e.done))/\(num(e.total))").monospacedDigit().foregroundStyle(Color.dim)
                Track(part: Double(e.done) / Double(max(1, e.total)), color: color).frame(width: 90)
            }
        }.accessibilityHint("Shows on the chart")
    }
    private func list(_ k: Kurul) -> some View {
        let b = k.burns.first { $0.name == picked } ?? k.burns[0], whole = b.name.isEmpty, s = k.stats
        let tone: Color = whole ? .ink : subjectColor(b.name)
        let behind = whole && b.left > 0 && (b.ahead ?? 0) < 0
        let status = planText(b, whole: whole)
        return Columns {
            Section {
                VStack(alignment: .leading, spacing: 4) {
                    if !whole { Text(b.name).font(.headline).foregroundStyle(subjectColor(b.name)) }
                    HStack(alignment: .firstTextBaseline) { Text(b.left > 0 ? num(b.left) : "Done").font(.system(size: 64, weight: .bold)).monospacedDigit().contentTransition(.numericText()); if b.left > 0 { Text("slides left").font(.title3.weight(.medium)) } }
                    Text(status).foregroundStyle(behind ? Color.warn : Color.dim)
                    BurnChart(burn: b, plan: whole && k.hasGoal, color: tone, drawn: drawn).frame(height: 180).padding(.top, 14)
                    HStack { Text(shortDay(k.start)); Spacer(); Text(shortDay(k.end)) }.font(.caption).foregroundStyle(Color.dim)
                }.padding(.vertical, 6)
                .onAppear { if calm { drawn = 1 } else { withAnimation(.easeOut(duration: 1.1)) { drawn = 1 } } }
                .onDisappear { drawn = 0 }
                if b.daily > 0 { LabeledContent("Daily pace to make it", value: "\(num(b.daily)) slides") }
                if let n = k.toTarget, n >= 0 { LabeledContent("Until target", value: "\(n) day\(n == 1 ? "" : "s")") }
                if let n = k.toExam, n >= 0 { LabeledContent("Until exam", value: "\(n) day\(n == 1 ? "" : "s")") }
                if whole, let d = k.daily { GoalBar(daily: d) }
            }.listRowBackground(Color.card)
        } right: {
            Section("Subjects") {
                ForEach(Array(k.burns.dropFirst())) { subjectRow($0) }
            }.listRowBackground(Color.card)
            Section("Pace") {
                VStack(alignment: .leading, spacing: 10) {
                    Text("\(num(s.pace)) slides a day").font(.title2.bold())
                    Text(paceText(k)).foregroundStyle(s.late ? Color.warn : Color.dim)
                    Bars(items: s.bars.map { ($0.day, $0.n, dayNumber($0.day)) }).frame(height: 150)
                }.padding(.vertical, 6)
                LabeledContent("Best day", value: bestText(s))
                LabeledContent("Days worked", value: "\(s.workedDays) / \(s.span)")
                LabeledContent("Lectures done", value: "\(s.lessonsDone) / \(s.lessonsAll)")
            }.listRowBackground(Color.card)
        }
    }
}
/// Açılıp kapatılabilen tarih satırı.
struct OptionalDate: View {
    var title: String
    @Binding var date: Date?
    var body: some View {
        Toggle(title, isOn: Binding(get: { date != nil }, set: { date = $0 ? Date() : nil })).tint(.green)
        if let day = date { DatePicker("Date", selection: Binding(get: { day }, set: { date = $0 }), displayedComponents: .date).environment(\.locale, Locale(identifier: "en_GB")) }
    }
}
