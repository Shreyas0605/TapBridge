export interface IceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

/** Only used to find a direct route between the phones. They never see the screen. */
export const STUN: IceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

/** The parts of WebRTC we use, so the same code runs on phones, in Electron and in tests. */
export interface Rtc {
  createPeer(servers: IceServer[]): any;
  /** Opens the microphone, or returns null when that is not allowed. */
  openMic(): Promise<{ track: any; stop: () => void } | null>;
}

export const GATHER_MS = 2_500;

/**
 * True once the description holds the routes that were found. The state alone is not
 * enough: right after a reconnect begins it can still say "complete" from last time.
 */
export const gathered = (pc: any) =>
  pc?.iceGatheringState === 'complete' && /^a=candidate:/m.test(pc.localDescription?.sdp ?? '');

export const isUp = (pc: any) => pc?.connectionState === 'connected';

/** Turns the microphone on or off without renegotiating. */
export class Voice {
  on = false;
  private mic: { track: any; stop: () => void } | null = null;
  private busy = false;
  constructor(
    private rtc: Rtc,
    private sender: () => any
  ) {}

  async set(on: boolean): Promise<boolean> {
    if (this.busy || on === this.on) return this.on;
    this.busy = true;
    try {
      if (on) {
        this.mic = await this.rtc.openMic();
        const s = this.sender();
        if (this.mic && s) {
          await s.replaceTrack(this.mic.track);
          this.on = true;
        } else this.off();
      } else {
        await this.sender()?.replaceTrack(null);
        this.off();
      }
    } catch {
      this.off();
    } finally {
      this.busy = false;
    }
    return this.on;
  }

  off() {
    this.on = false;
    this.mic?.stop();
    this.mic = null;
  }
}
