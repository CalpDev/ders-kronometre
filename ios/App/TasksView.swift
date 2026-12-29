import SwiftUI

struct TasksView: View {
    @EnvironmentObject private var store: Store
    @Binding var tab: String
    @State private var adding = false
    @State private var editing: KTask?
    @State private var finishing: Set<Int> = []
    init(tab: Binding<String>) { _tab = tab }
    var body: some View {
        NavigationStack {
            Group { if let k = store.kurul { list(k) } else { ProgressView() } }
                .stage()
                .navigationTitle("Tasks").toolbar { Button { adding = true } label: { Label("Add task", systemImage: "plus") } }
                .sheet(isPresented: $adding) { TaskSheet(task: nil) }.sheet(item: $editing) { TaskSheet(task: $0) }
                .refreshable { await store.loadKurul() }
        }
    }
    private func list(_ k: Kurul) -> some View {
        return List {
            ForEach(subjects(k.open.map(\.subject)), id: \.self) { name in
                Section { ForEach(k.open.filter { $0.subject == name }) { row($0) } } header: { Text(name).font(.headline).foregroundStyle(subjectColor(name)).glow(subjectColor(name), radius: 10).textCase(nil) }.listRowBackground(Color.card)
            }
            if !k.closed.isEmpty {
                Section("Done") {
                    ForEach(k.closed) { t in
                        HStack(spacing: 12) {
                            Button { store.change("todos/\(t.id)/reopen") } label: { Image(systemName: "checkmark.circle.fill").font(.title2).foregroundStyle(subjectColor(t.subject).opacity(0.7)) }.buttonStyle(.borderless).accessibilityLabel("Reopen \(t.title)")
                            Text(t.title); Spacer(); Text(shortDay(Date(timeIntervalSince1970: t.completedAt / 1000))).font(.subheadline)
                        }.foregroundStyle(Color.dim)
                    }
                }.listRowBackground(Color.card)
            }
        }.animation(.snappy, value: k.open.map(\.id)).sensoryFeedback(.success, trigger: finishing) { old, new in new.count > old.count }.overlay { if k.open.isEmpty && k.closed.isEmpty { ContentUnavailableView("No open tasks", systemImage: "checklist", description: Text("Tap plus to add one.")) } }
    }
    /// Sunucunun sırasıyla, tekrarsız ders adları.
    private func subjects(_ names: [String]) -> [String] {
        var seen = Set<String>()
        return names.filter { seen.insert($0).inserted }
    }
    private func row(_ t: KTask) -> some View {
        HStack(spacing: 12) {
            Button { finish(t) } label: { Image(systemName: finishing.contains(t.id) ? "checkmark.circle.fill" : "circle").font(.title2).contentTransition(.symbolEffect(.replace)).foregroundStyle(subjectColor(t.subject)).glow(finishing.contains(t.id) ? subjectColor(t.subject) : Color.clear, radius: 8, strength: 0.9) }.buttonStyle(.borderless).accessibilityLabel("Finish \(t.title)")
            Button { editing = t } label: {
                HStack {
                    VStack(alignment: .leading) { Text(t.title); if !t.topic.isEmpty { Text(t.topic).font(.subheadline).foregroundStyle(Color.dim) } }
                    Spacer()
                    VStack(alignment: .trailing) {
                        if t.slides > 0 { Text("\(num(t.slides)) slides").monospacedDigit() }
                        if let due = t.due { Text(shortDay(due) + (t.late ? ", late" : "")).font(.subheadline).foregroundStyle(t.late ? Color.warn : Color.dim) }
                    }
                }.contentShape(Rectangle())
            }.buttonStyle(.plain).accessibilityHint("Edits the task")
        }
        .swipeActions(edge: .leading) { if store.timer?.idle == true { Button { start(t) } label: { Label("Start", systemImage: "play.fill") }.tint(.green) } }
        // role: .destructive satırı sunucu cevaplamadan kaldırır; liste veriyle uyuşmayınca uygulama çökebilir.
        .swipeActions { Button { store.change("todos/\(t.id)", "DELETE") } label: { Label("Delete", systemImage: "trash") }.tint(.red) }
        .contextMenu { Button { start(t) } label: { Label("Start timer", systemImage: "play") }.disabled(store.timer?.idle != true) }
    }
    /// Önce tik yanar, sonra sunucuya yazılır; hata olursa işaret kalkar.
    private func finish(_ t: KTask) {
        guard !finishing.contains(t.id) else { return }
        withAnimation(.spring(duration: 0.35)) { _ = finishing.insert(t.id) }
        Task {
            try? await Task.sleep(for: .seconds(0.5))
            store.change("todos/\(t.id)/close")
            try? await Task.sleep(for: .seconds(4))
            finishing.remove(t.id)
        }
    }
    private func start(_ t: KTask) { store.act("start", ["subject": t.subject, "title": [t.title, t.topic].filter { !$0.isEmpty }.joined(separator: ", "), "taskId": t.id]); tab = "sayac" }
}
struct TaskSheet: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dismiss) private var dismiss
    var task: KTask?
    @State private var title: String
    @State private var topic: String
    @State private var slides: Int?
    @State private var due: Date?
    init(task: KTask?) { self.task = task; _title = State(initialValue: task?.title ?? ""); _topic = State(initialValue: task?.topic ?? ""); _slides = State(initialValue: task.flatMap { $0.slides > 0 ? $0.slides : nil }); _due = State(initialValue: task?.due.map(isoDate)) }
    var body: some View {
        NavigationStack {
            Form {
                Section { TextField("Title, e.g. Anatomi 5", text: $title); TextField("Topic", text: $topic) } footer: { Text("The subject comes from the first word of the title.") }
                Section { LabeledContent("Slides") { TextField("0", value: $slides, format: .number).keyboardType(.numberPad).multilineTextAlignment(.trailing) }; OptionalDate(title: "Due date", date: $due) }
            }.stage().navigationTitle(task == nil ? "New task" : "Task").navigationBarTitleDisplayMode(.inline).toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button(task == nil ? "Add" : "Save", action: save).disabled(title.trimmingCharacters(in: .whitespaces).isEmpty) }
            }
        }
    }
    private func save() {
        var body: [String: Any] = ["title": title, "topic": topic, "slides": slides ?? 0, "due": due.map(isoString) ?? ""]
        if let task { if title != task.title { body["subject"] = "" }; store.change("todos/\(task.id)", "PATCH", body) } else { store.change("todos", "POST", body) }
        dismiss()
    }
}
