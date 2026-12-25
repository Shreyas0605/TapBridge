import { NativeModule, registerWebModule } from 'expo';
import type { TapBridgeControl, TapBridgeControlEvents } from './TapBridgeControl.types';

/** Stand-in used only to look at the screens in a browser during development. */
class Preview extends NativeModule<TapBridgeControlEvents> implements TapBridgeControl {
  on = false;
  access() { return this.on; }
  model() { return 'Preview'; }
  screen() { return { w: 1080, h: 2400 }; }
  openAccess() { this.on = true; this.emit('onAccess', { on: true }); }
  openAppInfo() {}
  begin() {}
  end() {}
  gesture() { return true; }
  key() { return true; }
  type() { return true; }
  erase() { return true; }
  enter() { return true; }
  point() {}
  speaker() {}
}

export default registerWebModule(Preview, 'TapBridgeControl');
