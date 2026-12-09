import SwiftUI

struct SearchView: View {
    @Environment(PlaybackEngine.self) private var player
    @State private var q = ""
    @State private var results: [Track] = []
    @State private var task: Task<Void, Never>?

    var body: some View {
        NavigationStack {
            List(results) { t in
                Button { start(t) } label: {
                    HStack(spacing: 10) {
                        ArtworkView(track: t, size: 44, radius: 6)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(t.title).font(.subheadline.weight(.medium)).lineLimit(1)
                            Text(t.artist).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                            if t.streamURL.hasPrefix("/v1/yt/") {
                                Label("En línea", systemImage: "cloud")
                                    .font(.caption2).foregroundStyle(.tertiary)
                            }
                        }
                        Spacer()
                    }
                }
                .buttonStyle(.plain)
                .listRowBackground(Color.clear)
            }
            .listStyle(.plain)
            .overlay {
                if results.isEmpty && !q.isEmpty {
                    ContentUnavailableView("Sin resultados", systemImage: "magnifyingglass")
                }
            }
            .navigationTitle("Explorar")
            .searchable(text: $q, prompt: "Pistas, artistas, géneros")
            .onChange(of: q) { _, value in
                task?.cancel()
                guard !value.isEmpty else { results = []; return }
                task = Task {
                    try? await Task.sleep(for: .milliseconds(280))
                    guard !Task.isCancelled else { return }
                    async let local = APIClient.shared.search(value)
                    async let online = APIClient.shared.youTubeSearch(value)
                    results = ((try? await local) ?? []) + ((try? await online) ?? [])
                }
            }
        }
    }

    private func start(_ t: Track) {
        guard let i = results.firstIndex(of: t) else { return }
        player.start(tracks: results, at: i, seed: t.id)
    }
}