import SwiftUI

struct TerminalTheme {
    let name: String
    let background: Color
    let foreground: Color
    let accentColor: Color
    let cursorColor: Color
    
    static let catppuccin = TerminalTheme(
        name: "Catppuccin",
        background: Color(red: 0.30, green: 0.30, blue: 0.46),
        foreground: Color(red: 0.95, green: 0.95, blue: 0.95),
        accentColor: Color(red: 0.94, green: 0.77, blue: 0.74),
        cursorColor: Color(red: 0.94, green: 0.77, blue: 0.74)
    )
    
    static let dracula = TerminalTheme(
        name: "Dracula",
        background: Color(red: 0.10, green: 0.10, blue: 0.16),
        foreground: Color(red: 0.98, green: 0.98, blue: 0.98),
        accentColor: Color(red: 0.51, green: 0.58, blue: 0.82),
        cursorColor: Color(red: 0.98, green: 0.98, blue: 0.98)
    )
    
    static let oneDark = TerminalTheme(
        name: "OneDark",
        background: Color(red: 0.15, green: 0.17, blue: 0.21),
        foreground: Color(red: 0.92, green: 0.93, blue: 0.94),
        accentColor: Color(red: 0.61, green: 0.74, blue: 0.88),
        cursorColor: Color(red: 0.92, green: 0.93, blue: 0.94)
    )
    
    static let seshan = TerminalTheme(
        name: "Seshan",
        background: Color(red: 0.08, green: 0.08, blue: 0.12),
        foreground: Color(red: 0.00, green: 1.00, blue: 0.50),
        accentColor: Color(red: 0.00, green: 1.00, blue: 0.50),
        cursorColor: Color(red: 0.00, green: 1.00, blue: 0.50)
    )
    
    static let allThemes: [TerminalTheme] = [catppuccin, dracula, oneDark, seshan]
}

class ThemeManager: ObservableObject {
    @Published var currentTheme: TerminalTheme = .dracula
    
    func setTheme(_ theme: TerminalTheme) {
        currentTheme = theme
    }
}
