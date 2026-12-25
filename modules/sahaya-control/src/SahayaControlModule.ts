import { NativeModule, requireNativeModule } from 'expo';
import type { SahayaControl, SahayaControlEvents } from './SahayaControl.types';

declare class ControlModule extends NativeModule<SahayaControlEvents> {}
interface ControlModule extends SahayaControl {}

export default requireNativeModule<ControlModule>('SahayaControl');
