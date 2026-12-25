import AVFoundation
import ExpoModulesCore

/// iPhones can only be helpers: Apple gives apps no way to tap for someone else.
/// This only sends the helper's voice call to the loudspeaker.
public class TapBridgeControlModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TapBridgeControl")

    Events("onTick", "onStop", "onScreen", "onAccess")

    Function("speaker") { (on: Bool) in
      let session = AVAudioSession.sharedInstance()
      let worn = session.currentRoute.outputs.contains {
        [.headphones, .bluetoothHFP, .bluetoothLE, .bluetoothA2DP, .usbAudio].contains($0.portType)
      }
      if on && !worn {
        try? session.overrideOutputAudioPort(.speaker)
      } else {
        try? session.overrideOutputAudioPort(.none)
      }
    }
  }
}
