import Foundation

struct Track: Codable, Identifiable, Hashable {
    let id: String
    let title: String
    let artist: String
    let album: String?
    let genre: String?
    let duration: Double
    let license: String?
    let attributionURL: URL?
    let artworkURL: URL?
    let streamURL: String
}

struct Shelf: Codable, Identifiable {
    let id: String
    let title: String
    let tracks: [Track]
}

struct HomeResponse: Codable { let shelves: [Shelf] }
struct TracksResponse: Codable { let tracks: [Track] }
struct LikeResponse: Codable { let liked: Bool }