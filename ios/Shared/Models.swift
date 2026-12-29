import Foundation

struct TimerInfo: Codable, Equatable {
    var status: String
    var subject: String
    var title: String
    var taskId: Int?
    var startedAt: Double?
    var since: Double?
    var banked: Double
    var rev: Int
    var segments: [[Double]]
    /// Pomodoro: çalışma turunun ve molanın bittiği anlar (sunucu saati, ms).
    var focusEnd: Double?
    var restEnd: Double?
    var rounds: Int?
    var running: Bool { status == "running" }
    var idle: Bool { status == "idle" }
    /// serverNow: sunucu saatine göre şu an (ms).
    func elapsed(_ serverNow: Double) -> Double { banked + (running ? max(0, serverNow - (since ?? serverNow)) : 0) }
}
struct Pomodoro: Codable, Equatable { var on: Bool, focus: Int, rest: Int }
/// Oturumu biten ama hâlâ açık görev.
struct Ask: Codable, Equatable, Identifiable { var id: Int, title: String, subject: String, slides: Int, done: Int }
struct ServerState: Codable { var now: Double; var timer: TimerInfo; var subjects: [String]; var ask: Ask?; var pomodoro: Pomodoro? }

struct Burn: Codable, Identifiable { var name: String, done: Int, total: Int, left: Int, daily: Int, ahead: Int?, points: [[Double]]; var id: String { name } }
struct KTask: Codable, Identifiable { var id: Int, title: String, topic: String, subject: String, slides: Int, due: String?, late: Bool, done: Int?
    var left: Int { max(0, slides - (done ?? 0)) }
    var amount: String { (done ?? 0) > 0 ? "\(num(done ?? 0))/\(num(slides)) slides" : "\(num(slides)) slides" }
}
struct DoneTask: Codable, Identifiable { var id: Int, title: String, topic: String, subject: String, slides: Int, completedAt: Double }
struct Kurul: Codable {
    struct Today: Codable { var mode: String, day: String?, slides: Int, tasks: [KTask] }
    struct Daily: Codable { var goal: Int, done: Int, left: Int, custom: Bool }
    struct Best: Codable { var day: String, n: Int }
    struct Bar: Codable, Identifiable { var day: String, n: Int; var id: String { day } }
    struct Pace: Codable { var pace: Int, need: Int, finish: String?, late: Bool, best: Best?, workedDays: Int, span: Int, lessonsDone: Int, lessonsAll: Int, bars: [Bar] }
    var at: Double
    var title: String
    var exam: String?
    var target: String?
    var total: Int
    var done: Int
    var left: Int
    var toTarget: Int?
    var toExam: Int?
    var start: String
    var end: String
    var hasGoal: Bool
    var burns: [Burn]
    var today: Today
    var daily: Daily?
    var slidesPerDay: Int?
    var open: [KTask]
    var closed: [DoneTask]
    var stats: Pace
}
struct Stats: Codable {
    struct Day: Codable, Identifiable { var day: String, ms: Double; var id: String { day } }
    struct Subject: Codable, Identifiable { var name: String, total: Double, week: Double; var id: String { name } }
    struct Session: Codable, Identifiable { var id: Int, subject: String, title: String, startedAt: Double, endedAt: Double, segments: [[Double]], ms: Double }
    var today: Double
    var week: Double
    var total: Double
    var streak: Int
    var days: [Day]
    var weeks: [Day]
    var subjects: [Subject]
    var sessions: [Session]
}
