import SwiftUI

struct KurulView: View {
    @EnvironmentObject private var store: Store
    @State private var picked = "", editing = false
    var body: some View {
        NavigationStack {
            Group {
                if let k = store.kurul { if k.total > 0 { list(k) } else { ContentUnavailableView("No slides yet", systemImage: "chart.line.downtrend.xyaxis", description: Text("Add tasks with a slide count and your progress shows up here.")) } } else { ProgressView() }
            }
            .navigationTitle(store.kurul?.title ?? "Block")
            .toolbar { Button { editing = true } label: { Label("Dates", systemImage: "calendar") }.disabled(store.kurul == nil) }
            .sheet(isPresented: $editing) { if let k = store.kurul { SettingsSheet(kurul: k) } }
            .refreshable { await store.loadKurul() }
        }
    }
    private func list(_ k: Kurul) -> some View {
        let b = k.burns.first { $0.name == picked } ?? k.burns[0], whole = b.name.isEmpty, s = k.stats
        let behind = whole && b.left > 0 && (b.ahead ?? 0) < 0
        let status = !whole || b.ahead == nil || b.left == 0 ? "\(num(b.done)) of \(num(b.total)) slides done" : behind ? "\(num(-(b.ahead ?? 0))) slides behind plan" : b.ahead == 0 ? "Right on plan" : "\(num(b.ahead ?? 0)) slides ahead of plan"
        return List {
            Section {
                VStack(alignment: .leading, spacing: 4) {
                    if !whole { Text(b.name).font(.headline).foregroundStyle(subjectColor(b.name)) }
                    HStack(alignment: .firstTextBaseline) { Text(b.left > 0 ? num(b.left) : "Done").font(.system(size: 64, weight: .bold)).fontWidth(.condensed).monospacedDigit(); if b.left > 0 { Text("slides left").font(.title3.weight(.medium)) } }
                    Text(status).foregroundStyle(behind ? Color.warn : Color.dim)
                    BurnChart(burn: b, plan: whole && k.hasGoal, color: whole ? .ink : subjectColor(b.name)).frame(height: 180).padding(.top, 14)
                    HStack { Text(shortDay(k.start)); Spacer(); Text(shortDay(k.end)) }.font(.caption).foregroundStyle(Color.dim)
                }.padding(.vertical, 6)
                if b.daily > 0 { LabeledContent("Daily pace to make it", value: "\(num(b.daily)) slides") }
                if let n = k.toTarget, n >= 0 { LabeledContent("Until target", value: "\(n) day\(n == 1 ? "" : "s")") }
                if let n = k.toExam, n >= 0 { LabeledContent("Until exam", value: "\(n) day\(n == 1 ? "" : "s")") }
            }
            Section("Subjects") {
                ForEach(k.burns.dropFirst()) { e in
                    Button { withAnimation { picked = picked == e.name ? "" : e.name } } label: {
                        HStack(spacing: 12) { Text(e.name).foregroundStyle(picked == e.name ? subjectColor(e.name) : Color.ink); Spacer(); Text("\(num(e.done))/\(num(e.total))").monospacedDigit().foregroundStyle(Color.dim); Track(part: Double(e.done) / Double(max(1, e.total)), color: subjectColor(e.name)).frame(width: 90) }
                    }.accessibilityHint("Shows on the chart")
                }
            }
            Section("Pace") {
                VStack(alignment: .leading, spacing: 10) {
                    Text("\(num(s.pace)) slides a day").font(.title2.bold())
                    Text(k.left == 0 ? "All done" : s.finish.map { "Done by \(shortDay($0)) at this pace" } ?? "Nothing finished yet").foregroundStyle(s.late ? Color.warn : Color.dim)
                    Bars(items: s.bars.map { ($0.day, $0.n, dayNumber($0.day)) }).frame(height: 150)
                }.padding(.vertical, 6)
                LabeledContent("Best day", value: s.best.map { "\(shortDay($0.day)), \(num($0.n)) slides" } ?? "—")
                LabeledContent("Days worked", value: "\(s.workedDays) / \(s.span)")
                LabeledContent("Lectures done", value: "\(s.lessonsDone) / \(s.lessonsAll)")
            }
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
struct SettingsSheet: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    @State private var name: String, target: Date?, exam: Date?
    init(kurul: Kurul) { _name = State(initialValue: kurul.title); _target = State(initialValue: kurul.target.map(isoDate)); _exam = State(initialValue: kurul.exam.map(isoDate)) }
    var body: some View {
        NavigationStack {
            Form {
                TextField("Block name", text: $name)
                Section { OptionalDate(title: "Finish slides by", date: $target) } footer: { Text("Once that date passes, the plan counts down to the exam.") }
                Section { OptionalDate(title: "Exam date", date: $exam) }
            }.navigationTitle("Block").navigationBarTitleDisplayMode(.inline).toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Save") { store.change("settings", "POST", ["name": name, "target": target.map(isoString) ?? "", "exam": exam.map(isoString) ?? ""]); dismiss() } }
            }
        }
    }
}
