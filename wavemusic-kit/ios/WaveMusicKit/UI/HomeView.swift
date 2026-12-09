import SwiftUI

struct HomeView: View {
    @Environment(PlaybackEngine.self) private var player
    @State private var shelves: [Shelf] = []
    @State private var loading = true
    @State private var error: String?

    private let moods = ["Todo", "Noche", "Calma", "Ritmo", "Acústico"]
    @State private var mood = "Todo"

    var body: some View {
        NavigationStack {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 24) {
                    moodChips
                    if loading { ProgressView().padding(.top, 40) }
                    else if let error { Text(error).foregroundStyle(.secondary).padding() }
                    ForEach(shelves) { shelf in
                        VStack(alignment: .leading, spacing: 8) {
                            Text(shelf.title).font(.headline)
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(spacing: 10) {
                                    ForEach(shelf.tracks) { t in
                                        Button { start(t, shelf.tracks) } label: {
                                            VStack(alignment: .leading, spacing: 6) {
                                                ArtworkView(track: t)
                                                Text(t.title).font(.footnote.weight(.medium))
                                                    .lineLimit(1).foregroundStyle(.primary)
                                                Text(t.artist).font(.caption)
                                                    .lineLimit(1).foregroundStyle(.secondary)
                                            }
                                            .frame(width: 104, alignment: .leading)
                                        }
                                        .buttonStyle(.plain)
                                    }
                                }
                            }
                        }
                    }
                }
                .padding(.horizontal)
                .padding(.bottom, 12)
            }
            .navigationTitle("WaveMusic")
            .refreshable { await load() }
            .task { await load() }
        }
    }

    private var moodChips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(moods, id: \.self) { m in
                    Button {
                        mood = m
                        Task { await load() }
                    } label: {
                        Text(m)
                            .font(.caption)
                            .padding(.horizontal, 12).padding(.vertical, 6)
                            .background(mood == m ? Color(red: 0.18, green: 0.9, blue: 0.77) : Color.white.opacity(0.08))
                            .foregroundStyle(mood == m ? .black : .white)
                            .clipShape(Capsule())
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    private func start(_ t: Track, _ list: [Track]) {
        guard let i = list.firstIndex(of: t) else { return }
        player.start(tracks: list, at: i, seed: t.id)
    }

    private func load() async {
        loading = true
        defer { loading = false }
        do {
            let all = try await APIClient.shared.home()
            error = nil
            shelves = mood == "Todo" ? all : all.filter { $0.id.contains(mood.lowercased()) }
            if shelves.isEmpty && mood != "Todo" { shelves = all }
        } catch {
            self.error = "No se pudo cargar. ¿Está el backend en marcha?"
        }
    }
}