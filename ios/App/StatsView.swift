import SwiftUI

struct StatsView: View {
    @EnvironmentObject private var store: Store
    @State private var weekly = false
    var body: some View {
        NavigationStack {
            Group { if let s = store.stats { list(s) } else { ProgressView() } }
                .stage().navigationTitle("Stats").refreshable { await store.loadStats() }
        }
    }
    private func list(_ s: Stats) -> some View {
        let segments = s.segments, top = max(1, s.weeks.map(\.ms).max() ?? 1)
        // Liste boşken de yerinde kalır: satır silinirken listeyi ekrandan kaldırmak uygulamayı çökertebilir.
        return List { if !s.sessions.isEmpty { sections(s, segments, top).listRowBackground(Color.card) } }
            .overlay { if s.sessions.isEmpty { ContentUnavailableView("No sessions yet", systemImage: "chart.bar", description: Text("Start and finish the timer and it shows up here.")) } }
    }
    @ViewBuilder private func sections(_ s: Stats, _ segments: [(name: String, from: Double, to: Double)], _ top: Double) -> some View {
        Section {
            VStack(alignment: .leading, spacing: 2) { Text("This week").foregroundStyle(Color.dim); Text(dur(s.week)).font(.system(size: 52, weight: .bold)).fontWidth(.condensed).monospacedDigit().lineLimit(1).minimumScaleFactor(0.6).contentTransition(.numericText()).glow(.brand, radius: 18) }.padding(.vertical, 4)
            LabeledContent("Today", value: dur(s.today)); LabeledContent("Total", value: dur(s.total)); LabeledContent("Streak", value: "\(s.streak) day\(s.streak == 1 ? "" : "s")")
        }
        Section {
            Picker("Range", selection: $weekly) { Text("Days").tag(false); Text("Weeks").tag(true) }.pickerStyle(.segmented).listRowSeparator(.hidden)
            VStack(spacing: 6) {
                ForEach((weekly ? s.weeks : s.days).reversed()) { d in
                    HStack(spacing: 10) {
                        Text(weekly ? shortDay(d.day) : weekday(d.day)).foregroundStyle(Color.dim).frame(width: 58, alignment: .leading)
                        if weekly { GeometryReader { g in ZStack(alignment: .leading) { Color.hair; Color.brand.frame(width: g.size.width * d.ms / top) } }.frame(height: 20) } else { DayStrip(day: isoDate(d.day), segments: segments).frame(height: 20) }
                        Text(d.ms > 0 ? dur(d.ms) : "—").frame(width: 82, alignment: .trailing)
                    }.font(.footnote).monospacedDigit().lineLimit(1).minimumScaleFactor(0.8).accessibilityElement(children: .combine)
                }
                if !weekly { Hours().padding(.leading, 68).padding(.trailing, 92) }
            }.padding(.vertical, 4)
        }
        Section("Subjects") {
            ForEach(s.subjects) { x in
                HStack(spacing: 12) {
                    Circle().fill(subjectColor(x.name)).frame(width: 9, height: 9).glow(subjectColor(x.name), radius: 6, strength: 0.9)
                    VStack(alignment: .leading) { Text(x.name); Text(x.week > 0 ? "\(dur(x.week)) this week" : "None this week").font(.subheadline).foregroundStyle(Color.dim) }
                    Spacer()
                    VStack(alignment: .trailing) { Text(dur(x.total)); Text("\(Int((x.total / max(1, s.total) * 100).rounded()))%").font(.subheadline).foregroundStyle(Color.dim) }.monospacedDigit()
                }
            }
        }
        Section("Sessions") {
            ForEach(s.sessions) { x in
                HStack(spacing: 12) {
                    Circle().fill(subjectColor(x.subject)).frame(width: 9, height: 9).glow(subjectColor(x.subject), radius: 6, strength: 0.9)
                    VStack(alignment: .leading) { Text(x.subject); if !x.title.isEmpty { Text(x.title).font(.subheadline).foregroundStyle(Color.dim).lineLimit(1) } }
                    Spacer()
                    VStack(alignment: .trailing) { Text(dur(x.ms)); Text("\(shortDay(Date(timeIntervalSince1970: x.startedAt / 1000))), \(hour(x.startedAt))").font(.subheadline).foregroundStyle(Color.dim) }.monospacedDigit()
                }.swipeActions { Button { store.deleteSession(x.id) } label: { Label("Delete", systemImage: "trash") }.tint(.red) }
            }
        }
    }
}
