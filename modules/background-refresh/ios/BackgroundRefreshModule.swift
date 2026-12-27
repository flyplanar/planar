import BackgroundTasks
import ExpoModulesCore

/// expo-background-task only asks for long "processing" runs, which iOS mostly grants at night. The day of a
/// flight needs the other kind: a refresh of about 30 seconds, granted several times a day. It runs the same
/// JavaScript task, which asks `isRefresh` to know that it must be brief.
enum BackgroundRefresh {
  static let identifier = "fr.metrixmedia.planar.refresh"
  static var running = false

  static func schedule(at date: Date) throws {
    let request = BGAppRefreshTaskRequest(identifier: identifier)
    request.earliestBeginDate = date
    try BGTaskScheduler.shared.submit(request)
  }

  static func run(_ task: BGTask) {
    var finished = false
    let finish = { (success: Bool) in
      DispatchQueue.main.async {
        guard !finished else { return }
        finished = true
        running = false
        task.setTaskCompleted(success: success)
      }
    }
    task.expirationHandler = { finish(false) }
    DispatchQueue.main.async {
      guard let service = PlanarTaskService.shared() else { return finish(false) }
      running = true
      service.runTasks(with: EXTaskLaunchReasonBackgroundTask, userInfo: nil) { _ in finish(true) }
    }
  }
}

public final class BackgroundRefreshAppDelegateSubscriber: ExpoAppDelegateSubscriber {
  public func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    // Registering an identifier missing from the Info.plist would abort the app.
    let permitted = Bundle.main.object(forInfoDictionaryKey: "BGTaskSchedulerPermittedIdentifiers") as? [String] ?? []
    if permitted.contains(BackgroundRefresh.identifier) {
      BGTaskScheduler.shared.register(forTaskWithIdentifier: BackgroundRefresh.identifier, using: nil, launchHandler: BackgroundRefresh.run)
    }
    return true
  }
}

public final class BackgroundRefreshModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BackgroundRefresh")

    /// Whether the background run in progress is a brief one.
    Function("isRefresh") { BackgroundRefresh.running }

    /// Not before `at` (ms); the system decides when. Replaces the previous request.
    AsyncFunction("schedule") { (at: Double) in
      try BackgroundRefresh.schedule(at: Date(timeIntervalSince1970: at / 1000))
    }

    AsyncFunction("cancel") {
      BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: BackgroundRefresh.identifier)
    }
  }
}
