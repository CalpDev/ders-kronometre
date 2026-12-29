import Foundation

/// Uygulama ile widget'ın ortak ayarları.
enum Config {
    /// SideStore imzalarken grup adını değiştirir ve yenisini Info.plist'e ALTAppGroups olarak yazar.
    static let group: String = {
        let base = "group.com.derskronometre.app"
        let renamed = Bundle.main.object(forInfoDictionaryKey: "ALTAppGroups") as? [String]
        return renamed?.first { $0.hasPrefix(base) } ?? base
    }()
    static let defaults: UserDefaults = {
        guard FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) != nil else { return .standard }
        return UserDefaults(suiteName: group) ?? .standard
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
