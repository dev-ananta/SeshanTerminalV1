import SwiftUI
import Darwin

struct ContentView: View {
    @StateObject private var sessionManager = SessionManager()
    @StateObject private var themeManager = ThemeManager()
    @State private var inputText: String = ""
    @State private var showThemeMenu = false

    var body: some View {
        VStack(spacing: 0) {
            // App header with logo
            HStack(spacing: 8) {
                Image("Terminal_1")
                    .resizable()
                    .scaledToFit()
                    .frame(height: 24)
                
                Text("Seshan Terminal")
                    .font(.headline)
                    .foregroundColor(themeManager.currentTheme.foreground)
                
                Spacer()
            }
            .padding(.horizontal, 8)
            .padding(.vertical, 4)
            .background(Color(NSColor.controlBackgroundColor))
            .border(Color.gray.opacity(0.3), width: 1)
            
            // Tab bar
            HStack(spacing: 8) {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 4) {
                        ForEach(sessionManager.sessions) { session in
                            Button(action: {
                                sessionManager.setActiveSession(session.id)
                            }) {
                                HStack(spacing: 4) {
                                    Text(session.title)
                                        .font(.caption)
                                    
                                    if sessionManager.sessions.count > 1 {
                                        Button(action: {
                                            sessionManager.closeSession(session.id)
                                        }) {
                                            Image(systemName: "xmark")
                                                .font(.caption2)
                                        }
                                        .buttonStyle(PlainButtonStyle())
                                    }
                                }
                                .padding(.horizontal, 8)
                                .padding(.vertical, 4)
                                .background(sessionManager.activeSessionId == session.id ? 
                                    Color.blue : Color.gray.opacity(0.3))
                                .cornerRadius(4)
                            }
                            .buttonStyle(PlainButtonStyle())
                        }
                    }
                    .padding(.horizontal, 8)
                }
                
                Button(action: {
                    sessionManager.createNewSession()
                }) {
                    Image(systemName: "plus")
                }
                .padding(.horizontal, 8)
                
                // Theme selector
                Menu {
                    ForEach(TerminalTheme.allThemes, id: \.name) { theme in
                        Button(theme.name) {
                            themeManager.setTheme(theme)
                        }
                    }
                } label: {
                    Image(systemName: "paintpalette")
                }
                .padding(.horizontal, 8)
            }
            .padding(.vertical, 8)
            .background(Color(NSColor.controlBackgroundColor))
            .border(Color.gray.opacity(0.3), width: 1)
            
            // Terminal content
            if let activeSession = sessionManager.activeSession {
                VStack(spacing: 0) {
                    ScrollViewReader { proxy in
                        ScrollView {
                            Text(activeSession.output)
                                .font(.system(.body, design: .monospaced))
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(8)
                                .id("bottom")
                                .foregroundColor(themeManager.currentTheme.foreground)
                        }
                        .background(themeManager.currentTheme.background)
                        .onChange(of: activeSession.output) { _ in
                            withAnimation(.easeOut(duration: 0.05)) {
                                proxy.scrollTo("bottom", anchor: .bottom)
                            }
                        }
                    }

                    Divider()

                    HStack {
                        TextField("Enter command...", text: $inputText, onCommit: {
                            activeSession.send(inputText + "\n")
                            inputText = ""
                        })
                        .textFieldStyle(RoundedBorderTextFieldStyle())
                        .font(.system(.body, design: .monospaced))
                        .padding()
                    }
                    .background(themeManager.currentTheme.background)
                }
            }
        }
        .onAppear {
            sessionManager.sessions.first?.start(command: "/bin/zsh")
        }
    }
}
