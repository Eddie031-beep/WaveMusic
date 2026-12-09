import SwiftUI

@main
struct WaveMusicApp: App {
    @State private var player = PlaybackEngine()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(player)
                .preferredColorScheme(.dark)
        }
    }
}