import qrcode from 'qrcode-generator';
import type { Info } from '../../src/core/commands';
import { Home } from '../../src/core/home';
import { Link, PairAsHome } from '../../src/core/pairing';
import type { Rtc } from '../../src/core/peer';
import { STUN } from '../../src/core/peer';
import { PUBLIC_RELAYS, Relay } from '../../src/core/relay';
import { Key, Lang, LANGS, text } from '../../src/ui/i18n';

declare const pc: any;
interface Saved {
  lang: Lang;
  name: string;
  helpers: Link[];
}

/** Words that only the PC needs. */
const PC = {
  welcome: { en: 'Control this PC from your phone', kn: 'ನಿಮ್ಮ ಫೋನ್‌ನಿಂದ ಈ ಕಂಪ್ಯೂಟರ್ ಬಳಸಿ', te: 'మీ ఫోన్‌తో ఈ కంప్యూటర్‌ను వాడండి', hi: 'अपने फ़ोन से यह कंप्यूटर चलाएँ' },
  scan: {
    en: 'On the phone, open TapBridge, choose “I help others”, press Add, and point it at this code.',
    kn: 'ಫೋನ್‌ನಲ್ಲಿ TapBridge ತೆರೆದು, “ನಾನು ಸಹಾಯ ಮಾಡುತ್ತೇನೆ” ಆರಿಸಿ, “ಸೇರಿಸಿ” ಒತ್ತಿ, ಈ ಕೋಡ್‌ಗೆ ತೋರಿಸಿ.',
    te: 'ఫోన్‌లో TapBridge తెరిచి, “నేను సహాయం చేస్తాను” ఎంచుకుని, “జోడించు” నొక్కి, ఈ కోడ్‌కు చూపించండి.',
    hi: 'फ़ोन पर TapBridge खोलें, “मैं मदद करता हूँ” चुनें, “जोड़ें” दबाएँ और इस कोड पर दिखाएँ।',
  },
  addPhone: { en: 'Add a phone', kn: 'ಫೋನ್ ಸೇರಿಸಿ', te: 'ఫోన్ జోడించండి', hi: 'फ़ोन जोड़ें' },
  phones: { en: 'Phones that can ask', kn: 'ಕೇಳಬಹುದಾದ ಫೋನ್‌ಗಳು', te: 'అడగగల ఫోన్లు', hi: 'जो फ़ोन पूछ सकते हैं' },
  readySub: {
    en: 'You can close this window. TapBridge stays by the clock and asks you when a phone wants to connect.',
    kn: 'ಈ ವಿಂಡೋ ಮುಚ್ಚಬಹುದು. ಫೋನ್ ಸಂಪರ್ಕಿಸಲು ಕೇಳಿದಾಗ TapBridge ನಿಮ್ಮನ್ನು ಕೇಳುತ್ತದೆ.',
    te: 'ఈ విండోను మూసివేయవచ్చు. ఫోన్ కనెక్ట్ కావాలన్నప్పుడు TapBridge మిమ్మల్ని అడుగుతుంది.',
    hi: 'आप यह विंडो बंद कर सकते हैं। फ़ोन के जुड़ने पर TapBridge आपसे पूछेगा।',
  },
  askTitle: { en: '{name} wants to use this PC', kn: '{name} ಈ ಕಂಪ್ಯೂಟರ್ ಬಳಸಲು ಕೇಳುತ್ತಿದ್ದಾರೆ', te: '{name} ఈ కంప్యూటర్ వాడాలనుకుంటున్నారు', hi: '{name} यह कंप्यूटर चलाना चाहते हैं' },
  always: { en: 'Always allow this phone', kn: 'ಈ ಫೋನ್‌ಗೆ ಯಾವಾಗಲೂ ಅನುಮತಿಸಿ', te: 'ఈ ఫోన్‌ను ఎప్పుడూ అనుమతించండి', hi: 'इस फ़ोन को हमेशा अनुमति दें' },
  alwaysSub: {
    en: 'It can then connect without anyone at the PC. Only turn this on for your own phone.',
    kn: 'ಆಗ ಕಂಪ್ಯೂಟರ್ ಬಳಿ ಯಾರೂ ಇಲ್ಲದಿದ್ದರೂ ಸಂಪರ್ಕಿಸಬಹುದು. ನಿಮ್ಮ ಸ್ವಂತ ಫೋನ್‌ಗೆ ಮಾತ್ರ ಆನ್ ಮಾಡಿ.',
    te: 'అప్పుడు కంప్యూటర్ వద్ద ఎవరూ లేకపోయినా కనెక్ట్ కావచ్చు. మీ సొంత ఫోన్‌కు మాత్రమే ఆన్ చేయండి.',
    hi: 'फिर कंप्यूटर के पास किसी के न होने पर भी यह जुड़ सकता है। इसे केवल अपने फ़ोन के लिए चालू करें।',
  },
  login: { en: 'Open when Windows starts', kn: 'Windows ಆರಂಭವಾದಾಗ ತೆರೆಯಿರಿ', te: 'Windows మొదలైనప్పుడు తెరవండి', hi: 'Windows शुरू होने पर खोलें' },
  added: { en: '{name} can now ask to use this PC', kn: '{name} ಈಗ ಈ ಕಂಪ್ಯೂಟರ್ ಬಳಸಲು ಕೇಳಬಹುದು', te: '{name} ఇప్పుడు ఈ కంప్యూటర్ వాడటానికి అడగవచ్చు', hi: '{name} अब यह कंप्यूटर चलाने के लिए पूछ सकते हैं' },
};

let saved: Saved;
let size = { w: 16, h: 9 };
let login = false;
let pairing: PairAsHome | null = null;
let added: Link | null = null;
let home: Home;
let relay: Relay;

const t = (k: Key, v?: Record<string, string>) => text(saved.lang, k, v);
const p = (k: keyof typeof PC, v: Record<string, string> = {}) => PC[k][saved.lang].replace(/\{(\w+)\}/g, (_, x) => v[x] ?? '');

const rtc: Rtc = {
  createPeer: (iceServers) => new RTCPeerConnection({ iceServers: iceServers as RTCIceServer[] }),
  async openMic() {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const track = s.getAudioTracks()[0];
      return { track, stop: () => track.stop() };
    } catch {
      return null;
    }
  },
};

function el(tag: string, props: Record<string, any> = {}, ...kids: (Node | string | null | false)[]): HTMLElement {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, String(v));
  }
  for (const kid of kids) if (kid !== null && kid !== false) e.append(kid);
  return e;
}
const button = (label: string, go: () => void, kind = '') => el('button', { class: kind, onclick: go }, label);
const words = (title: string, sub = '') => el('div', { class: 'say' }, el('h1', {}, title), sub ? el('p', {}, sub) : null);

function qr(value: string) {
  const q = qrcode(0, 'M');
  q.addData(value);
  q.make();
  const holder = el('div', { class: 'qr', role: 'img', 'aria-label': 'QR code' });
  holder.innerHTML = q.createSvgTag({ cellSize: 4, margin: 12, scalable: true });
  return holder;
}

function toggle(label: string, sub: string, on: boolean, set: (on: boolean) => void) {
  const box = el('input', { type: 'checkbox', role: 'switch', checked: on }) as HTMLInputElement;
  box.addEventListener('change', () => set(box.checked));
  return el('label', { class: 'toggle' }, el('span', {}, label, sub ? el('small', {}, sub) : null), box);
}

function store(change: Partial<Saved>) {
  saved = { ...saved, ...change };
  pc.save(saved);
  home.setLinks(saved.helpers);
  draw();
}

function startPairing() {
  added = null;
  pairing = new PairAsHome(relay, { name: saved.name, kind: 'windows', lang: saved.lang });
  pairing.onChange = draw;
  pairing.onPaired = (l) => {
    added = l;
    store({ helpers: [...saved.helpers, l] });
  };
  draw();
}
function stopPairing() {
  const old = pairing;
  pairing = null;
  added = null;
  if (old) setTimeout(() => old.close(), 15_000);
  draw();
}

function screenNow(): Node[] {
  const name = home.who?.name ?? '';
  if (home.state === 'asked') {
    return [words(p('askTitle', { name }), t('askSub')), el('footer', {}, button(t('allowBtn'), () => home.accept(), 'go'), button(t('notNow'), () => home.refuse()))];
  }
  // While someone is connected there is nothing here to change, only a way to stop.
  // Otherwise a visiting helper could switch on "always allow" for themselves.
  if (home.state !== 'idle') {
    const title = home.state === 'live' ? t('liveHome', { name }) : home.state === 'reconnecting' ? t('again') : t('joining');
    return [words(title, t('liveHomeSub')), el('footer', {}, button(t('stop'), () => home.end('home'), 'stop'))];
  }
  if (added) return [words(p('added', { name: added.name })), el('footer', {}, button(t('done'), stopPairing, 'go'))];
  if (pairing?.asking) {
    const who = pairing.asking;
    return [words(t('pairAsk', { name: who }), p('askTitle', { name: who })), el('footer', {}, button(t('yesAdd'), () => pairing?.accept(), 'go'), button(t('no'), () => pairing?.refuse()))];
  }
  const langs = el('div', { class: 'langs' }, ...LANGS.map((l) => button(l.label, () => {
    store({ lang: l.id });
    if (pairing) startPairing();
  }, l.id === saved.lang ? 'on' : '')));
  if (pairing) {
    return [
      langs,
      words(p('welcome'), p('scan')),
      qr(pairing.code),
      relay.online ? '' : el('p', { class: 'warn' }, t('connecting')),
      saved.helpers.length ? el('footer', {}, button(t('cancel'), stopPairing)) : '',
    ].filter(Boolean) as Node[];
  }
  return [
    langs,
    words(relay.online ? t('ready') : t('connecting'), p('readySub')),
    el('h2', {}, p('phones')),
    ...saved.helpers.map((l) => el('section', {},
      el('div', { class: 'row' }, el('strong', {}, l.name), button(t('remove'), () => store({ helpers: saved.helpers.filter((x) => x.key !== l.key) }))),
      toggle(p('always'), p('alwaysSub'), !!l.always, (on) => store({ helpers: saved.helpers.map((x) => (x.key === l.key ? { ...x, always: on } : x)) })),
    )),
    el('section', {}, toggle(p('login'), '', login, (on) => {
      login = on;
      pc.login(on);
    })),
    el('footer', {}, button(p('addPhone'), startPairing)),
  ];
}

let last = '';
function draw() {
  if (!home) return;
  const s = home.state;
  if (s === 'asked' && last !== 'asked' && !home.who?.always) pc.show();
  if (pairing?.asking && !added) pc.show();
  last = s;
  document.documentElement.lang = saved.lang;
  document.getElementById('app')!.replaceChildren(...screenNow());
}

async function main() {
  const got = await pc.load();
  size = got.screen;
  login = got.login;
  const c = String(got.locale).slice(0, 2);
  saved = got.saved ?? { lang: LANGS.some((l) => l.id === c) ? c : 'en', name: String(got.name).slice(0, 30), helpers: [] };

  const own = process.env.TAPBRIDGE_RELAYS;
  relay = new Relay((u) => new WebSocket(u, 'mqtt') as any, own ? own.split(',') : PUBLIC_RELAYS);
  const info = (): Info => ({ kind: 'windows', ...size, control: true });
  home = new Home(relay, {
    rtc,
    async capture() {
      // The banner goes up first, so the screen is never shared without it.
      pc.begin({ helping: t('liveHome', { name: home.who?.name ?? '' }), stop: t('stop') });
      try {
        const k = Math.min(1, 1920 / size.w);
        const stream = await new Promise<MediaStream>((ok, no) => {
          // Chromium wants a click before sharing a screen. With "always allow" the click
          // happened earlier, when the owner turned that on, so the main process vouches for it.
          (window as any).shareScreen = () =>
            navigator.mediaDevices
              .getDisplayMedia({
                audio: false,
                video: { cursor: 'never', frameRate: { max: 24 }, width: { max: Math.round(size.w * k) }, height: { max: Math.round(size.h * k) } } as MediaTrackConstraints,
              })
              .then(ok, no);
          pc.share();
        });
        const track = stream.getVideoTracks()[0];
        track.contentHint = 'detail';
        return { track, stream, stop: () => track.stop(), onEnded: (f) => track.addEventListener('ended', f) };
      } catch (e) {
        pc.finish();
        throw e;
      }
    },
    info,
    run: (cmd) => pc.run(cmd),
    begin: () => pc.hide(),
    finish: () => pc.finish(),
    voice: () => {},
  });
  home.servers = STUN;
  home.onChange = draw;
  relay.onStatus = (on) => {
    if (on) home.announce();
    draw();
  };
  pc.onStop(() => home.end('home'));
  pc.onScreen((s: any) => {
    size = s;
    home.sendInfo();
  });
  setInterval(() => (relay.tick(), home.tick()), 1000);
  home.setLinks(saved.helpers);
  relay.start();
  if (!saved.helpers.length) startPairing();
  else draw();
}
main();
