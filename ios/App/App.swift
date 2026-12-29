import SwiftUI
import UserNotifications

/// Uygulama açıkken de tur bildirimi sesiyle gelsin.
final class Foreground: NSObject, UNUserNotificationCenterDelegate {
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions { [.banner, .sound] }
}

@main struct KronometreApp: App {
    @StateObject private var store = Store()
    @Environment(\.scenePhase) private var phase
    @State private var tab = "sayac"
    private let foreground = Foreground()
    init() { UNUserNotificationCenter.current().delegate = foreground }
    @State private var offer: (server: String, key: String)?

    var body: some Scene {
        WindowGroup {
            Group {
                #if DEBUG
                if let demo = UserDefaults.standard.string(forKey: "demo") { DemoRoot(page: demo) } else { root }
                #else
                root
                #endif
            }
            .environmentObject(store).tint(.ink).preferredColorScheme(.dark)
        }
    }
    @ViewBuilder private var root: some View {
        Group { if store.ready { Tabs(tab: $tab) } else { ConnectView() } }
            .onChange(of: phase, initial: true) { _, now in if now == .active { store.start() } else if now == .background { store.stop() } }
            .onOpenURL(perform: open)
            .alert("Connect to this server?", isPresented: Binding(get: { offer != nil }, set: { if !$0 { offer = nil } }), presenting: offer) { o in
                Button("Connect") { Task { do { try await store.connect(server: o.server, key: o.key) } catch { store.error = error.localizedDescription } } }
                Button("Cancel", role: .cancel) {}
            } message: { Text($0.server) }
            .alert("That didn't work", isPresented: Binding(get: { store.error != nil }, set: { if !$0 { store.error = nil } })) { Button("OK") {} } message: { Text(store.error ?? "") }
    }
    private func open(_ url: URL) {
        guard url.host() == "bagla" else { if let host = url.host() { tab = host }; return }
        let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        if let server = items.first(where: { $0.name == "sunucu" })?.value, let key = items.first(where: { $0.name == "anahtar" })?.value { offer = (server, key) }
    }
}
struct Tabs: View {
    @EnvironmentObject private var store: Store
    @Binding var tab: String
    /// Pencereyi kaydırıp kapatmak da cevaptır.
    private var ask: Binding<Ask?> {
        Binding(get: { store.state?.ask }, set: { new in
            guard new == nil, store.state?.ask != nil else { return }
            store.state?.ask = nil
            store.act("answered")
        })
    }
    var body: some View {
        TabView(selection: $tab) {
            TimerView().tabItem { Label("Timer", systemImage: "stopwatch") }.tag("sayac")
            KurulView(tab: $tab).tabItem { Label("Block", systemImage: "chart.line.downtrend.xyaxis") }.tag("kurul")
            TasksView(tab: $tab).tabItem { Label("Tasks", systemImage: "checklist") }.tag("gorevler")
            StatsView().tabItem { Label("Stats", systemImage: "chart.bar") }.tag("istatistik")
            SettingsView().tabItem { Label("Settings", systemImage: "gearshape") }.tag("ayarlar")
        }.tint(.ink).sensoryFeedback(.selection, trigger: tab)
            .overlay(alignment: .bottom) { UndoBar().padding(.bottom, 74) }
            .sheet(item: ask) { AskSheet(ask: $0) }
    }
}
struct ConnectView: View {
    @EnvironmentObject private var store: Store
    @State private var server = ""
    @State private var key = ""
    @State private var busy = false
    var body: some View {
        NavigationStack {
            Form {
                Section { Text("Choose Phone on the website and scan the code with the iPhone camera, or type the details in yourself.").foregroundStyle(Color.dim) }
                Section { TextField("Server address", text: $server).keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled(); SecureField("Access key", text: $key) }
                Button(busy ? "Connecting…" : "Connect") { busy = true; Task { do { try await store.connect(server: server, key: key) } catch { store.error = error.localizedDescription }; busy = false } }.disabled(busy || server.isEmpty || key.isEmpty)
            }.stage().navigationTitle("Stopwatch")
        }
    }
}
#if DEBUG
/// `-demo sayfa` ile açılır; widget'lar da gerçek ölçülerinde burada çizilir.
struct DemoRoot: View {
    @EnvironmentObject private var store: Store
    @State var page: String
    var body: some View {
        Group {
            if store.state == nil { Color.black.onAppear { store.loadDemo() } }
            else if page == "tam" { FullTimer() }
            else if page == "widget" { ScrollView { VStack(spacing: 14) { ForEach(0..<3) { p in HStack(spacing: 14) { box(.small, p, 158, 158); TimerWidgetView(timer: store.timer, start: Date().addingTimeInterval(-store.elapsed() / 1000), message: nil, size: .small).frame(width: 158, height: 158).background(.black, in: RoundedRectangle(cornerRadius: 22)) }; box(.medium, p, 338, 158) } }.frame(maxWidth: .infinity) }.background(Color(white: 0.25)) }
            else if page == "widget2" { ScrollView { VStack(spacing: 14) { ForEach(0..<3) { box(.large, $0, 338, 354) } }.frame(maxWidth: .infinity) }.background(Color(white: 0.25)) }
            else if page == "canli" { VStack(spacing: 24) { live(true); live(false) }.padding(14).frame(maxWidth: .infinity, maxHeight: .infinity).background(Color(white: 0.25)) }
            else if page == "widgetxl" { VStack(spacing: 30) { box(.extraLarge, 1, 715, 340); box(.extraLarge, 2, 715, 340) }.frame(maxWidth: .infinity, maxHeight: .infinity).background(Color(white: 0.25)) }
            else { Tabs(tab: $page) }
        }
    }
    private func live(_ running: Bool) -> some View {
        let ms = store.elapsed()
        return LiveLockView(state: .init(subject: running ? "Anatomi" : "Fizyoloji", title: "Kaslar", running: running, start: Date().addingTimeInterval(-ms / 1000), banked: ms)).background(.black, in: RoundedRectangle(cornerRadius: 24))
    }
    private func box(_ size: WidgetSize, _ page: Int, _ w: CGFloat, _ h: CGFloat) -> some View {
        KurulWidgetView(kurul: store.kurul, message: nil, page: page, pick: 0, size: size).frame(width: w, height: h).background(.black).clipShape(RoundedRectangle(cornerRadius: 22))
    }
}
#endif
