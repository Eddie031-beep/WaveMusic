import SwiftUI

struct RootView: View {
    @Environment(PlaybackEngine.self) private var player
    @State private var showPlayer = false

    var body: some View {
        TabView {
            HomeView().tabItem { Label("Inicio", systemImage: "house.fill") }
            SearchView().tabItem { Label("Explorar", systemImage: "magnifyingglass") }
            LibraryView().tabItem { Label("Biblioteca", systemImage: "square.stack.fill") }
        }
        .tint(Color(red: 0.18, green: 0.9, blue: 0.77))
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if player.current != nil {
                MiniPlayer { showPlayer = true }
            }
        }
        .sheet(isPresented: $showPlayer) {
            FullPlayer().environment(player)
        }
    }
}