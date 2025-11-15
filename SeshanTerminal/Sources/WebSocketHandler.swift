// WebSocketPtyHandler.swift
import Foundation
import NIO
import NIOWebSocket
import Darwin
import PtyBridge

final class WebSocketPtyHandler: ChannelDuplexHandler {
    typealias InboundIn = WebSocketFrame
    typealias InboundOut = WebSocketFrame
    typealias OutboundIn = WebSocketFrame
    typealias OutboundOut = WebSocketFrame

    // PTY state
    private var masterFD: Int32 = -1
    private var childPid: pid_t = -1
    private var readSource: DispatchSourceRead?
    private var allocator: ByteBufferAllocator = ByteBufferAllocator()

    func channelActive(context: ChannelHandlerContext) {
        // no-op here; we will spawn PTY once handshake completes
    }

    func handlerAdded(context: ChannelHandlerContext) {
        // Called when added to pipeline after upgrade
        // Spawn PTY and start reading
        spawnPTYAndStartReading(context: context)
    }

    func handlerRemoved(context: ChannelHandlerContext) {
        cleanupPTY()
    }

    func channelRead(context: ChannelHandlerContext, data: NIOAny) {
        let frame = self.unwrapInboundIn(data)

        switch frame.opcode {
        case .connectionClose:
            // client requested close
            let reason = frame.data
            _ = context.write(self.wrapOutboundOut(WebSocketFrame(fin: true, opcode: .connectionClose, data: reason)))
            context.close(promise: nil)
        case .ping:
            // respond with pong
            _ = context.write(self.wrapOutboundOut(WebSocketFrame(fin: true, opcode: .pong, data: frame.data)))
        case .text, .binary:
            if case .text = frame.opcode {
                // send bytes to PTY
                let data = frame.data
                let bytes = data.readableBytesView
                // write to masterFD
                let buf = Array(bytes)
                if masterFD >= 0 {
                    _ = Darwin.write(masterFD, buf, buf.count)
                }
            } else {
                // binary frame -> write raw bytes
                let data = frame.data
                let bytes = data.readableBytesView
                let buf = Array(bytes)
                if masterFD >= 0 {
                    _ = Darwin.write(masterFD, buf, buf.count)
                }
            }
        default:
            break
        }
    }

    // MARK: - PTY spawn & read
    private func spawnPTYAndStartReading(context: ChannelHandlerContext) {
        // Choose the command to run inside the PTY
        // Here we'll spawn a login shell or python REPL; we'll prefer the shell so user can run anything
        let cmd = "/bin/zsh"

        var fd: Int32 = -1
        cmd.withCString { cstr in
            let pid = spawn_pty(cstr, &fd)  // spawn_pty from your C bridge
            self.childPid = pid
        }

        if fd == -1 || childPid <= 0 {
            // send error to client and close
            let message = "Failed to spawn PTY\n"
            sendText(context: context, text: message)
            context.close(promise: nil)
            return
        }

        masterFD = fd

        // set non-blocking
        let flags = fcntl(masterFD, F_GETFL)
        _ = fcntl(masterFD, F_SETFL, flags | O_NONBLOCK)

        // Start a DispatchSource to read from the masterFD and forward to websocket
        let q = DispatchQueue(label: "seshanterminal.ws.pty.read-\(masterFD)")
        readSource = DispatchSource.makeReadSource(fileDescriptor: masterFD, queue: q)
        readSource?.setEventHandler { [weak self, weak context] in
            guard let self = self, let ctx = context else { return }
            let bufferSize = 4096
            var buffer = [UInt8](repeating: 0, count: bufferSize)
            let n = Darwin.read(self.masterFD, &buffer, bufferSize)
            if n > 0 {
                let data = Data(buffer[0..<n])
                // send to client as text (utf8) if possible, else base64 or binary
                if let s = String(data: data, encoding: .utf8) {
                    self.sendText(context: ctx, text: s)
                } else {
                    // send as binary
                    var byteBuf = ctx.channel.allocator.buffer(capacity: n)
                    byteBuf.writeBytes(buffer[0..<n])
                    ctx.writeAndFlush(self.wrapOutboundOut(WebSocketFrame(fin: true, opcode: .binary, data: byteBuf)), promise: nil)
                }
            } else if n == 0 {
                // EOF
                self.sendText(context: ctx, text: "\n[PTY closed]\n")
                ctx.close(promise: nil)
            } else {
                let err = errno
                if err != EAGAIN {
                    self.sendText(context: ctx, text: "\n[PTY read error \(err)]\n")
                    ctx.close(promise: nil)
                }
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

    private func cleanupPTY() {
        if let rs = readSource {
            rs.cancel()
            readSource = nil
        }
        if masterFD >= 0 {
            Darwin.close(masterFD)
            masterFD = -1
        }
        if childPid > 0 {
            Darwin.kill(childPid, SIGTERM)
            childPid = -1
        }
    }

    private func sendText(context: ChannelHandlerContext, text: String) {
        var buffer = context.channel.allocator.buffer(capacity: text.utf8.count)
        buffer.writeString(text)
        let frame = WebSocketFrame(fin: true, opcode: .text, data: buffer)
        context.writeAndFlush(self.wrapOutboundOut(frame), promise: nil)
    }
}
