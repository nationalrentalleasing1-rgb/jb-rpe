import SwiftUI
import UIKit
import Foundation

struct ContentView: View {
    @State private var server = "https://jb-rpe.onrender.com"
    @State private var deviceName = UIDevice.current.name
    @State private var enrollmentToken = ""
    @State private var status = "Not enrolled"
    private let store = KeychainStore()

    var body: some View {
        NavigationStack {
            Form {
                Section("Server") {
                    TextField("HTTPS server URL", text: $server).textInputAutocapitalization(.never).keyboardType(.URL)
                    TextField("Device name", text: $deviceName)
                }
                Section("Pairing") {
                    SecureField("Enrollment token", text: $enrollmentToken)
                    Button("Enroll this device") { Task { await enroll() } }
                    Button("Send heartbeat") { Task { await heartbeat() } }
                }
                Section("Connection") { Text(status).textSelection(.enabled) }
                Section("Privacy") {
                    Text("This companion sends basic device metadata only. It does not read SMS, contacts, call history, microphone, or camera. iOS background execution is limited; open the app to send a heartbeat.")
                        .font(.footnote)
                }
            }
            .navigationTitle("JB RPE Companion")
        }
    }

    private func api(_ path: String, token: String, body: [String: Any]) async throws -> [String: Any] {
        guard let base = URL(string: server.trimmingCharacters(in: .whitespacesAndNewlines).trimmingCharacters(in: CharacterSet(charactersIn: "/"))),
              base.scheme == "https", let url = URL(string: path, relativeTo: base) else {
            throw NSError(domain: "JBRPE", code: 1, userInfo: [NSLocalizedDescriptionKey: "A valid HTTPS server URL is required."])
        }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        guard (200...299).contains(http.statusCode) else {
            throw NSError(domain: "JBRPE", code: http.statusCode, userInfo: [NSLocalizedDescriptionKey: json["error"] as? String ?? "HTTP \(http.statusCode)"])
        }
        return json
    }

    @MainActor private func enroll() async {
        do {
            let response = try await api("/api/agents/enroll", token: enrollmentToken, body: [
                "name": deviceName, "platform": "ios", "arch": "apple", "agentVersion": "1.0.0"
            ])
            guard let id = response["agentId"] as? String, let token = response["agentToken"] as? String else {
                throw URLError(.cannotParseResponse)
            }
            try store.save(id: id, token: token)
            enrollmentToken = ""
            status = "Enrolled. Device credential stored in iOS Keychain."
        } catch { status = "Enrollment failed: \(error.localizedDescription)" }
    }

    @MainActor private func heartbeat() async {
        do {
            guard let id = try store.read("device_id"), let token = try store.read("device_token") else {
                status = "Enroll this device first."; return
            }
            let metrics: [String: Any] = [
                "hostname": UIDevice.current.name,
                "platform": "iOS \(UIDevice.current.systemVersion)",
                "arch": "apple",
                "uptimeSeconds": Int(ProcessInfo.processInfo.systemUptime),
                "totalMemoryBytes": ProcessInfo.processInfo.physicalMemory,
                "freeMemoryBytes": 0
            ]
            _ = try await api("/api/agents/heartbeat", token: token, body: ["agentId": id, "metrics": metrics])
            status = "Connected. Last heartbeat accepted by JB RPE."
        } catch { status = "Heartbeat failed: \(error.localizedDescription)" }
    }
}
