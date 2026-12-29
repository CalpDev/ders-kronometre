import SwiftUI
import AppIntents
import WidgetKit

enum WidgetSize { case small, medium, large, extraLarge }

/// "D2K3 Slaytlar" widget'ının düzeni: kalan slayt, Bugün ve İstatistik sayfaları.
struct KurulWidgetView: View {
    var kurul: Kurul?
    var message: String?
    var page: Int
    var pick: Int
    var size: WidgetSize
    private var small: Bool { size == .small }
    private var compact: Bool { size == .small || size == .medium }

    var body: some View {
        Group {
            if let kurul {
                if size == .extraLarge {
                    HStack(spacing: 0) {
                        overview(kurul).frame(maxWidth: .infinity)
                        Rectangle().fill(Color.hair).frame(width: 1).padding(.vertical, 18)
                        VStack(alignment: .leading, spacing: 0) {
                            tabs(kurul, [(1, "Today"), (2, "Stats")], current: page == 2 ? 2 : 1)
                            if page == 2 { stats(kurul) } else { today(kurul) }
                        }.frame(maxWidth: .infinity)
                    }
                } else if size == .large {
                    VStack(spacing: 0) {
                        tabs(kurul, [(0, kurul.title), (1, "Today"), (2, "Stats")], current: page)
                        content(kurul)
                    }
                } else { content(kurul) }
            } else {
                VStack(spacing: 6) { Image(systemName: "book").font(.title2); Text(message ?? "Loading").font(.footnote).multilineTextAlignment(.center) }
                    .foregroundStyle(Color.dim).padding().frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .foregroundStyle(Color.ink)
        .dynamicTypeSize(.large)
    }
    @ViewBuilder private func content(_ k: Kurul) -> some View {
        switch page { case 1: today(k); case 2: stats(k); default: overview(k) }
    }

    private func icon(_ name: String, _ label: String, _ intent: some AppIntent) -> some View {
        Button(intent: intent) { Image(systemName: name).font(.system(size: 14, weight: .semibold)).foregroundStyle(Color.dim).frame(width: 28, height: 28).contentShape(Rectangle()) }
            .buttonStyle(.plain).accessibilityLabel(label)
    }
    private func tabs(_ k: Kurul, _ list: [(Int, String)], current: Int) -> some View {
        HStack(spacing: 16) {
            ForEach(list, id: \.0) { id, name in
                Button(intent: ShowPage(id)) { Text(name).font(.system(size: 15, weight: .semibold)).foregroundStyle(id == current ? Color.ink : Color.dim).frame(height: 32).contentShape(Rectangle()) }
                    .buttonStyle(.plain).accessibilityAddTraits(id == current ? .isSelected : [])
            }
            Spacer(minLength: 0)
            icon("arrow.clockwise", "Refresh", RefreshKurul())
        }.padding(.top, 14).padding(.leading, 20).padding(.trailing, 12)
    }
    /// Küçük ve orta boy: başlık ile her sayfanın simgesi; açık sayfanınki kapatma olur.
    private func bar(_ title: String, _ detail: String = "", next: Bool = false) -> some View {
        HStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 0) {
                Text(title).font(.system(size: small ? 13 : 15, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.8)
                if !small && !detail.isEmpty { Text(detail).font(.system(size: 13)).foregroundStyle(Color.dim).lineLimit(1) }
            }
            Spacer(minLength: 4)
            if next { icon("chevron.right", "Next subject", NextSubject()) }
            if !(small && next && page == 0 && pick > 0) { page == 1 ? icon("xmark", "Close", ShowPage(0)) : icon("checklist", "Due today", ShowPage(1)) }
            if !(small && page == 0) { page == 2 ? icon("xmark", "Close", ShowPage(0)) : icon("chart.bar", "Stats", ShowPage(2)) }
            if !small { icon("arrow.clockwise", "Refresh", RefreshKurul()) }
        }.padding(.top, small ? 12 : 10).padding(.leading, small ? 16 : 20).padding(.trailing, small ? 8 : 12)
    }

    private func statusText(_ k: Kurul, _ b: Burn, whole: Bool) -> String {
        if k.total == 0 { return "No slides yet" }
        guard whole, b.left > 0, let ahead = b.ahead else { return "\(num(b.done))/\(num(b.total)) done" }
        if ahead == 0 { return "On plan" }
        return "\(num(abs(ahead)))" + (small ? "" : " slides") + (ahead < 0 ? " behind" : " ahead")
    }
    private func barText(_ k: Kurul, _ b: Burn) -> String {
        if b.name.isEmpty, let d = k.daily { return "Today \(num(d.done))/\(num(d.goal))" }
        return b.daily > 0 ? "\(num(b.daily)) a day" : ""
    }
    private func goalText(_ k: Kurul, _ b: Burn) -> String? {
        if b.name.isEmpty, let d = k.daily { return d.left > 0 ? "Today \(num(d.done)) of \(num(d.goal)) slides" : "Today's goal is done, \(num(d.done)) slides" }
        return b.daily > 0 ? "\(num(b.daily)) slides a day to make it" : nil
    }
    private func overview(_ k: Kurul) -> some View {
        let picked = compact && !k.burns.isEmpty ? pick % k.burns.count : 0
        let b = k.burns.indices.contains(picked) ? k.burns[picked] : Burn(name: "", done: 0, total: 0, left: 0, daily: 0, ahead: nil, points: [])
        let behind = picked == 0 && b.left > 0 && (b.ahead ?? 0) < 0
        let status = statusText(k, b, whole: picked == 0)
        let color = picked > 0 ? subjectColor(b.name) : Color.ink
        let year = countdown(k.toTarget, "to target", "Target tomorrow", "Target today"), exam = countdown(k.toExam, "to exam", "Exam tomorrow", "Exam today")
        return VStack(alignment: .leading, spacing: 0) {
            if compact { bar(picked > 0 ? b.name : k.title, barText(k, b), next: k.burns.count > 1) }
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 0) {
                    HStack(alignment: .firstTextBaseline, spacing: 5) {
                        Text(k.total == 0 ? k.title : b.left > 0 ? num(b.left) : "Done").font(.system(size: small ? 32 : size == .extraLarge ? 52 : 38, weight: .bold)).monospacedDigit().contentTransition(.numericText()).widgetAccentable()
                        if b.left > 0 { Text("left").font(.system(size: small ? 15 : 18, weight: .medium)) }
                    }.lineLimit(1).minimumScaleFactor(0.7)
                    Text(status).font(.system(size: small ? 13 : 15, weight: behind ? .semibold : .regular)).foregroundStyle(behind ? Color.warn : Color.dim).lineLimit(1).minimumScaleFactor(0.8)
                    if small, let line = exam ?? year { Text(line).font(.system(size: 13)).foregroundStyle(Color.dim).lineLimit(1) }
                }
                if !small { Spacer(); VStack(alignment: .trailing, spacing: 2) { if let year { Text(year) }; if let exam { Text(exam) } }.font(.system(size: 15, weight: .medium)).padding(.top, 8) }
            }.padding(.horizontal, small ? 16 : 20).padding(.top, compact ? 0 : size == .extraLarge ? 20 : 6)
            if k.total > 0 {
                BurnChart(burn: b, plan: picked == 0 && k.hasGoal, color: color).widgetAccentable()
                    .frame(minHeight: 24, maxHeight: compact ? .infinity : size == .extraLarge ? 130 : 92).padding(.top, compact ? 4 : 12)
            } else { Spacer(minLength: 0) }
            if !compact {
                if let line = goalText(k, b) { Text(line).font(.system(size: 13)).foregroundStyle(Color.dim).padding(.horizontal, 20).padding(.top, 8) }
                VStack(spacing: 0) {
                    ForEach(k.burns.dropFirst().prefix(6)) { e in
                        HStack(spacing: 10) {
                            Text(e.name).font(.system(size: 15, weight: .medium)).lineLimit(1)
                            Spacer(minLength: 4)
                            Text("\(num(e.done))/\(num(e.total))").font(.system(size: 14)).monospacedDigit().foregroundStyle(Color.dim)
                            Track(part: Double(e.done) / Double(max(1, e.total)), color: subjectColor(e.name)).frame(width: 76)
                        }.frame(maxHeight: size == .extraLarge ? 38 : 28)
                    }
                }.padding(.horizontal, 20).padding(.top, 6).padding(.bottom, 14)
                Spacer(minLength: 0)
            }
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    private func headText(_ d: Kurul.Today, _ near: String) -> String {
        switch d.mode {
        case "bugun": return "Today"
        case "yakin": return small ? near : "Today is clear"
        case "sirada": return "Next up"
        default: return "No tasks"
        }
    }
    private func metaText(_ d: Kurul.Today, _ near: String) -> String {
        guard !d.tasks.isEmpty else { return "" }
        var parts = d.mode == "yakin" ? [near] : []
        parts.append("\(d.tasks.count) task" + (d.tasks.count == 1 ? "" : "s"))
        if d.slides > 0 { parts.append("\(num(d.slides)) slides") }
        return parts.joined(separator: ", ")
    }
    private func today(_ k: Kurul) -> some View {
        let d = k.today, near = d.day.map { shortDay($0) } ?? ""
        let head = headText(d, near)
        let meta = metaText(d, near)
        let room = [WidgetSize.small: 3, .medium: 2, .large: 6, .extraLarge: 7][size] ?? 3
        return VStack(alignment: .leading, spacing: 0) {
            if compact { bar(head, meta) } else {
                Text(head).font(.system(size: 22, weight: .bold)).padding(.horizontal, 20).padding(.top, 6)
                Text(meta).font(.system(size: 14)).foregroundStyle(Color.dim).padding(.horizontal, 20)
            }
            if d.tasks.isEmpty { Text("Nothing left to do").font(.system(size: 14)).foregroundStyle(Color.dim).frame(maxWidth: .infinity, maxHeight: .infinity) }
            VStack(spacing: 0) {
                ForEach(d.tasks.prefix(room)) { t in
                    HStack(spacing: 10) {
                        Button(intent: FinishTask(t.id)) { RoundedRectangle(cornerRadius: 5).strokeBorder(subjectColor(t.subject), lineWidth: 2).frame(width: 20, height: 20).padding(4).contentShape(Rectangle()) }
                            .buttonStyle(.plain).accessibilityLabel("Finish \(t.title)").padding(-4)
                        VStack(alignment: .leading, spacing: 0) {
                            Text(t.title).font(.system(size: small ? 13 : 15, weight: .medium)).lineLimit(1)
                            if !small && !t.topic.isEmpty { Text(t.topic).font(.system(size: 13)).foregroundStyle(Color.dim).lineLimit(1) }
                        }
                        Spacer(minLength: 0)
                        if t.late { Image(systemName: "exclamationmark.circle").font(.system(size: 13, weight: .semibold)).foregroundStyle(Color.warn).accessibilityLabel("Late") }
                        if t.slides > 0 && !small { Text(t.amount).font(.system(size: 14)).monospacedDigit().foregroundStyle(t.late ? Color.warn : Color.dim) }
                    }.frame(maxHeight: compact ? .infinity : 46)
                }
            }.padding(.horizontal, small ? 16 : 20).padding(.top, 6)
            if d.tasks.count > room { Text("+\(d.tasks.count - room) more").font(.system(size: 12)).foregroundStyle(Color.dim).padding(.horizontal, small ? 16 : 20).padding(.top, 2) }
            Spacer(minLength: small ? 10 : 12)
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    private func stats(_ k: Kurul) -> some View {
        let s = k.stats
        let finish = k.left == 0 ? "All done" : s.finish.map { "Done by " + shortDay($0) } ?? "Nothing done yet"
        let speed = VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline, spacing: 5) {
                Text(num(s.pace)).font(.system(size: small ? 30 : 38, weight: .bold)).monospacedDigit().widgetAccentable()
                Text(compact ? "/ day" : "slides / day").font(.system(size: small ? 15 : 18, weight: .medium))
            }
            Text(finish).font(.system(size: small ? 13 : 15, weight: s.late ? .semibold : .regular)).foregroundStyle(s.late ? Color.warn : Color.dim).lineLimit(1).minimumScaleFactor(0.8)
        }
        let bars = Bars(items: s.bars.map { ($0.day, $0.n, dayNumber($0.day)) }, labels: !small).widgetAccentable()
        return VStack(alignment: .leading, spacing: 0) {
            if compact { bar(small ? "Pace" : "Daily pace", s.need > 0 ? "\(num(s.need)) needed" : "") }
            if size == .medium { HStack(alignment: .top, spacing: 16) { speed.frame(width: 126, alignment: .leading); bars }.padding(.horizontal, 20).padding(.bottom, 12) }
            else {
                speed.padding(.horizontal, small ? 16 : 20).padding(.top, small ? 0 : 6)
                bars.frame(maxHeight: small ? .infinity : size == .extraLarge ? 150 : 110).padding(.horizontal, small ? 16 : 20).padding(.top, 8).padding(.bottom, small ? 14 : 8)
            }
            if !compact {
                VStack(spacing: 0) {
                    fact("Pace needed", s.need > 0 ? "\(num(s.need)) / day" : "—")
                    fact("Best day", s.best.map { "\(shortDay($0.day)), \(num($0.n))" } ?? "—")
                    fact("Days worked", "\(s.workedDays) / \(s.span)")
                    fact("Lectures done", "\(s.lessonsDone) / \(s.lessonsAll)")
                    fact("Completed", "\(k.total > 0 ? k.done * 100 / k.total : 0)%")
                }.padding(.horizontal, 20)
                Spacer(minLength: 12)
            }
        }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
    private func fact(_ a: String, _ b: String) -> some View {
        HStack { Text(a).foregroundStyle(Color.dim); Spacer(); Text(b).fontWeight(.medium).monospacedDigit() }.font(.system(size: 15)).frame(maxHeight: 32)
    }
}

struct TimerWidgetView: View {
    /// start: sayaç çalışıyorsa sıfır noktasının telefon saatine çevrilmiş hali.
    var timer: TimerInfo?
    var start: Date
    var message: String?
    var size: WidgetSize
    var body: some View {
        if let timer {
            let color = timer.idle ? Color.ink : subjectColor(timer.subject), small = size == .small
            VStack(alignment: .leading, spacing: 0) {
                Text(timer.idle ? "Timer" : timer.subject).font(.system(size: 15, weight: .semibold)).foregroundStyle(timer.idle ? Color.dim : color).lineLimit(1)
                if !small && !timer.title.isEmpty { Text(timer.title).font(.system(size: 13)).foregroundStyle(Color.dim).lineLimit(1) }
                Spacer(minLength: 0)
                Group { if timer.running { Text(start, style: .timer) } else { Text(clock(timer.banked)) } }
                    .font(.system(size: small ? 38 : 56, weight: .bold)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.5)
                    .foregroundStyle(timer.status == "paused" ? Color.dim : Color.ink).frame(maxWidth: .infinity, alignment: .leading)
                Spacer(minLength: 0)
                HStack(spacing: 8) {
                    Button(intent: TimerAction(timer.running ? "pause" : "start")) {
                        Label(timer.running ? "Pause" : timer.idle ? "Start" : "Resume", systemImage: timer.running ? "pause.fill" : "play.fill").labelStyle(.titleOnly)
                            .font(.system(size: 15, weight: .semibold)).foregroundStyle(Color.ground).frame(maxWidth: .infinity).frame(height: 36).background(color, in: RoundedRectangle(cornerRadius: 9))
                    }
                    if !timer.idle {
                        Button(intent: TimerAction("stop")) { Text("Finish").font(.system(size: 15, weight: .semibold)).frame(maxWidth: .infinity).frame(height: 36).background(Color.hair, in: RoundedRectangle(cornerRadius: 9)) }
                    }
                }.buttonStyle(.plain)
            }.foregroundStyle(Color.ink).padding(16).dynamicTypeSize(.large)
        } else { Text(message ?? "Loading").font(.footnote).foregroundStyle(Color.dim).multilineTextAlignment(.center).padding() }
    }
}

