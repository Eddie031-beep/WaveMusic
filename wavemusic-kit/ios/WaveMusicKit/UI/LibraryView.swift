import SwiftUI

struct LibraryView: View {
    @Environment(PlaybackEngine.self) private var player
    @State private var liked: [Track] = []

    var body: some View {
        NavigationStack {
            List {
                Section("Me gusta") {
                    if liked.isEmpty {
                        Text("Marca pistas con el corazón desde el reproductor.")
                            .font(.footnote).foregroundStyle(.secondary)
                    }
                    ForEach(liked) { t in
                        Button {
                            player.start(tracks: liked, at: liked.firstIndex(of: t) ?? 0, seed: t.id)
                        } label: {
                            HStack(spacing: 10) {
                                ArtworkView(track: t, size: 44, radius: 6)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(t.title).font(.subheadline.weight(.medium)).lineLimit(1)
                                    Text(t.artist).font(.caption).foregroundStyle(.secondary)
                                }
                            }
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            .navigationTitle("Biblioteca")
            .task { liked = (try? await APIClient.shared.library()) ?? [] }
        }
    }
}