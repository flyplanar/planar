import CryptoKit
import ExpoModulesCore
import Foundation
import Security

struct PinnedRequest: Record {
  @Field var url: String = ""
  @Field var method: String = "GET"
  @Field var headers: [String: String] = [:]
  @Field var body: String?
  @Field var timeoutMs: Double = 15_000
  /// SHA-256 of the only certificate accepted besides those the system trusts, in lowercase hexadecimal.
  @Field var fingerprint: String = ""
}

public final class InstanceTrustModule: Module {
  private let connections = PinnedConnections()

  public func definition() -> ModuleDefinition {
    Name("InstanceTrust")

    /// Reads the certificate of a server without sending it anything. Null when there is none to read.
    AsyncFunction("inspect") { (url: String, timeoutMs: Double) async -> [String: Any]? in
      guard let target = URL(string: url), target.scheme == "https" else { return nil }
      let inspector = CertificateInspector()
      let configuration = URLSessionConfiguration.ephemeral
      configuration.timeoutIntervalForRequest = timeoutMs / 1000
      let session = URLSession(configuration: configuration, delegate: inspector, delegateQueue: nil)
      defer { session.invalidateAndCancel() }
      _ = try? await session.data(for: URLRequest(url: target))
      return inspector.certificate
    }

    AsyncFunction("request") { [connections] (request: PinnedRequest) async throws -> [String: Any] in
      guard let target = URL(string: request.url), target.scheme == "https", !request.fingerprint.isEmpty else {
        throw InvalidRequestException()
      }
      var urlRequest = URLRequest(url: target)
      urlRequest.httpMethod = request.method
      urlRequest.timeoutInterval = request.timeoutMs / 1000
      urlRequest.httpBody = request.body?.data(using: .utf8)
      for (name, value) in request.headers { urlRequest.setValue(value, forHTTPHeaderField: name) }

      let session = connections.session(host: target.host ?? "", fingerprint: request.fingerprint)
      let (data, response) = try await session.data(for: urlRequest)
      guard let http = response as? HTTPURLResponse else { throw InvalidRequestException() }
      var headers: [String: String] = [:]
      for (name, value) in http.allHeaderFields { headers["\(name)"] = "\(value)" }
      return ["status": http.statusCode, "headers": headers, "body": String(decoding: data, as: UTF8.self)]
    }
  }
}

final class InvalidRequestException: Exception, @unchecked Sendable {
  override var reason: String { "The request to the instance is not valid" }
}

/// Keeps the connection open between requests to the same instance. Nothing is written on disk.
private final class PinnedConnections: @unchecked Sendable {
  private let lock = NSLock()
  private var key = ""
  private var current: URLSession?

  func session(host: String, fingerprint: String) -> URLSession {
    lock.lock()
    defer { lock.unlock() }
    let wanted = "\(host) \(fingerprint)"
    if let current, key == wanted { return current }
    current?.finishTasksAndInvalidate()
    let delegate = PinnedCertificate(host: host, fingerprint: fingerprint)
    let session = URLSession(configuration: .ephemeral, delegate: delegate, delegateQueue: nil)
    key = wanted
    current = session
    return session
  }
}

private func leafCertificate(_ trust: SecTrust) -> SecCertificate? {
  (SecTrustCopyCertificateChain(trust) as? [SecCertificate])?.first
}

private func fingerprint(_ certificate: SecCertificate) -> String {
  SHA256.hash(data: SecCertificateCopyData(certificate) as Data).map { String(format: "%02x", $0) }.joined()
}

/// Notes what the server presents, then stops before any request is sent.
private final class CertificateInspector: NSObject, URLSessionDelegate, @unchecked Sendable {
  private let lock = NSLock()
  private var found: [String: Any]?

  var certificate: [String: Any]? {
    lock.lock()
    defer { lock.unlock() }
    return found
  }

  func urlSession(
    _ session: URLSession,
    didReceive challenge: URLAuthenticationChallenge,
    completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void
  ) {
    guard challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust,
      let trust = challenge.protectionSpace.serverTrust,
      let certificate = leafCertificate(trust)
    else {
      completionHandler(.cancelAuthenticationChallenge, nil)
      return
    }
    var error: CFError?
    let trusted = SecTrustEvaluateWithError(trust, &error)
    var problem = "unknown-authority"
    if let error {
      switch CFErrorGetCode(error) {
      case Int(errSecCertificateExpired): problem = "expired"
      case Int(errSecHostNameMismatch): problem = "other-address"
      default: break
      }
    }
    lock.lock()
    found = [
      "trusted": trusted,
      "problem": problem,
      "fingerprint": fingerprint(certificate),
      "name": SecCertificateCopySubjectSummary(certificate) as String? ?? "",
    ]
    lock.unlock()
    completionHandler(.cancelAuthenticationChallenge, nil)
  }
}

/// Accepts the one certificate the user approved, for the one host it was approved for.
private final class PinnedCertificate: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
  private let host: String
  private let accepted: String

  init(host: String, fingerprint: String) {
    self.host = host
    self.accepted = fingerprint
  }

  func urlSession(
    _ session: URLSession,
    didReceive challenge: URLAuthenticationChallenge,
    completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void
  ) {
    let space = challenge.protectionSpace
    guard space.authenticationMethod == NSURLAuthenticationMethodServerTrust, space.host == host,
      let trust = space.serverTrust, let certificate = leafCertificate(trust), fingerprint(certificate) == accepted
    else {
      // A certificate the system trusts still works, so the owner can move to a real one.
      completionHandler(.performDefaultHandling, nil)
      return
    }
    completionHandler(.useCredential, URLCredential(trust: trust))
  }

  /// The token must not follow a redirection somewhere else.
  func urlSession(
    _ session: URLSession,
    task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse,
    newRequest request: URLRequest,
    completionHandler: @escaping (URLRequest?) -> Void
  ) {
    completionHandler(nil)
  }
}
