// LocalServer.swift
// Requires SwiftNIO packages: NIO, NIOHTTP1, NIOWebSocket

import Foundation
import NIO
import NIOHTTP1
import NIOWebSocket

final class LocalServer {

    private var group: MultiThreadedEventLoopGroup?
    private var channel: Channel?
    private let port: Int
    private let host: String

    init(host: String = "127.0.0.1", port: Int = 8080) {
        self.host = host
        self.port = port
    }

    func start() throws {
        // if already running, ignore
        if group != nil { return }

        group = MultiThreadedEventLoopGroup(numberOfThreads: System.coreCount)
        guard let group = group else { return }

        let httpHandler = HTTPHandler()

        let bootstrap = ServerBootstrap(group: group)
            // Backlog, reuseaddr
            .serverChannelOption(ChannelOptions.backlog, value: 256)
            .serverChannelOption(ChannelOptions.socketOption(.so_reuseaddr), value: 1)
            // Child channels
            .childChannelInitializer { channel in
                return channel.pipeline.configureHTTPServerPipeline().flatMap {
                    channel.pipeline.addHandler(httpHandler)
                }
            }
            .childChannelOption(ChannelOptions.socketOption(.so_reuseaddr), value: 1)
            .childChannelOption(ChannelOptions.maxMessagesPerRead, value: 16)

        let channelFuture = bootstrap.bind(host: host, port: port)
        channel = try channelFuture.wait()
        print("SeshanTerminal local web server started at http://\(host):\(port)")
    }

    func stop() {
        if let ch = channel {
            try? ch.close().wait()
            channel = nil
        }
        if let g = group {
            try? g.syncShutdownGracefully()
            group = nil
        }
    }
}
