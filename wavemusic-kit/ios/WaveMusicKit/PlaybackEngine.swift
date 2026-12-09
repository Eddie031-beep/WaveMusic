import AVFoundation
import MediaPlayer

@MainActor
@Observable
final class PlaybackEngine {
    let player = AVPlayer()
    private(set) var queue: [Track] = []
    private(set) var index = -1
    var repeatMode = 0
    var shuffle = false
    private var wasPlaying = false
    private var seedId: String?

    var current: Track? { queue.indices.contains(index) ? queue[index] : nil }
    var position: Double { player.currentTime().seconds }
    var isPlaying: Bool { player.timeControlStatus == .playing }
    var duration: Double { current?.duration ?? 0 }

    init() {
        registerCommands()
        observeInterruptions()
        observeRouteChanges()
    }

    private func activateSession() {
        let s = AVAudioSession.sharedInstance()
        try? s.setCategory(.playback, mode: .default)
        try? s.setActive(true)
    }

    func start(tracks: [Track], at i: Int, seed: String? = nil) {
        queue = tracks
        index = i
        seedId = seed ?? (tracks.indices.contains(i) ? tracks[i].id : nil)
        activateSession()
        startCurrent()
    }

    private func startCurrent() {
        guard let t = current else { return }
        let path = t.streamURL
        let url = URL(string: path, relativeTo: APIClient.shared.baseURL)
            ?? APIClient.shared.baseURL.appendingPathComponent(path)
        let item = AVPlayerItem(url: url)
        NotificationCenter.default.addObserver(forName: .AVPlayerItemDidPlayToEndTime,
                                               object: item, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.advance() }
        }
        player.replaceCurrentItem(with: item)
        player.play()
        refreshNowPlaying()
        let prev = queue.indices.contains(index - 1) ? queue[index - 1].id : nil
        Task { try? await APIClient.shared.logPlay(t.id, previous: prev) }
    }

    func toggle() { isPlaying ? pause() : resume() }
    func pause() { player.pause(); refreshNowPlaying() }
    func resume() { activateSession(); player.play(); refreshNowPlaying() }

    func seek(to seconds: Double) {
        player.seek(to: CMTime(seconds: seconds, preferredTimescale: 600))
    }

    func advance() async {
        if repeatMode == 2 { player.seek(to: .zero); resume(); return }
        if index + 1 >= queue.count - 3, let seed = seedId,
           let more = try? await APIClient.shared.radio(seed: seed, limit: 10), !more.isEmpty {
            let fresh = more.filter { t in !queue.contains(where: { $0.id == t.id }) }
            queue.append(contentsOf: fresh)
        }
        guard index + 1 < queue.count else {
            if repeatMode == 1 { index = 0; startCurrent() }
            return
        }
        index += 1
        startCurrent()
    }

    func rewind() {
        if position > 3 { seek(to: 0); return }
        index = max(0, index - 1)
        startCurrent()
    }

    private func refreshNowPlaying() {
        var info: [String: Any] = [
            MPNowPlayingInfoPropertyPlaybackRate: isPlaying ? 1.0 : 0.0,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: position
        ]
        if let t = current {
            info[MPMediaItemPropertyTitle] = t.title
            info[MPMediaItemPropertyArtist] = t.artist
            info[MPMediaItemPropertyPlaybackDuration] = t.duration
        }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }

    private func registerCommands() {
        let c = MPRemoteCommandCenter.shared()
        c.playCommand.addTarget { [weak self] _ in
            MainActor.assumeIsolated { self?.resume() }; return .success }
        c.pauseCommand.addTarget { [weak self] _ in
            MainActor.assumeIsolated { self?.pause() }; return .success }
        c.nextTrackCommand.addTarget { [weak self] _ in
            MainActor.assumeIsolated { Task { await self?.advance() } }; return .success }
        c.previousTrackCommand.addTarget { [weak self] _ in
            MainActor.assumeIsolated { self?.rewind() }; return .success }
        c.changePlaybackPositionCommand.addTarget { [weak self] e in
            guard let e = e as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
            MainActor.assumeIsolated { self?.seek(to: e.positionTime) }
            return .success
        }
    }

    private func observeInterruptions() {
        NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification,
                                               object: nil, queue: .main) { [weak self] n in
            MainActor.assumeIsolated {
                guard let raw = n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
                      let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
                if type == .began { self?.wasPlaying = true; self?.pause() }
                else if let o = n.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt,
                        AVAudioSession.InterruptionOptions(rawValue: o).contains(.shouldResume),
                        self?.wasPlaying == true { self?.resume() }
            }
        }
    }

    private func observeRouteChanges() {
        NotificationCenter.default.addObserver(forName: AVAudioSession.routeChangeNotification,
                                               object: nil, queue: .main) { [weak self] n in
            MainActor.assumeIsolated {
                guard let raw = n.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
                      AVAudioSession.RouteChangeReason(rawValue: raw) == .oldDeviceUnavailable else { return }
                self?.pause()
            }
        }
    }
}