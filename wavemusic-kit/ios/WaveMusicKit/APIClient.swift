import Foundation

actor APIClient {
    static let shared = APIClient()

    var baseURL = URL(string: "http://localhost:8787")!
    var userId = "local"

    private let decoder: JSONDecoder = {
        let d = JSONDecoder()
        d.keyDecodingStrategy = .useDefaultKeys
        return d
    }()

    private func get<T: Decodable>(_ path: String, _ type: T.Type) async throws -> T {
        var c = URLComponents(url: baseURL.appendingPathComponent(path), resolvingAgainstBaseURL: false)!
        c.queryItems = [URLQueryItem(name: "userId", value: userId)]
        let (data, resp) = try await URLSession.shared.data(from: c.url!)
        try Self.validate(resp)
        return try decoder.decode(T.self, from: data)
    }

    private func post<T: Decodable>(_ path: String, body: [String: String], _ type: T.Type) async throws -> T {
        var req = URLRequest(url: baseURL.appendingPathComponent(path))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        var payload = body
        payload["userId"] = userId
        req.httpBody = try JSONEncoder().encode(payload)
        let (data, resp) = try await URLSession.shared.data(for: req)
        try Self.validate(resp)
        return try decoder.decode(T.self, from: data)
    }

    private static func validate(_ resp: URLResponse) throws {
        guard let http = resp as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            throw URLError(.badServerResponse)
        }
    }

    func home() async throws -> [Shelf] { try await get("v1/home", HomeResponse.self).shelves }
    func search(_ q: String) async throws -> [Track] { try await get("v1/search?q=" + (q.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? q), TracksResponse.self).tracks }
    func radio(seed: String, limit: Int = 10) async throws -> [Track] { try await get("v1/radio/" + seed + "?limit=" + String(limit), TracksResponse.self).tracks }
    func logPlay(_ trackId: String, previous: String?) async throws { _ = try await post("v1/plays", body: ["trackId": trackId, "prevTrackId": previous ?? ""], EmptyResponse.self) }
    func library() async throws -> [Track] { try await get("v1/library", TracksResponse.self).tracks }
    func toggleLike(_ trackId: String) async throws -> Bool { try await post("v1/library/like", body: ["trackId": trackId], LikeResponse.self).liked }

    func youTubeSearch(_ q: String) async throws -> [Track] {
        let enc = q.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? q
        return try await get("v1/yt/search?q=" + enc, TracksResponse.self).tracks
    }

    func absoluteStreamURL(_ t: Track) -> URL {
        URL(string: t.streamURL, relativeTo: baseURL) ?? baseURL.appendingPathComponent(t.streamURL)
    }
}

struct EmptyResponse: Codable {}