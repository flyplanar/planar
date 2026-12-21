import CoreMotion
import ExpoModulesCore
import UIKit

public final class PlanarSensorsModule: Module {
  private let altimeter = CMAltimeter()
  private let operationQueue = OperationQueue()
  private var isObservingPressure = false

  public func definition() -> ModuleDefinition {
    Name("PlanarSensors")
    Events("pressureDidUpdate", "absoluteAltitudeDidUpdate")

    AsyncFunction("isPressureAvailableAsync") {
      CMAltimeter.isRelativeAltitudeAvailable()
    }

    AsyncFunction("isAbsoluteAltitudeAvailableAsync") {
      if #available(iOS 15.0, *) {
        return CMAltimeter.isAbsoluteAltitudeAvailable()
      }
      return false
    }

    AsyncFunction("getBatterySnapshotAsync") {
      UIDevice.current.isBatteryMonitoringEnabled = true
      let level = UIDevice.current.batteryLevel
      let charging = UIDevice.current.batteryState == .charging || UIDevice.current.batteryState == .full
      return ["level": Double(level), "charging": charging] as [String: Any]
    }

    OnStartObserving("pressureDidUpdate") {
      guard !self.isObservingPressure, CMAltimeter.isRelativeAltitudeAvailable() else { return }
      self.isObservingPressure = true
      self.altimeter.startRelativeAltitudeUpdates(to: self.operationQueue) { [weak self] data, _ in
        guard let data else { return }
        self?.sendEvent("pressureDidUpdate", [
          "pressureHpa": data.pressure.doubleValue * 10.0,
          "relativeAltitudeM": data.relativeAltitude.doubleValue
        ])
      }
    }

    OnStopObserving("pressureDidUpdate") {
      self.stopPressureUpdates()
    }

    OnStartObserving("absoluteAltitudeDidUpdate") {
      guard #available(iOS 15.0, *), CMAltimeter.isAbsoluteAltitudeAvailable() else { return }
      self.altimeter.startAbsoluteAltitudeUpdates(to: self.operationQueue) { [weak self] data, _ in
        guard let data else { return }
        self?.sendEvent("absoluteAltitudeDidUpdate", [
          "altitudeM": data.altitude,
          "accuracyM": data.accuracy,
          "precisionM": data.precision
        ])
      }
    }

    OnStopObserving("absoluteAltitudeDidUpdate") {
      if #available(iOS 15.0, *) {
        self.altimeter.stopAbsoluteAltitudeUpdates()
      }
    }

    OnDestroy {
      self.stopPressureUpdates()
      if #available(iOS 15.0, *) {
        self.altimeter.stopAbsoluteAltitudeUpdates()
      }
    }
  }

  private func stopPressureUpdates() {
    guard isObservingPressure else { return }
    isObservingPressure = false
    altimeter.stopRelativeAltitudeUpdates()
  }
}
