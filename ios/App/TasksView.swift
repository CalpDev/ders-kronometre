import SwiftUI

struct TasksView: View {
    @EnvironmentObject private var store: Store
    @Binding var tab: String
    @State private var adding = false
    @State private var editing: KTask?
    init(tab: Binding<String>) { _tab = tab }
    var body: some View {
        NavigationStack {
            Group { if let k = store.kurul { list(k) } else { ProgressView() } }
                .navigationTitle("Tasks").toolbar { Button { adding = true } label: { Label("Add task", systemImage: "plus") } }
                .sheet(isPresented: $adding) { TaskSheet(task: nil) }.sheet(item: $editing) { TaskSheet(task: $0) }
                .refreshable { await store.loadKurul() }
        }
    }
    private func list(_ k: Kurul) -> some View {
        let d = k.today, shown = Set(d.tasks.map(\.id)), rest = k.open.filter { !shown.contains($0.id) }
        let head = d.mode == "bugun" ? "Today" : d.mode == "yakin" ? "Today is clear, next up \(d.day.map { shortDay($0) } ?? "")" : "Next up"
        return List {
            if !d.tasks.isEmpty { Section(head) { ForEach(d.tasks) { row($0) } } }
            if !rest.isEmpty { Section("Later") { ForEach(rest) { row($0) } } }
            if !k.closed.isEmpty {
                Section("Done") {
                    ForEach(k.closed) { t in
                        HStack(spacing: 12) {
                            Button { store.change("todos/\(t.id)/reopen") } label: { Image(systemName: "checkmark.square.fill").font(.title2) }.buttonStyle(.borderless).accessibilityLabel("Reopen \(t.title)")
                            Text(t.title); Spacer(); Text(shortDay(Date(timeIntervalSince1970: t.completedAt / 1000))).font(.subheadline)
                        }.foregroundStyle(Color.dim)
                    }
                }
            }
        }.overlay { if k.open.isEmpty && k.closed.isEmpty { ContentUnavailableView("No open tasks", systemImage: "checklist", description: Text("Tap plus to add one.")) } }
    }
    private func row(_ t: KTask) -> some View {
        HStack(spacing: 12) {
            Button { store.change("todos/\(t.id)/close") } label: { Image(systemName: "square").font(.title2).foregroundStyle(subjectColor(t.subject)) }.buttonStyle(.borderless).accessibilityLabel("Finish \(t.title)")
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
        .swipeActions { Button(role: .destructive) { store.change("todos/\(t.id)", "DELETE") } label: { Label("Delete", systemImage: "trash") } }
        .contextMenu { Button { start(t) } label: { Label("Start timer", systemImage: "play") }.disabled(store.timer?.idle != true) }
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
            }.navigationTitle(task == nil ? "New task" : "Task").navigationBarTitleDisplayMode(.inline).toolbar {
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
