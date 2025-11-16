// LocalServer.swift
// Requires SwiftNIO packages: NIO, NIOHTTP1, NIOWebSocket, NIOSSL

import Foundation
import NIO
import NIOHTTP1
import NIOWebSocket
@preconcurrency import NIOSSL

final class LocalServer {

    private var group: MultiThreadedEventLoopGroup?
    private var channel: Channel?
    private let port: Int
    private let host: String
    private let useHTTPS: Bool

    init(host: String = "127.0.0.1", port: Int = 8080, useHTTPS: Bool = true) {
        self.host = host
        self.port = port
        self.useHTTPS = useHTTPS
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
                if self.useHTTPS {
                    // Add TLS handler for HTTPS
                    guard let (certPath, keyPath) = CertificateHelper.getOrCreateCertificate() else {
                        return channel.eventLoop.makeFailedFuture(NSError(domain: "CertError", code: -1))
                    }
                    
                    do {
                        let serverPrivateKey = try NIOSSLPrivateKey(file: keyPath, format: .pem)
                        let sslContext = try NIOSSLContext(configuration: .makeServerConfiguration(
                            certificateChain: try NIOSSLCertificate.fromPEMFile(certPath).map { .certificate($0) },
                            privateKey: .privateKey(serverPrivateKey)
                        ))
                        // Add SSL handler synchronously to avoid Sendable requirements in Swift 6
                        do {
                            try channel.pipeline.syncOperations.addHandler(NIOSSLServerHandler(context: sslContext))
                            try channel.pipeline.syncOperations.configureHTTPServerPipeline()
                        } catch {
                            return channel.eventLoop.makeFailedFuture(error)
                        }
                        // Continue asynchronously with remaining handler additions
                        return channel.pipeline.addHandler(httpHandler)
                    } catch {
                        print("TLS setup failed: \(error)")
                        return channel.eventLoop.makeFailedFuture(error)
                    }
                } else {
                    // Plain HTTP
                    return channel.pipeline.configureHTTPServerPipeline().flatMap {
                        channel.pipeline.addHandler(httpHandler)
                    }
                }
            }
            .childChannelOption(ChannelOptions.socketOption(.so_reuseaddr), value: 1)
            .childChannelOption(ChannelOptions.maxMessagesPerRead, value: 16)

        let channelFuture = bootstrap.bind(host: host, port: port)
        channel = try channelFuture.wait()
        let protocol_str = useHTTPS ? "https" : "http"
        print("SeshanTerminal local web server started at \(protocol_str)://\(host):\(port)")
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

