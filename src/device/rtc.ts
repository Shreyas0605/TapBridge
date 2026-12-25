import { mediaDevices, MediaStream, RTCPeerConnection, RTCView } from 'react-native-webrtc';
import type { Capture } from '../core/home';
import type { Rtc } from '../core/peer';

export const Video = RTCView;
export const videoSource = (stream: any) => ({ streamURL: (stream as MediaStream).toURL() });

export const rtc: Rtc = {
  createPeer: (iceServers) => new RTCPeerConnection({ iceServers: iceServers as any }),
  async openMic() {
    try {
      const s = (await mediaDevices.getUserMedia({ audio: true, video: false })) as MediaStream;
      const track = s.getAudioTracks()[0];
      return {
        track,
        stop: () => {
          track.stop();
          track.release();
          s.release();
        },
      };
    } catch {
      return null;
    }
  },
};

/** Android shows its own question here. The whole screen is shared, scaled so text stays sharp. */
export async function captureScreen(longSide: number): Promise<Capture> {
  const stream = (await mediaDevices.getDisplayMedia({
    android: { createConfigForDefaultDisplay: true, resolutionScale: Math.min(1, 1440 / longSide) },
  })) as MediaStream;
  const track = stream.getVideoTracks()[0];
  return {
    track,
    stream,
    stop: () => {
      track.stop();
      track.release();
      stream.release();
    },
    onEnded: (fn) => track.addEventListener('ended', fn),
  };
}
