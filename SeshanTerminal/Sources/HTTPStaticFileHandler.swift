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
        guard requestHead != nil else {
            respondNotFound(context: context)
            return
        }

        // Serve index.html for all requests
        if let file = loadResource(name: "Web/index.html") {
            var buffer = context.channel.allocator.buffer(capacity: file.count)
            buffer.writeBytes(file)
            var headers = HTTPHeaders()
            headers.add(name: "content-type", value: "text/html; charset=utf-8")
            headers.add(name: "content-length", value: "\(buffer.readableBytes)")
            let head = HTTPResponseHead(version: .http1_1, status: .ok, headers: headers)
            context.write(self.wrapOutboundOut(.head(head)), promise: nil)
            context.write(self.wrapOutboundOut(.body(.byteBuffer(buffer))), promise: nil)
            context.writeAndFlush(self.wrapOutboundOut(.end(nil)), promise: nil)
        } else {
            respondNotFound(context: context)
        }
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
