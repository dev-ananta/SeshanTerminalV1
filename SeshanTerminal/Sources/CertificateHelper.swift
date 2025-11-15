import Foundation
import NIO
import NIOHTTP1
import NIOWebSocket
import NIOSSL

/// Helper to create self-signed certificate for local development
class CertificateHelper {
    static func getOrCreateCertificate() -> (certPath: String, keyPath: String)? {
        let fileManager = FileManager.default
        let appSupportDir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        let certDir = appSupportDir.appendingPathComponent("SeshanTerminal/Certs")
        
        do {
            try fileManager.createDirectory(at: certDir, withIntermediateDirectories: true)
        } catch {
            print("Failed to create cert directory: \(error)")
            return nil
        }
        
        let certPath = certDir.appendingPathComponent("localhost.crt").path
        let keyPath = certDir.appendingPathComponent("localhost.key").path
        
        // If certificates exist, return them
        if fileManager.fileExists(atPath: certPath) && fileManager.fileExists(atPath: keyPath) {
            return (certPath, keyPath)
        }
        
        // Generate self-signed certificate using openssl via Process
        let task = Process()
        task.executableURL = URL(fileURLWithPath: "/usr/bin/openssl")
        task.arguments = [
            "req", "-x509", "-newkey", "rsa:4096", "-keyout", keyPath,
            "-out", certPath, "-days", "365", "-nodes",
            "-subj", "/C=US/ST=State/L=City/O=SeshanTerminal/CN=localhost"
        ]
        
        do {
            try task.run()
            task.waitUntilExit()
            
            if task.terminationStatus == 0 {
                print("Generated self-signed certificate at \(certPath)")
                return (certPath, keyPath)
            }
        } catch {
            print("Failed to generate certificate: \(error)")
        }
        
        return nil
    }
}
