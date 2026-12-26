import ExpoModulesCore
import UIKit

public final class TextFocusModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TextFocus")

    /// Resigns the first responder at once. `blur()` of the `@expo/ui` fields only asks SwiftUI to do it at its
    /// next update: too late when the field is removed in the same turn of the main thread, and UIKit then aborts
    /// ("The first responder contained inside of a deleted section or item refused to resign").
    AsyncFunction("release") {
      _ = UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
    }.runOnQueue(.main)
  }
}
