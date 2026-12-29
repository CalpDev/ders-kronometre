import SwiftUI

extension Color {
    init(hex: UInt32) { self.init(red: Double(hex >> 16 & 255) / 255, green: Double(hex >> 8 & 255) / 255, blue: Double(hex & 255) / 255) }
    static let ink = Color(hex: 0xECEDEE), dim = Color(hex: 0x9B9DA3), hair = Color(hex: 0x26272A), lift = Color(hex: 0x17181A), warn = Color(hex: 0xFFB02E), ground = Color(hex: 0x08090C)
}
/// Web ile aynı ders renkleri (web/style.css --c0…--c9).
func subjectColor(_ name: String) -> Color {
    let colors: [UInt32] = [0xFF6250, 0xC08CFF, 0x55A6FF, 0x52D17C, 0xFFB02E, 0x2FD0C8, 0x8F95FF, 0xFF7FB6, 0xB6D94C, 0xD3A57A]
    let known = ["Anatomi", "Histoloji", "Fizyoloji", "Biyokimya", "Mikrobiyoloji", "LAB"]
    return Color(hex: colors[known.firstIndex(of: name) ?? 6 + name.unicodeScalars.reduce(0) { $0 + Int($1.value) } % 4])
}

private let tr = Locale(identifier: "en_GB")
private let isoParser: DateFormatter = { let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy-MM-dd"; return f }()
func isoDate(_ s: String) -> Date { isoParser.date(from: s) ?? Date() }
func isoString(_ d: Date) -> String { isoParser.string(from: d) }
func shortDay(_ d: Date) -> String { d.formatted(.dateTime.day().month(.abbreviated).locale(tr)) }
func shortDay(_ s: String) -> String { shortDay(isoDate(s)) }
func weekday(_ s: String) -> String { isoDate(s).formatted(.dateTime.day().weekday(.abbreviated).locale(tr)) }
func dayNumber(_ s: String) -> String { String(Calendar.current.component(.day, from: isoDate(s))) }
func hour(_ ms: Double) -> String { Date(timeIntervalSince1970: ms / 1000).formatted(.dateTime.hour(.twoDigits(amPM: .omitted)).minute(.twoDigits).locale(tr)) }
func num(_ n: Int) -> String { n.formatted(.number.locale(tr)) }
func dur(_ ms: Double) -> String {
    let s = Int(ms / 1000), m = s / 60
    return m >= 60 ? "\(m / 60) h" + (m % 60 > 0 ? " \(m % 60) min" : "") : m > 0 ? "\(m) min" : "\(s) s"
}
func clock(_ ms: Double) -> String {
    let s = max(0, Int(ms / 1000))
    return s >= 3600 ? String(format: "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60) : String(format: "%02d:%02d", s / 60, s % 60)
}
func countdown(_ n: Int?, _ some: String, _ one: String, _ zero: String) -> String? {
    guard let n, n >= 0 else { return nil }
    return n > 1 ? "\(n) days \(some)" : n == 1 ? one : zero
}

/// Kalan slaytların azalan grafiği; kesikli çizgi plan.
struct BurnChart: View {
    var burn: Burn
    var plan: Bool
    var color: Color = .ink
    /// Çizginin çizilmiş kısmı; uygulamadaki açılış animasyonu için.
    var drawn = 1.0
    var glow = false
    var body: some View {
        GeometryReader { g in
            let w = g.size.width, h = g.size.height
            let at = { (x: Double, k: Double) in CGPoint(x: x * w, y: h - k * (h - 8) - 1) }
            let pts = burn.points.filter { $0.count == 2 }.map { at($0[0], $0[1]) }
            if let last = pts.last {
                Path { p in p.move(to: CGPoint(x: 0, y: h)); pts.forEach { p.addLine(to: $0) }; p.addLine(to: CGPoint(x: last.x, y: h)); p.closeSubpath() }.fill(LinearGradient(colors: [color.opacity(0.34), color.opacity(0.02)], startPoint: .top, endPoint: .bottom)).opacity(drawn)
                if plan { Path { p in p.move(to: at(0, 1)); p.addLine(to: at(1, 0)) }.stroke(Color.dim, style: StrokeStyle(lineWidth: 1.5, dash: [2, 5])) }
                Path { p in p.addLines(pts) }.trim(from: 0, to: drawn).stroke(color, style: StrokeStyle(lineWidth: 2.5, lineCap: .round, lineJoin: .round)).shadow(color: glow ? color.opacity(0.7) : Color.clear, radius: 7)
                Circle().fill(glow ? Color.white : color).frame(width: 9, height: 9).shadow(color: glow ? color : Color.clear, radius: 8).opacity(drawn).position(x: min(w - 5, max(5, last.x)), y: min(h - 5, max(5, last.y)))
            }
        }
        .accessibilityElement().accessibilityLabel("Slides left chart, \(burn.left) left")
    }
}
struct Bars: View {
    var items: [(id: String, value: Int, label: String)]
    var color: Color = .ink
    var labels = true
    var body: some View {
        let top = max(1, items.map(\.value).max() ?? 1)
        GeometryReader { g in
            HStack(alignment: .bottom, spacing: 4) {
                ForEach(items, id: \.id) { x in
                    VStack(spacing: 3) {
                        if labels { Text(x.value > 0 ? "\(x.value)" : " ").font(.caption2).foregroundStyle(Color.dim).lineLimit(1).minimumScaleFactor(0.6) }
                        RoundedRectangle(cornerRadius: 3).fill(x.value > 0 ? color : Color.hair).frame(height: max(2, (g.size.height - (labels ? 36 : 0)) * CGFloat(x.value) / CGFloat(top)))
                        if labels { Text(x.label).font(.caption2).foregroundStyle(Color.dim).lineLimit(1).minimumScaleFactor(0.6) }
                    }.frame(maxWidth: .infinity)
                }
            }.frame(maxHeight: .infinity, alignment: .bottom)
        }
    }
}
struct Track: View {
    var part: Double
    var color: Color
    var body: some View { GeometryReader { g in ZStack(alignment: .leading) { Color.hair; Capsule().fill(color).frame(width: g.size.width * min(1, max(0, part))) }.clipShape(Capsule()) }.frame(height: 7).accessibilityHidden(true) }
}
