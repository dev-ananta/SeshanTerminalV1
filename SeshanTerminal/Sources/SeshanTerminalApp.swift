import SwiftUI

@main
struct SeshanTerminalApp: App {
    @StateObject private var serverRunner = ServerRunner.shared

    var body: some Scene {
        WindowGroup("Seshan Terminal — It's the Seshan Way") {
            ContentView()
                .frame(minWidth: 700, minHeight: 420)
                .onAppear {
                    do {
                        try serverRunner.start()
                    } catch {
                        print("Failed to start local server: \(error)")
                    }
                }
                .onDisappear {
                    serverRunner.stop()
                }
        }
    }
}

final class ServerRunner: ObservableObject {
    static let shared = ServerRunner()
    private let server = LocalServer(host: "127.0.0.1", port: 8080)
    private init() { }

    func start() throws { try server.start() }
    func stop() { server.stop() }
}
