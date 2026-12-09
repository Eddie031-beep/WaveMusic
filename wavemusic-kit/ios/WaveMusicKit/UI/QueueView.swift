import SwiftUI

struct QueueView: View {
    @Environment(PlaybackEngine.self) private var player
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                ForEach(Array(player.queue.enumerated()), id: \.offset) { i, t in
                    HStack(spacing: 10) {
                        if i == player.index {
                            Image(systemName: "waveform").foregroundStyle(.green)
                        }
                        Text(t.title).font(.subheadline).lineLimit(1)
                        Spacer()
                        Text(t.artist).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                    }
                }
            }
            .navigationTitle("Cola (\(player.queue.count))")
            .toolbar { ToolbarItem(placement: .topBarTrailing) { Button("Listo") { dismiss() } } }
        }
    }
}