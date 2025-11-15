// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "SeshanTerminal",
    platforms: [
        .macOS(.v13)
    ],
    products: [
        .executable(name: "SeshanTerminal", targets: ["SeshanTerminal"]),
        .library(name: "PtyBridge", targets: ["PtyBridge"])
    ],
    dependencies: [
        .package(url: "https://github.com/apple/swift-nio.git", from: "2.63.0"),
        .package(url: "https://github.com/apple/swift-nio-ssl.git", from: "2.26.0")
    ],
    targets: [
        .target(
            name: "PtyBridge",
            path: "SeshanTerminal/Sources/PtyBridge",
            publicHeadersPath: "include"
        ),
        .executableTarget(
            name: "SeshanTerminal",
            dependencies: [
                "PtyBridge",
                .product(name: "NIO", package: "swift-nio"),
                .product(name: "NIOHTTP1", package: "swift-nio"),
                .product(name: "NIOWebSocket", package: "swift-nio"),
                .product(name: "NIOSSL", package: "swift-nio-ssl")
            ],
            path: "SeshanTerminal/Sources",
            exclude: ["PtyBridge"],
            resources: [
                .copy("../Web")
            ]
        )
    ]
)
