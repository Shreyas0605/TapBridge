import React, { useEffect, useRef } from 'react';
import type { Capture } from '../core/home';
import type { Rtc } from '../core/peer';

/** Browser stand-in, used to try the screens during development. */
export const Video = ({ stream, style }: any) => {
  const ref = useRef<any>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  return React.createElement('video', { ref, autoPlay: true, muted: true, playsInline: true, style: { width: '100%', height: '100%', objectFit: 'fill', ...style } });
};
export const videoSource = (stream: any) => ({ stream });

export const rtc: Rtc = {
  createPeer: (iceServers) => new RTCPeerConnection({ iceServers }),
  openMic: async () => null,
};

export async function captureScreen(): Promise<Capture> {
  const c = document.createElement('canvas');
  c.width = 540;
  c.height = 1200;
  const g = c.getContext('2d')!;
  const draw = () => {
    g.fillStyle = '#dfe7ef';
    g.fillRect(0, 0, 540, 1200);
    g.fillStyle = '#223';
    g.font = '40px sans-serif';
    g.fillText('Their screen ' + new Date().toLocaleTimeString(), 40, 120);
    for (let i = 0; i < 12; i++) {
      g.fillStyle = `hsl(${i * 30} 60% 55%)`;
      g.fillRect(50 + (i % 4) * 115, 700 + Math.floor(i / 4) * 130, 90, 90);
    }
  };
  draw();
  const t = setInterval(draw, 200);
  const stream = c.captureStream(10);
  return { track: stream.getVideoTracks()[0], stream, stop: () => clearInterval(t), onEnded: () => {} };
}
