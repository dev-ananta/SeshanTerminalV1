import Foundation
import SwiftUI
import Combine
import Darwin
import PtyBridge

class TerminalViewModel: ObservableObject {
    @Published var output: String = ""
    private var masterFD: Int32 = -1
    private var childPid: pid_t = -1
    private var readSource: DispatchSourceRead?
    private let queue = DispatchQueue(label: "seshanterminal.pty.read")

    func start(command: String) {
        stop()

        var fd: Int32 = -1
        command.withCString { cstr in
            let pid = spawn_pty(cstr, &fd)
            self.childPid = pid
        }

        if fd == -1 || childPid <= 0 {
            appendOutput("[Seshan Terminal Error] Failed to spawn PTY.\n")
            return
        }

        self.masterFD = fd

        let flags = fcntl(masterFD, F_GETFL)
        _ = fcntl(masterFD, F_SETFL, flags | O_NONBLOCK)

        readSource = DispatchSource.makeReadSource(fileDescriptor: masterFD, queue: queue)
        readSource?.setEventHandler { [weak self] in
            guard let self = self else { return }
            let bufferSize = 4096
            var buffer = [UInt8](repeating: 0, count: bufferSize)
            let n = Darwin.read(self.masterFD, &buffer, bufferSize)
            if n > 0 {
                if let s = String(bytes: buffer[0..<n], encoding: .utf8) {
                    DispatchQueue.main.async { self.appendOutput(s) }
                } else {
                    DispatchQueue.main.async {
                        self.appendOutput("[non-utf8 bytes received]\n")
                    }
                }
            } else if n == 0 {
                DispatchQueue.main.async { self.appendOutput("\n[PTY Closed]\n") }
                self.readSource?.cancel()
            }
        }

        readSource?.setCancelHandler { [weak self] in
            if let fd = self?.masterFD, fd >= 0 {
                Darwin.close(fd)
                self?.masterFD = -1
            }
        }

        readSource?.resume()
    }

    func send(_ text: String) {
        guard masterFD >= 0 else { return }
        let bytes = [UInt8](text.utf8)
        _ = Darwin.write(masterFD, bytes, bytes.count)
    }

    func stop() {
        readSource?.cancel()
        readSource = nil

        if masterFD >= 0 {
            Darwin.close(masterFD)
            masterFD = -1
        }

        if childPid > 0 {
            Darwin.kill(childPid, SIGTERM)
            childPid = -1
        }
    }

    private func appendOutput(_ s: String) {
        output += s
    }

    deinit {
        stop()
    }
}
