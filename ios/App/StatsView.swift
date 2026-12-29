import SwiftUI

struct StatsView: View {
    @EnvironmentObject private var store: Store
    @State private var weekly = false
    @State private var adding = false
    @State private var editing: Stats.Session?
    var body: some View {
        NavigationStack {
            Group { if let s = store.stats { list(s) } else { ProgressView() } }
                .stage().navigationTitle("Stats").refreshable { await store.loadStats() }
                .toolbar { Button { adding = true } label: { Label("Add session", systemImage: "plus") } }
                .sheet(isPresented: $adding) { SessionSheet(session: nil) }.sheet(item: $editing) { SessionSheet(session: $0) }
        }
    }
    private func list(_ s: Stats) -> some View {
        let segments = s.segments, top = max(1, s.weeks.map(\.ms).max() ?? 1)
        // Liste boşken de yerinde kalır: satır silinirken listeyi ekrandan kaldırmak uygulamayı çökertebilir.
        return Columns {
            if !s.sessions.isEmpty { overview(s, segments, top).listRowBackground(Color.card) }
        } right: {
            if !s.sessions.isEmpty { details(s).listRowBackground(Color.card) }
        }.overlay { if s.sessions.isEmpty { ContentUnavailableView("No sessions yet", systemImage: "chart.bar", description: Text("Start and finish the timer and it shows up here.")) } }
    }
    @ViewBuilder private func overview(_ s: Stats, _ segments: [(name: String, from: Double, to: Double)], _ top: Double) -> some View {
        Section {
            VStack(alignment: .leading, spacing: 2) { Text("This week").foregroundStyle(Color.dim); Text(dur(s.week)).font(.system(size: 52, weight: .bold)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.6).contentTransition(.numericText()) }.padding(.vertical, 4)
            LabeledContent("Today", value: dur(s.today)); LabeledContent("Total", value: dur(s.total)); LabeledContent("Streak", value: "\(s.streak) day\(s.streak == 1 ? "" : "s")")
        }
        Section {
            Picker("Range", selection: $weekly) { Text("Days").tag(false); Text("Weeks").tag(true) }.pickerStyle(.segmented).listRowSeparator(.hidden)
            VStack(spacing: 6) {
                ForEach((weekly ? s.weeks : s.days).reversed()) { d in
                    HStack(spacing: 10) {
                        Text(weekly ? shortDay(d.day) : weekday(d.day)).foregroundStyle(Color.dim).frame(width: 58, alignment: .leading)
                        if weekly { GeometryReader { g in ZStack(alignment: .leading) { Color.hair; Color.ink.frame(width: g.size.width * d.ms / top) } }.frame(height: 20) } else { DayStrip(day: isoDate(d.day), segments: segments).frame(height: 20) }
                        Text(d.ms > 0 ? dur(d.ms) : "—").frame(width: 82, alignment: .trailing)
                    }.font(.footnote).monospacedDigit().lineLimit(1).minimumScaleFactor(0.8).accessibilityElement(children: .combine)
                }
                if !weekly { Hours().padding(.leading, 68).padding(.trailing, 92) }
            }.padding(.vertical, 4)
        }
    }
    @ViewBuilder private func details(_ s: Stats) -> some View {
        Section("Subjects") {
            ForEach(s.subjects) { x in
                HStack(spacing: 12) {
                    Circle().fill(subjectColor(x.name)).frame(width: 9, height: 9)
                    VStack(alignment: .leading) { Text(x.name); Text(x.week > 0 ? "\(dur(x.week)) this week" : "None this week").font(.subheadline).foregroundStyle(Color.dim) }
                    Spacer()
                    VStack(alignment: .trailing) { Text(dur(x.total)); Text("\(Int((x.total / max(1, s.total) * 100).rounded()))%").font(.subheadline).foregroundStyle(Color.dim) }.monospacedDigit()
                }
            }
        }
        Section("Sessions") {
            ForEach(s.sessions) { x in
                HStack(spacing: 12) {
                    Circle().fill(subjectColor(x.subject)).frame(width: 9, height: 9)
                    VStack(alignment: .leading) { Text(x.subject); if !x.title.isEmpty { Text(x.title).font(.subheadline).foregroundStyle(Color.dim).lineLimit(1) } }
                    Spacer()
                    VStack(alignment: .trailing) { Text(dur(x.ms)); Text("\(shortDay(Date(timeIntervalSince1970: x.startedAt / 1000))), \(hour(x.startedAt))").font(.subheadline).foregroundStyle(Color.dim) }.monospacedDigit()
                }.contentShape(Rectangle()).onTapGesture { editing = x }.accessibilityAddTraits(.isButton).accessibilityHint("Edits the session")
                .swipeActions { Button { store.change("sessions/\(x.id)", "DELETE", undo: "\(x.subject) session deleted", with: "sessions/\(x.id)/restore") } label: { Label("Delete", systemImage: "trash") }.tint(.red) }
            }
        }
    }
}
/// Oturum ekleme ve düzeltme; aradaki molalar sunucuda korunur.
struct SessionSheet: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    var session: Stats.Session?
    @State private var subject: String
    @State private var title: String
    @State private var from: Date
    @State private var to: Date
    init(session: Stats.Session?) {
        self.session = session
        _subject = State(initialValue: session?.subject ?? UserDefaults.standard.string(forKey: "subject") ?? "General"); _title = State(initialValue: session?.title ?? "")
        _from = State(initialValue: session.map { Date(timeIntervalSince1970: $0.startedAt / 1000) } ?? Date().addingTimeInterval(-3600)); _to = State(initialValue: session.map { Date(timeIntervalSince1970: $0.endedAt / 1000) } ?? Date())
    }
    private var names: [String] { let all = ["General"] + (store.state?.subjects ?? []).filter { $0 != "General" }; return all.contains(subject) ? all : all + [subject] }
    var body: some View {
        NavigationStack {
            Form {
                Section { Picker("Subject", selection: $subject) { ForEach(names, id: \.self) { Text($0).tag($0) } }; TextField("Topic", text: $title) }.listRowBackground(Color.card)
                Section { DatePicker("Started", selection: $from, in: ...Date()); DatePicker("Ended", selection: $to, in: ...Date()) } footer: { Text(to <= from ? "The end has to be after the start." : "\(dur(to.timeIntervalSince(from) * 1000)) from start to end\((session?.segments.count ?? 1) > 1 ? ", breaks are kept" : "")") }.listRowBackground(Color.card)
            }.environment(\.locale, Locale(identifier: "en_GB")).stage().navigationTitle(session == nil ? "Add session" : "Edit session").navigationBarTitleDisplayMode(.inline).toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button(session == nil ? "Add" : "Save", action: save).disabled(to <= from) }
            }
        }
    }
    private func save() {
        let body: [String: Any] = ["subject": subject, "title": title, "startedAt": from.timeIntervalSince1970 * 1000, "endedAt": to.timeIntervalSince1970 * 1000]
        if let session { store.change("sessions/\(session.id)", "PATCH", body) } else { store.change("sessions", "POST", body) }
        dismiss()
    }
}
