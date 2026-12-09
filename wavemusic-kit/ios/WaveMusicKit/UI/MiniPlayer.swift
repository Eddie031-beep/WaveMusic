import SwiftUI

struct MiniPlayer: View {
    @Environment(PlaybackEngine.self) private var player
    let open: () -> Void

    var body: some View {
        if let t = player.current {
            HStack(spacing: 10) {
                ArtworkView(track: t, size: 38, radius: 6)
                VStack(alignment: .leading, spacing: 1) {
                    Text(t.title).font(.footnote.weight(.medium)).lineLimit(1)
                    Text(t.artist).font(.caption2).foregroundStyle(.secondary).lineLimit(1)
                }
                Spacer()
                Button { player.toggle() } label: {
                    Image(systemName: player.isPlaying ? "pause.fill" : "play.fill")
                        .font(.system(size: 17))
                }
                .buttonStyle(.plain)
                Button { Task { await player.advance() } } label: {
                    Image(systemName: "forward.fill").font(.system(size: 15))
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 12).padding(.vertical, 8)
            .background(.ultraThinMaterial)
            .contentShape(Rectangle())
            .onTapGesture(perform: open)
            .overlay(alignment: .bottom) {
                GeometryReader { g in
                    Rectangle().fill(Color(red: 0.18, green: 0.9, blue: 0.77))
                        .frame(width: g.size.width * progress, height: 2)
                }.frame(height: 2)
            }
        }
    }

    private var progress: Double {
        guard player.duration > 0 else { return 0 }
        return min(1, player.position / player.duration)
    }
}