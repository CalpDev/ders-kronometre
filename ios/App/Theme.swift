import SwiftUI

extension Color { static let brand = Color(hex: 0x7C8CFF), card = Color.white.opacity(0.05) }

/// Açıkken yavaşça parlayıp sönen görünüm. "Hareketi Azalt" açıksa sabit kalır.
struct Breathe: ViewModifier {
    var on: Bool
    var rest: Double
    var low: Double
    var high: Double
    @Environment(\.accessibilityReduceMotion) private var calm
    @State private var up = false
    func body(content: Content) -> some View {
        content.opacity(on ? (up ? high : low) : rest)
            .onChange(of: on, initial: true) { _, now in
                guard now, !calm else { withAnimation(.easeInOut(duration: 0.6)) { up = now }; return }
                withAnimation(.easeInOut(duration: 2.6).repeatForever(autoreverses: true)) { up = true }
            }
    }
}
/// Ortam ışığı: rengi o anki dersten gelir.
struct Ambient: View {
    var color: Color
    var live = false
    var body: some View {
        GeometryReader { g in
            let reach = max(g.size.width, g.size.height)
            ZStack {
                Color.ground
                RadialGradient(colors: [color.opacity(0.36), .clear], center: UnitPoint(x: 0.3, y: -0.04), startRadius: 0, endRadius: reach * 0.6)
                    .modifier(Breathe(on: live, rest: 0.6, low: 0.6, high: 1))
                RadialGradient(colors: [color.opacity(0.13), .clear], center: UnitPoint(x: 1, y: 1.05), startRadius: 0, endRadius: reach * 0.5)
            }
        }
        .ignoresSafeArea().animation(.easeInOut(duration: 0.8), value: color)
    }
}
extension View {
    /// Sayfa zemini: listelerin gri arka planı yerine ortam ışığı.
    func stage(_ color: Color = .brand, live: Bool = false) -> some View {
        scrollContentBackground(.hidden).frame(maxWidth: .infinity, maxHeight: .infinity).background { Ambient(color: color, live: live) }
    }
    func glow(_ color: Color, radius: CGFloat = 10, strength: Double = 0.55) -> some View { shadow(color: color.opacity(strength), radius: radius) }
    func cardBox() -> some View {
        padding(18).frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.card, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
            .overlay { RoundedRectangle(cornerRadius: 24, style: .continuous).strokeBorder(Color.white.opacity(0.08), lineWidth: 1) }
    }
}
struct GlowButton: ButtonStyle {
    var color: Color
    var filled = true
    func makeBody(configuration: Configuration) -> some View {
        let shape = RoundedRectangle(cornerRadius: 18, style: .continuous), down = configuration.isPressed
        return configuration.label.font(.headline).foregroundStyle(filled ? Color.ground : Color.ink)
            .frame(maxWidth: .infinity, minHeight: 54)
            .background(filled ? color : Color.white.opacity(0.08), in: shape)
            .overlay { shape.strokeBorder(Color.white.opacity(filled ? 0.28 : 0.12), lineWidth: 1) }
            .shadow(color: filled ? color.opacity(down ? 0.7 : 0.4) : Color.clear, radius: down ? 26 : 16)
            .scaleEffect(down ? 0.96 : 1).animation(.spring(duration: 0.3), value: down)
    }
}
struct Chip: View {
    var name: String
    var color: Color
    var on: Bool
    var action: () -> Void
    var body: some View {
        Button(action: action) {
            Text(name).font(.subheadline.weight(.semibold)).foregroundStyle(on ? color : Color.dim).padding(.horizontal, 16).frame(height: 40)
                .background(on ? color.opacity(0.16) : Color.card, in: Capsule())
                .overlay { Capsule().strokeBorder(on ? color.opacity(0.55) : Color.white.opacity(0.08), lineWidth: 1) }
                .glow(on ? color : Color.clear, radius: 10, strength: 0.35)
        }.buttonStyle(.plain).accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// 24 saatlik kadran: dış halka günün çalışılan saatleri, iç çizgiler geçen saniyeler.
struct Dial: View {
    var color: Color
    var segments: [(name: String, from: Double, to: Double)]
    /// Sunucu saatine göre şu an ve geçen süre (ms).
    var now: Double
    var elapsed: Double
    var paused: Bool

    var body: some View {
        Canvas { context, size in
            let center = CGPoint(x: size.width / 2, y: size.height / 2), radius = min(size.width, size.height) / 2 - 16
            drawDay(context, center, radius)
            drawTicks(context, center, radius)
            drawLabels(context, center, radius)
        }.aspectRatio(1, contentMode: .fit).accessibilityHidden(true)
    }
    private func point(_ center: CGPoint, _ radius: CGFloat, _ turn: Double) -> CGPoint {
        let angle = turn * 2 * Double.pi - Double.pi / 2
        return CGPoint(x: center.x + radius * CGFloat(cos(angle)), y: center.y + radius * CGFloat(sin(angle)))
    }
    private func drawDay(_ context: GraphicsContext, _ center: CGPoint, _ radius: CGFloat) {
        let day = 86_400_000.0, start = Calendar.current.startOfDay(for: Date(timeIntervalSince1970: now / 1000)).timeIntervalSince1970 * 1000
        let ring = CGRect(x: center.x - radius, y: center.y - radius, width: radius * 2, height: radius * 2)
        context.stroke(Path(ellipseIn: ring), with: .color(Color.white.opacity(0.08)), lineWidth: 9)
        for s in segments where s.to > start && s.from < start + day {
            let from = max(0, (s.from - start) / day), to = min(1, max(from + 0.001, (s.to - start) / day)), tone = subjectColor(s.name)
            var arc = Path()
            arc.addArc(center: center, radius: radius, startAngle: .degrees(from * 360 - 90), endAngle: .degrees(to * 360 - 90), clockwise: false)
            var lit = context
            lit.addFilter(.shadow(color: tone.opacity(0.8), radius: 6))
            lit.stroke(arc, with: .color(tone), style: StrokeStyle(lineWidth: 9, lineCap: .round))
        }
        let mark = point(center, radius, (now - start) / day)
        var lit = context
        lit.addFilter(.shadow(color: Color.white.opacity(0.9), radius: 5))
        lit.fill(Path(ellipseIn: CGRect(x: mark.x - 5.5, y: mark.y - 5.5, width: 11, height: 11)), with: .color(.white))
    }
    private func drawTicks(_ context: GraphicsContext, _ center: CGPoint, _ radius: CGFloat) {
        let head = elapsed > 0 ? Int(elapsed / 1000) % 60 : -1
        for i in 0..<60 {
            let turn = Double(i) / 60
            var line = Path()
            line.move(to: point(center, radius * 0.915, turn))
            line.addLine(to: point(center, radius * (i % 5 == 0 ? 0.85 : 0.875), turn))
            let tone: Color = i == head ? .white : i < head ? color.opacity(paused ? 0.45 : 1) : Color.white.opacity(0.14)
            var layer = context
            if i == head { layer.addFilter(.shadow(color: color, radius: 6)) }
            layer.stroke(line, with: .color(tone), style: StrokeStyle(lineWidth: 2, lineCap: .round))
        }
    }
    private func drawLabels(_ context: GraphicsContext, _ center: CGPoint, _ radius: CGFloat) {
        for (i, name) in ["00", "06", "12", "18"].enumerated() {
            context.draw(Text(name).font(.caption2).foregroundColor(Color.dim), at: point(center, radius * 0.76, Double(i) / 4))
        }
    }
}
