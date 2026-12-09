import SwiftUI

struct FullPlayer: View {
    @Environment(PlaybackEngine.self) private var player
    @Environment(\.dismiss) private var dismiss
    @State private var liked = false
    @State private var tick = 0
    @State private var showQueue = false

    private let accent = Color(red: 0.18, green: 0.9, blue: 0.77)
    private let timer = Timer.publish(every: 0.4, on: .main, in: .common).autoconnect()

    var body: some View {
        ZStack {
            LinearGradient(colors: [Color(white: 0.12), .black], startPoint: .top, endPoint: .bottom)
                .ignoresSafeArea()
            if let t = player.current {
                VStack(spacing: 18) {
                    Capsule().fill(.white.opacity(0.25))
                        .frame(width: 36, height: 4).padding(.top, 8)
                    Spacer(minLength: 0)
                    ArtworkView(track: t, size: 280, radius: 14)
                        .shadow(radius: 24, y: 12)
                    VStack(spacing: 4) {
                        Text(t.title).font(.title3.weight(.semibold)).lineLimit(1)
                        Text(t.artist).font(.subheadline).foregroundStyle(.secondary)
                        Text(t.genre ?? "").font(.caption2).foregroundStyle(.tertiary)
                    }
                    Slider(value: Binding(
                        get: { player.position },
                        set: { player.seek(to: $0) }),
                        in: 0...max(player.duration, 0.1))
                        .tint(accent)
                        .padding(.horizontal, 24)
                    HStack {
                        Text(fmt(player.position)); Spacer(); Text(fmt(player.duration))
                    }
                    .font(.caption2.monospacedDigit())
                    .foregroundStyle(.secondary)
                    .padding(.horizontal, 26)
                    HStack(spacing: 30) {
                        Button { player.shuffle.toggle() } label: {
                            Image(systemName: "shuffle")
                                .foregroundStyle(player.shuffle ? accent : .white)
                        }
                        Button { player.rewind() } label: { Image(systemName: "backward.fill") }
                        Button { player.toggle() } label: {
                            Image(systemName: player.isPlaying ? "pause.circle.fill" : "play.circle.fill")
                                .font(.system(size: 62))
                        }
                        Button { Task { await player.advance() } } label: { Image(systemName: "forward.fill") }
                        Button {
                            Task { liked = (try? await APIClient.shared.toggleLike(t.id)) ?? liked }
                        } label: {
                            Image(systemName: liked ? "heart.fill" : "heart")
                                .foregroundStyle(liked ? accent : .white)
                        }
                    }
                    .font(.system(size: 20))
                    .buttonStyle(.plain)
                    HStack(spacing: 10) {
                        pill("Cola") { showQueue = true }
                        pill("Radio") { Task { await player.advance() } }
                        pill("Cerrar") { dismiss() }
                    }
                    Spacer(minLength: 0)
                }
                .padding(.bottom, 20)
                .id(tick)
            }
        }
        .onReceive(timer) { _ in tick &+= 1 }
        .sheet(isPresented: $showQueue) { QueueView().environment(player) }
    }

    private func pill(_ label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(label).font(.caption)
                .padding(.horizontal, 14).padding(.vertical, 7)
                .background(.white.opacity(0.1)).clipShape(Capsule())
        }
        .buttonStyle(.plain)
    }

    private func fmt(_ s: Double) -> String {
        guard s.isFinite, s >= 0 else { return "0:00" }
        let v = Int(s)
        return "\(v / 60):" + String(format: "%02d", v % 60)
    }
}