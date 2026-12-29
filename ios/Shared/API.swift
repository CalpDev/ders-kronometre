import Foundation

/// Uygulama ile widget'ın ortak ayarları.
enum Config {
    /// İmzalayan araçlar grup adını değiştirebilir. SideStore'un bazı sürümleri yeni adı ALTAppGroups olarak yazar;
    /// her araçta geçerli olan ad imza profilindedir. Hiçbirine erişilemiyorsa nil.
    static let group: String? = {
        let base = "group.com.derskronometre.app"
        var names = Bundle.main.object(forInfoDictionaryKey: "ALTAppGroups") as? [String] ?? []
        if let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"), let data = try? Data(contentsOf: url) {
            let text = String(decoding: data, as: UTF8.self)
            names += text.matches(of: #/<string>(group\.[^<]+)</string>/#).map { String($0.1) }
        }
        return (Set(names.filter { $0.hasPrefix(base) }).sorted() + [base] + Set(names).sorted()).first { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0) != nil }
    }()
    static let defaults: UserDefaults = {
        guard let group, let shared = UserDefaults(suiteName: group) else { return .standard }
        // Grup bulunamadığı sürümlerde uygulamanın kendi alanına yazılmış giriş bilgileri taşınır.
        if shared.string(forKey: "key") == nil {
            for name in ["server", "key"] { if let old = UserDefaults.standard.string(forKey: name) { shared.set(old, forKey: name); UserDefaults.standard.removeObject(forKey: name) } }
        }
        return shared
    }()
    static var server: String { get { defaults.string(forKey: "server") ?? "" } set { defaults.set(newValue, forKey: "server") } }
    static var key: String { get { defaults.string(forKey: "key") ?? "" } set { defaults.set(newValue, forKey: "key") } }
    static var ready: Bool { !server.isEmpty && !key.isEmpty }
}

struct APIError: LocalizedError { var text: String; var errorDescription: String? { text } }

struct API {
    var server = Config.server
    var key = Config.key

    func url(_ path: String) throws -> URL {
        guard var parts = URLComponents(string: server + "/api/" + path), parts.scheme == "https" else { throw APIError(text: "Server address must start with https://") }
        parts.queryItems = [URLQueryItem(name: "tz", value: TimeZone.current.identifier)]
        guard let url = parts.url else { throw APIError(text: "Invalid server address") }
        return url
    }
    func request(_ path: String, _ method: String = "GET", _ body: [String: Any]? = nil) throws -> URLRequest {
        var r = URLRequest(url: try url(path), cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        r.httpMethod = method
        r.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
        if let body { r.httpBody = try JSONSerialization.data(withJSONObject: body) }
        return r
    }
    @discardableResult
    func data(_ path: String, _ method: String = "GET", _ body: [String: Any]? = nil) async throws -> Data {
        let data: Data, response: URLResponse
        do { (data, response) = try await URLSession.shared.data(for: request(path, method, body)) }
        catch is URLError { throw APIError(text: "Can't reach the server") }
        let code = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(code) else {
            let message = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["error"] as? String
            throw APIError(text: message ?? "Server error (\(code))")
        }
        return data
    }
    func get<T: Decodable>(_ path: String, as: T.Type = T.self) async throws -> T { try JSONDecoder().decode(T.self, from: await data(path)) }
    func timer(_ action: String, _ extra: [String: Any] = [:]) async throws -> ServerState {
        try JSONDecoder().decode(ServerState.self, from: await data("timer", "POST", extra.merging(["action": action]) { a, _ in a }))
    }
}
