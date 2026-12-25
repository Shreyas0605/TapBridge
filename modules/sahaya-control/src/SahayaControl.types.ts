import type { Stroke } from '../../../src/core/commands';

export interface SessionLabels {
  helping: string;
  stop: string;
  note: string;
}

export type SahayaControlEvents = {
  onTick: () => void;
  onStop: () => void;
  onScreen: () => void;
  onAccess: (e: { on: boolean }) => void;
};

/** Android has all of these. iPhone has only `speaker`. */
export interface SahayaControl {
  access(): boolean;
  model(): string;
  screen(): { w: number; h: number };
  openAccess(): void;
  openAppInfo(): void;
  begin(labels: SessionLabels): void;
  end(): void;
  gesture(strokes: Stroke[]): boolean;
  key(name: string): boolean;
  type(text: string): boolean;
  erase(): boolean;
  enter(): boolean;
  point(x: number, y: number): void;
  speaker(on: boolean): void;
}
