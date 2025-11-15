// HTTPHandler.swift
import Foundation
import NIO
import NIOHTTP1

final class HTTPHandler: ChannelInboundHandler {
    typealias InboundIn = HTTPServerRequestPart
    typealias OutboundOut = HTTPServerResponsePart

    private var buffer: ByteBuffer? = nil
    private var keepAlive = false
    private var requestHead: HTTPRequestHead?

    func channelRead(context: ChannelHandlerContext, data: NIOAny) {
        let part = self.unwrapInboundIn(data)
        switch part {
        case .head(let header):
            self.requestHead = header
            keepAlive = header.isKeepAlive
            // handle requests in .body/.end
            // store headers if needed
            break
        case .body:
            break
        case .end:
            handleRequest(context: context)
        }
    }

    private func handleRequest(context: ChannelHandlerContext) {
        guard let head = requestHead else {
            respondNotFound(context: context)
            return
        }

        let path = head.uri
        
        // Serve favicon/logo requests from TerminalLogos
        if path.hasPrefix("/terminal-logo-favicon.png") || path == "/favicon.ico" {
            // Serve Terminal_1.png as favicon
            if let file = loadResource(name: "TerminalLogos/Terminal_1.png") {
                serveFile(context: context, data: file, contentType: "image/png")
                return
            }
        }
        
        // Serve logo assets from TerminalLogos
        if path.hasPrefix("/terminal-logo") || path.hasPrefix("/Terminal_") {
            // Extract the filename from the path
            let filename = String(path.dropFirst(1)) // Remove leading slash
            if let file = loadResource(name: "TerminalLogos/\(filename)") {
                serveFile(context: context, data: file, contentType: "image/png")
                return
            }
        }

        // Serve index.html for all other requests
        if let file = loadResource(name: "Web/index.html") {
            serveFile(context: context, data: file, contentType: "text/html; charset=utf-8")
        } else {
            respondNotFound(context: context)
        }
    }
    
    private func serveFile(context: ChannelHandlerContext, data: [UInt8], contentType: String) {
        var buffer = context.channel.allocator.buffer(capacity: data.count)
        buffer.writeBytes(data)
        var headers = HTTPHeaders()
        headers.add(name: "content-type", value: contentType)
        headers.add(name: "content-length", value: "\(buffer.readableBytes)")
        let head = HTTPResponseHead(version: .http1_1, status: .ok, headers: headers)
        context.write(self.wrapOutboundOut(.head(head)), promise: nil)
        context.write(self.wrapOutboundOut(.body(.byteBuffer(buffer))), promise: nil)
        context.writeAndFlush(self.wrapOutboundOut(.end(nil)), promise: nil)
    }

    private func respondNotFound(context: ChannelHandlerContext) {
        var buffer = context.channel.allocator.buffer(capacity: 64)
        buffer.writeString("404 - Not Found")
        var headers = HTTPHeaders()
        headers.add(name: "content-length", value: "\(buffer.readableBytes)")
        headers.add(name: "content-type", value: "text/plain; charset=utf-8")
        let head = HTTPResponseHead(version: .http1_1, status: .notFound, headers: headers)
        context.write(self.wrapOutboundOut(.head(head)), promise: nil)
        context.write(self.wrapOutboundOut(.body(.byteBuffer(buffer))), promise: nil)
        context.writeAndFlush(self.wrapOutboundOut(.end(nil)), promise: nil)
    }

    private func loadResource(name: String) -> [UInt8]? {
        // Load from app bundle resources
        if let url = Bundle.main.url(forResource: name, withExtension: nil) {
            if let data = try? Data(contentsOf: url) { return [UInt8](data) }
        }

        // Fallback: look in file system relative to current working directory
        let fm = FileManager.default
        let cwd = fm.currentDirectoryPath
        let path = "\(cwd)/\(name)"
        if let data = try? Data(contentsOf: URL(fileURLWithPath: path)) {
            return [UInt8](data)
        }
        return nil
    }
}
