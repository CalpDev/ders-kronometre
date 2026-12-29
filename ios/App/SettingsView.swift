import SwiftUI

struct SettingsView: View {
    @EnvironmentObject private var store: Store
    var body: some View {
        NavigationStack {
            Group { if let k = store.kurul { SettingsForm(kurul: k, pomodoro: store.state?.pomodoro ?? Pomodoro(on: false, focus: 25, rest: 5)) } else { ProgressView() } }
                .stage().navigationTitle("Settings")
        }
    }
}
/// Her satır değişince kaydedilir; ayarlar bütün cihazlarda ortaktır.
private struct SettingsForm: View {
    @EnvironmentObject private var store: Store
    var kurul: Kurul
    var pomodoro: Pomodoro
    @State private var name: String
    @State private var target: Date?
    @State private var exam: Date?
    @State private var perDay: Int?
    @State private var alerts = Alerts.on
    @State private var leaving = false
    @FocusState private var typing: Bool
    init(kurul: Kurul, pomodoro: Pomodoro) {
        self.kurul = kurul; self.pomodoro = pomodoro
        _name = State(initialValue: kurul.title); _target = State(initialValue: kurul.target.map(isoDate)); _exam = State(initialValue: kurul.exam.map(isoDate)); _perDay = State(initialValue: kurul.slidesPerDay)
    }
    private var auto: String { if let d = kurul.daily, !d.custom { return "Auto (\(num(d.goal)))" } else { return "Auto" } }
    var body: some View {
        Columns {
            Section { LabeledContent("Name") { TextField("Name", text: $name).multilineTextAlignment(.trailing).focused($typing) } } header: { Text("Block") }.listRowBackground(Color.card)
            Section { OptionalDate(title: "Finish slides by", date: $target) } footer: { Text("Once that date passes, the plan counts down to the exam.") }.listRowBackground(Color.card)
            Section { OptionalDate(title: "Exam date", date: $exam) }.listRowBackground(Color.card)
            Section { LabeledContent("Slides a day") { TextField(auto, value: $perDay, format: .number).keyboardType(.numberPad).multilineTextAlignment(.trailing).focused($typing) } } footer: { Text("Leave empty to split what's left over the days you have.") }.listRowBackground(Color.card)
        } right: {
            Section {
                Toggle("Use pomodoro", isOn: Binding(get: { pomodoro.on }, set: { store.setting(["pomodoro": ["on": $0]]) })).tint(.green)
                Stepper("Focus, \(pomodoro.focus) min", value: Binding(get: { pomodoro.focus }, set: { store.setting(["pomodoro": ["focus": $0]]) }), in: 5...180, step: 5)
                Stepper("Break, \(pomodoro.rest) min", value: Binding(get: { pomodoro.rest }, set: { store.setting(["pomodoro": ["rest": $0]]) }), in: 1...60)
                Toggle("Notifications on this device", isOn: $alerts).tint(.green)
            } header: { Text("Pomodoro") } footer: { Text("The timer pauses itself when a round is over.") }.listRowBackground(Color.card)
            Section {
                LabeledContent("Server", value: Config.server.replacingOccurrences(of: "https://", with: "")).lineLimit(1)
                LabeledContent("Widgets", value: Config.group == nil ? "No shared storage" : "Connected")
                LabeledContent("Version", value: Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "")
                Button("Disconnect", role: .destructive) { leaving = true }
            } header: { Text("This device") } footer: { if Config.group == nil { Text("The app was signed without its App Group, so widgets can't read your login.") } }.listRowBackground(Color.card)
        }
        .toolbar { if typing { Button("Done") { typing = false } } }
        .onChange(of: typing) { _, now in if !now { saveText() } }
        .onChange(of: target) { _, d in if d.map(isoString) != kurul.target { store.setting(["target": d.map(isoString) ?? ""]) } }
        .onChange(of: exam) { _, d in if d.map(isoString) != kurul.exam { store.setting(["exam": d.map(isoString) ?? ""]) } }
        // Başka cihazdan gelen değişiklik.
        .onChange(of: kurul.target) { _, d in target = d.map(isoDate) }
        .onChange(of: kurul.exam) { _, d in exam = d.map(isoDate) }
        .onChange(of: kurul.title) { _, t in if !typing { name = t } }
        .onChange(of: kurul.slidesPerDay) { _, n in if !typing { perDay = n } }
        .onChange(of: alerts) { _, on in Alerts.on = on; if on { if let s = store.state { Task { await Alerts.sync(s) } } } else { Alerts.clear() } }
        .confirmationDialog("Disconnect this device?", isPresented: $leaving, titleVisibility: .visible) { Button("Disconnect", role: .destructive) { store.disconnect() } } message: { Text("You'll need the code or the access key to connect again.") }
    }
    private func saveText() {
        var body: [String: Any] = [:]
        if name != kurul.title, !name.trimmingCharacters(in: .whitespaces).isEmpty { body["name"] = name }
        if perDay != kurul.slidesPerDay { body["slidesPerDay"] = max(0, perDay ?? 0) }
        if !body.isEmpty { store.setting(body) }
    }
}
struct UndoBar: View {
    @EnvironmentObject private var store: Store
    var body: some View {
        if let u = store.undo {
            HStack(spacing: 14) {
                Text(u.text).font(.subheadline).lineLimit(2)
                Button("Undo") { store.takeBack() }.font(.subheadline.weight(.semibold)).padding(.horizontal, 14).frame(height: 36).background(Color.hair, in: RoundedRectangle(cornerRadius: 10)).buttonStyle(.plain)
            }.padding(.leading, 18).padding(.trailing, 8).padding(.vertical, 7)
                .background(Color.lift, in: RoundedRectangle(cornerRadius: 16)).overlay { RoundedRectangle(cornerRadius: 16).strokeBorder(Color.white.opacity(0.16), lineWidth: 1) }
                .shadow(color: .black, radius: 18).padding(.horizontal, 16).transition(.move(edge: .bottom).combined(with: .opacity))
        }
    }
}
/// Görevle başlatılan oturum bitince sorulur. Kapatmak "şimdi değil" demektir.
struct AskSheet: View {
    @EnvironmentObject private var store: Store
    var ask: Ask
    @State private var done: Int?
    @FocusState private var typing: Bool
    init(ask: Ask) { self.ask = ask; _done = State(initialValue: ask.done > 0 ? ask.done : nil) }
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            VStack(alignment: .leading, spacing: 4) { Text("Did you finish it?").font(.title2.bold()); Text(ask.title).foregroundStyle(Color.dim) }
            Button("Yes, it's done") { store.finish(ask.id, ask.title) }.buttonStyle(GlowButton(color: subjectColor(ask.subject)))
            if ask.slides > 0 {
                HStack(spacing: 12) {
                    TextField("Slides done", value: $done, format: .number).keyboardType(.numberPad).focused($typing).padding(.horizontal, 16).frame(height: 54).background(Color.hair, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                    Text("of \(num(ask.slides))").foregroundStyle(Color.dim)
                    Button("Save") { store.change("todos/\(ask.id)", "PATCH", ["done": min(ask.slides, max(0, done ?? 0))]) }.buttonStyle(GlowButton(color: .ink, filled: false)).frame(width: 96).disabled(done == nil)
                }
            }
            Button("Not now") { store.act("answered") }.foregroundStyle(Color.dim).frame(maxWidth: .infinity, minHeight: 40)
        }.padding(24).frame(maxWidth: 520).presentationDetents([.height(330)]).presentationBackground(Color.lift).preferredColorScheme(.dark)
    }
}
