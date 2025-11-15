import Foundation
import SwiftUI

class SessionManager: ObservableObject {
    @Published var sessions: [TerminalSession] = []
    @Published var activeSessionId: UUID?
    
    var activeSession: TerminalSession? {
        sessions.first { $0.id == activeSessionId }
    }
    
    init() {
        // Create initial session
        let initialSession = TerminalSession(title: "Session 1")
        sessions.append(initialSession)
        activeSessionId = initialSession.id
        initialSession.start(command: "/bin/zsh")
    }
    
    func createNewSession() {
        let newSession = TerminalSession(title: "Session \(sessions.count + 1)")
        sessions.append(newSession)
        activeSessionId = newSession.id
        newSession.start(command: "/bin/zsh")
    }
    
    func closeSession(_ id: UUID) {
        guard sessions.count > 1 else { return } // Keep at least one session
        
        if let index = sessions.firstIndex(where: { $0.id == id }) {
            sessions[index].stop()
            sessions.remove(at: index)
            
            // Switch to another session if the active one was closed
            if activeSessionId == id {
                activeSessionId = sessions.first?.id
            }
        }
    }
    
    func setActiveSession(_ id: UUID) {
        activeSessionId = id
    }
}
