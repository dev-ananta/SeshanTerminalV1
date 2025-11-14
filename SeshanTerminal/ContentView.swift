import SwiftUI
import Darwin

struct ContentView: View {
    @StateObject private var vm = TerminalViewModel()
    @State private var inputText: String = ""

    var body: some View {
        VStack(spacing: 0) {

            ScrollViewReader { proxy in
                ScrollView {
                    Text(vm.output)
                        .font(.system(.body, design: .monospaced))
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(8)
                        .id("bottom")
                }
                .background(Color(NSColor.textBackgroundColor))
                .onChange(of: vm.output) { _ in
                    withAnimation(.easeOut(duration: 0.05)) {
                        proxy.scrollTo("bottom", anchor: .bottom)
                    }
                }
            }

            Divider()

            HStack {
                TextField("Seshan Terminal Input", text: $inputText, onCommit: {
                    vm.send(inputText + "\n")
                    inputText = ""
                })
                .textFieldStyle(RoundedBorderTextFieldStyle())
                .font(.system(.body, design: .monospaced))
                .padding()
            }
        }
        .onAppear {
            vm.start(command: "/usr/bin/python3")
        }
        .onDisappear {
            vm.stop()
        }
    }
}
