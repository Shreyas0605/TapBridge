import { NativeModule, requireNativeModule } from 'expo';
import type { TapBridgeControl, TapBridgeControlEvents } from './TapBridgeControl.types';

declare class ControlModule extends NativeModule<TapBridgeControlEvents> {}
interface ControlModule extends TapBridgeControl {}

export default requireNativeModule<ControlModule>('TapBridgeControl');
