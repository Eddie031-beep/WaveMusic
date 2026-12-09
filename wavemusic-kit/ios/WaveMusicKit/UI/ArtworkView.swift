import SwiftUI

struct ArtworkView: View {
    let track: Track
    var size: CGFloat = 104
    var radius: CGFloat = 8

    private var hue: Double { Double(abs(track.id.hashValue % 360)) / 360 }

    var body: some View {
        Group {
            if let url = track.artworkURL {
                AsyncImage(url: url) { img in
                    img.resizable().scaledToFill()
                } placeholder: { placeholder }
            } else { placeholder }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: radius))
    }

    private var placeholder: some View {
        ZStack {
            Color(hue: hue, saturation: 0.45, brightness: 0.55)
            Text(String(track.title.prefix(1)).uppercased())
                .font(.system(size: size * 0.32, weight: .medium))
                .foregroundStyle(.white.opacity(0.85))
        }
    }
}