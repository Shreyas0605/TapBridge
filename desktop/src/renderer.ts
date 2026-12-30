import jsQR from 'jsqr';
import qrcode from 'qrcode-generator';
import type { Command, Info, KeyCode, MouseButton, PcKey, PhoneKey } from '../../src/core/commands';
import { HelperSession, Presence } from '../../src/core/helper';
import { Home } from '../../src/core/home';
import { Link, PairAsHelper, PairAsHome, readCode } from '../../src/core/pairing';
import type { IceServer, Rtc } from '../../src/core/peer';
import { STUN } from '../../src/core/peer';
import { PUBLIC_RELAYS, Relay } from '../../src/core/relay';
import { PhoneTouch } from '../../src/core/touch';
import { LiveTextDiff } from '../../src/core/typing';
import { Key, Lang, LANGS, text } from '../../src/ui/i18n';
import { codeToKeyCommand, keyToAndroidCommand, keyToPcCommand, mouseButtonFromDom, toNorm, videoRect, wheelToPc, wheelToPhone } from './remote-input';

declare const pc: {
  load(): Promise<{ saved: Partial<Saved> | null; name: string; locale: string; screen: { w: number; h: number }; login: boolean }>;
  save(v: Saved): void;
  run(c: Command): void;
  begin(labels: { helping: string; stop: string }): void;
  share(): void;
  finish(): void;
  show(): void;
  hide(): void;
  login(on: boolean): void;
  copy(text: string): void;
  paste(): Promise<string>;
  openLink(url: string): void;
  resize(mode: 'home' | 'android' | 'windows'): void;
  setCapture(on: boolean): Promise<boolean>;
  setFullscreen(on: boolean): void;
  stop(): void;
  onStop(f: () => void): void;
  onScreen(f: (s: { w: number; h: number }) => void): void;
  onLabels(f: (l: unknown) => void): void;
  onRemoteKey(f: (code: string, down: boolean) => void): void;
  onCaptureEscape(f: () => void): void;
  onBlurRelease(f: () => void): void;
  onFullscreen(f: (on: boolean) => void): void;
};

interface Turn {
  url: string;
  user: string;
  pass: string;
}

interface Saved {
  lang: Lang;
  name: string;
  /** Devices allowed to control this PC. */
  helpers: Link[];
  /** Phones and PCs this laptop can control. */
  people: Link[];
  turn: Turn | null;
}

const LINK_PAGE = 'https://shreyas0605.github.io/TapBridge/';

/** Words that only the desktop app needs. */
const PC = {
  tabControl: { en: 'Control a device', kn: 'ಸಾಧನ ನಿಯಂತ್ರಿಸಿ', te: 'పరికరాన్ని నియంత్రించండి', hi: 'डिवाइस चलाएँ' },
  tabShare: { en: 'Share this PC', kn: 'ಈ ಕಂಪ್ಯೂಟರ್ ಹಂಚಿ', te: 'ఈ కంప్యూటర్ పంచుకోండి', hi: 'यह कंप्यूटर शेयर करें' },
  welcome: { en: 'Share this PC', kn: 'ಈ ಕಂಪ್ಯೂಟರ್ ಹಂಚಿಕೊಳ್ಳಿ', te: 'ఈ కంప్యూటర్‌ను పంచుకోండి', hi: 'यह कंप्यूटर शेयर करें' },
  scan: {
    en: 'Scan this code with TapBridge on a phone or laptop, or copy the code below and paste it there.',
    kn: 'ಫೋನ್ ಅಥವಾ ಲ್ಯಾಪ್‌ಟಾಪ್‌ನಲ್ಲಿ TapBridge ಇಂದ ಈ ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ, ಅಥವಾ ಕೆಳಗಿನ ಕೋಡ್ ಕಾಪಿ ಮಾಡಿ ಅಲ್ಲಿ ಪೇಸ್ಟ್ ಮಾಡಿ.',
    te: 'ఫోన్ లేదా ల్యాప్‌టాప్‌లో TapBridge తో ఈ కోడ్‌ను స్కాన్ చేయండి, లేదా కింది కోడ్‌ను కాపీ చేసి అక్కడ పేస్ట్ చేయండి.',
    hi: 'फ़ोन या लैपटॉप पर TapBridge से यह कोड स्कैन करें, या नीचे का कोड कॉपी करके वहाँ पेस्ट करें।',
  },
  copyCode: { en: 'Copy code', kn: 'ಕೋಡ್ ಕಾಪಿ ಮಾಡಿ', te: 'కోడ్ కాపీ చేయండి', hi: 'कोड कॉपी करें' },
  copied: { en: 'Copied!', kn: 'ಕಾಪಿ ಆಯಿತು!', te: 'కాపీ అయింది!', hi: 'कॉपी हो गया!' },
  addDevice: { en: 'Add a device', kn: 'ಸಾಧನ ಸೇರಿಸಿ', te: 'పరికరాన్ని జోడించండి', hi: 'डिवाइस जोड़ें' },
  addController: { en: 'Allow a phone or laptop', kn: 'ಫೋನ್ ಅಥವಾ ಲ್ಯಾಪ್‌ಟಾಪ್ ಸೇರಿಸಿ', te: 'ఫోన్ లేదా ల్యాప్‌టాప్ జోడించండి', hi: 'फ़ोन या लैपटॉप जोड़ें' },
  controllers: { en: 'Devices that can ask', kn: 'ಕೇಳಬಹುದಾದ ಸಾಧನಗಳು', te: 'అడగగల పరికరాలు', hi: 'जो डिवाइस पूछ सकते हैं' },
  emptyControl: { en: 'No devices added yet', kn: 'ಇನ್ನೂ ಯಾವುದೇ ಸಾಧನ ಸೇರಿಸಿಲ್ಲ', te: 'ఇంకా ఏ పరికరం జోడించలేదు', hi: 'अभी कोई डिवाइस नहीं जुड़ा है' },
  emptyControlSub: {
    en: 'Open TapBridge on their Android phone or Windows laptop, then paste its code or scan the QR code with your camera.',
    kn: 'ಅವರ Android ಫೋನ್ ಅಥವಾ Windows ಲ್ಯಾಪ್‌ಟಾಪ್‌ನಲ್ಲಿ TapBridge ತೆರೆಯಿರಿ, ನಂತರ ಕೋಡ್ ಪೇಸ್ಟ್ ಮಾಡಿ ಅಥವಾ ಕ್ಯಾಮೆರಾದಿಂದ QR ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ.',
    te: 'వారి Android ఫోన్ లేదా Windows ల్యాప్‌టాప్‌లో TapBridge తెరిచి, కోడ్ పేస్ట్ చేయండి లేదా కెమెరాతో QR కోడ్ స్కాన్ చేయండి.',
    hi: 'उनके Android फ़ोन या Windows लैपटॉप पर TapBridge खोलें, फिर कोड पेस्ट करें या कैमरे से QR कोड स्कैन करें।',
  },
  addTitle: { en: 'Add a phone or laptop', kn: 'ಫೋನ್ ಅಥವಾ ಲ್ಯಾಪ್‌ಟಾಪ್ ಸೇರಿಸಿ', te: 'ఫోన్ లేదా ల్యాప్‌టాప్ జోడించండి', hi: 'फ़ोन या लैपटॉप जोड़ें' },
  addSub: {
    en: 'Paste the TapBridge code shown on their screen, or scan its QR code with your webcam.',
    kn: 'ಅವರ ಪರದೆಯಲ್ಲಿ ಕಾಣುವ TapBridge ಕೋಡ್ ಪೇಸ್ಟ್ ಮಾಡಿ, ಅಥವಾ ವೆಬ್‌ಕ್ಯಾಮ್‌ನಿಂದ QR ಕೋಡ್ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ.',
    te: 'వారి స్క్రీన్‌పై కనిపించే TapBridge కోడ్‌ను పేస్ట్ చేయండి, లేదా వెబ్‌క్యామ్‌తో QR కోడ్ స్కాన్ చేయండి.',
    hi: 'उनकी स्क्रीन पर दिखने वाला TapBridge कोड पेस्ट करें, या वेबकैम से QR कोड स्कैन करें।',
  },
  codePlaceholder: { en: 'TAPBRIDGE1:…', kn: 'TAPBRIDGE1:…', te: 'TAPBRIDGE1:…', hi: 'TAPBRIDGE1:…' },
  paste: { en: 'Paste', kn: 'ಪೇಸ್ಟ್', te: 'పేస్ట్', hi: 'पेस्ट' },
  useCamera: { en: 'Scan QR with camera', kn: 'ಕ್ಯಾಮೆರಾದಿಂದ QR ಸ್ಕ್ಯಾನ್', te: 'కెమెరాతో QR స్కాన్', hi: 'कैमरे से QR स्कैन करें' },
  stopCamera: { en: 'Stop camera', kn: 'ಕ್ಯಾಮೆರಾ ನಿಲ್ಲಿಸಿ', te: 'కెమెరా ఆపండి', hi: 'कैमरा बंद करें' },
  noCamera: { en: 'Could not open the camera. Paste the code instead.', kn: 'ಕ್ಯಾಮೆರಾ ತೆರೆಯಲಾಗಲಿಲ್ಲ. ಬದಲಿಗೆ ಕೋಡ್ ಪೇಸ್ಟ್ ಮಾಡಿ.', te: 'కెమెరా తెరవలేకపోయాము. బదులుగా కోడ్ పేస్ట్ చేయండి.', hi: 'कैमरा नहीं खुल सका। इसके बजाय कोड पेस्ट करें।' },
  readySub: {
    en: 'You can close this window. TapBridge stays by the clock and asks you when a device wants to connect.',
    kn: 'ಈ ವಿಂಡೋ ಮುಚ್ಚಬಹುದು. ಸಾಧನ ಸಂಪರ್ಕಿಸಲು ಕೇಳಿದಾಗ TapBridge ನಿಮ್ಮನ್ನು ಕೇಳುತ್ತದೆ.',
    te: 'ఈ విండోను మూసివేయవచ్చు. పరికరం కనెక్ట్ కావాలన్నప్పుడు TapBridge మిమ్మల్ని అడుగుతుంది.',
    hi: 'आप यह विंडो बंद कर सकते हैं। किसी डिवाइस के जुड़ने पर TapBridge आपसे पूछेगा।',
  },
  askTitle: { en: '{name} wants to use this PC', kn: '{name} ಈ ಕಂಪ್ಯೂಟರ್ ಬಳಸಲು ಕೇಳುತ್ತಿದ್ದಾರೆ', te: '{name} ఈ కంప్యూటర్ వాడాలనుకుంటున్నారు', hi: '{name} यह कंप्यूटर चलाना चाहते हैं' },
  always: { en: 'Always allow this device', kn: 'ಈ ಸಾಧನಕ್ಕೆ ಯಾವಾಗಲೂ ಅನುಮತಿಸಿ', te: 'ఈ పరికరాన్ని ఎప్పుడూ అనుమతించండి', hi: 'इस डिवाइस को हमेशा अनुमति दें' },
  alwaysSub: {
    en: 'It can then connect without anyone at the PC. Only turn this on for your own device.',
    kn: 'ಆಗ ಕಂಪ್ಯೂಟರ್ ಬಳಿ ಯಾರೂ ಇಲ್ಲದಿದ್ದರೂ ಸಂಪರ್ಕಿಸಬಹುದು. ನಿಮ್ಮ ಸ್ವಂತ ಸಾಧನಕ್ಕೆ ಮಾತ್ರ ಆನ್ ಮಾಡಿ.',
    te: 'అప్పుడు కంప్యూటర్ వద్ద ఎవరూ లేకపోయినా కనెక్ట్ కావచ్చు. మీ సొంత పరికరానికి మాత్రమే ఆన్ చేయండి.',
    hi: 'फिर कंप्यूटर के पास किसी के न होने पर भी यह जुड़ सकता है। इसे केवल अपने डिवाइस के लिए चालू करें।',
  },
  login: { en: 'Open when Windows starts', kn: 'Windows ಆರಂಭವಾದಾಗ ತೆರೆಯಿರಿ', te: 'Windows మొదలైనప్పుడు తెరవండి', hi: 'Windows शुरू होने पर खोलें' },
  added: { en: '{name} can now ask to use this PC', kn: '{name} ಈಗ ಈ ಕಂಪ್ಯೂಟರ್ ಬಳಸಲು ಕೇಳಬಹುದು', te: '{name} ఇప్పుడు ఈ కంప్యూటర్ వాడటానికి అడగవచ్చు', hi: '{name} अब यह कंप्यूटर चलाने के लिए पूछ सकते हैं' },
  addedPeople: { en: '{name} was added', kn: '{name} ಸೇರಿಸಲಾಗಿದೆ', te: '{name} జోడించబడింది', hi: '{name} जुड़ गया' },
  kindPhone: { en: 'Android phone', kn: 'Android ಫೋನ್', te: 'Android ఫోన్', hi: 'Android फ़ोन' },
  kindPc: { en: 'Windows PC', kn: 'Windows PC', te: 'Windows PC', hi: 'Windows PC' },
  hintAndroid: { en: 'Right-click = Back · Scroll = Swipe · Hold = Long press', kn: 'ರೈಟ್-ಕ್ಲಿಕ್ = ಹಿಂದೆ · ಸ್ಕ್ರಾಲ್ = ಸ್ವೈಪ್', te: 'రైట్-క్లిక్ = వెనుకకు · స్క్రోల్ = స్వైప్', hi: 'राइट-क्लिक = पीछे · स्क्रॉल = स्वाइप' },
  hintPc: { en: 'Full control ON · Ctrl+Alt+End to release', kn: 'ಪೂರ್ಣ ನಿಯಂತ್ರಣ ಸಕ್ರಿಯ · Ctrl+Alt+End ಬಿಡುಗಡೆಗೆ', te: 'పూర్తి నియంత్రణ ఆన్ · Ctrl+Alt+End వదలడానికి', hi: 'पूर्ण नियंत्रण चालू · Ctrl+Alt+End छोड़ने के लिए' },
  hintPcPaused: { en: 'Control paused · Click screen or toggle Full control', kn: 'ನಿಯಂತ್ರಣ ವಿರಾಮ', te: 'నియంత్రణ ఆపబడింది', hi: 'नियंत्रण रुका हुआ' },
  fullControl: { en: 'Takeover', kn: 'ನಿಯಂತ್ರಣ', te: 'నియంత్రణ', hi: 'कंट्रोल' },
  fullscreen: { en: 'Fullscreen', kn: 'ಪೂರ್ಣಪರದೆ', te: 'పూర్తిస్క్రీన్', hi: 'फुलस्क्रीन' },
  pointerLock: { en: 'Lock mouse', kn: 'ಮೌಸ್ ಲಾಕ್', te: 'మౌస్ లాక్', hi: 'माउस लॉक' },
  clear: { en: 'Clear', kn: 'ತೆರವು', te: 'క్లియర్', hi: 'साफ़ करें' },
  liveTypePlaceholder: { en: 'Type here — updates live', kn: 'ಇಲ್ಲಿ ಟೈಪ್ ಮಾಡಿ — ತಕ್ಷಣ ಕಾಣಿಸುತ್ತದೆ', te: 'ఇక్కడ టైప్ చేయండి — వెంటనే కనిపిస్తుంది', hi: 'यहाँ टाइप करें — तुरंत दिखेगा' },
  pasteLocal: { en: 'Paste mine', kn: 'ನನ್ನದು ಪೇಸ್ಟ್', te: 'నాది పేస్ట్', hi: 'मेरा पेस्ट' },
  pcName: { en: 'This PC’s name', kn: 'ಈ ಕಂಪ್ಯೂಟರ್ ಹೆಸರು', te: 'ఈ కంప్యూటర్ పేరు', hi: 'इस कंप्यूटर का नाम' },
  back: { en: 'Back', kn: 'ಹಿಂದೆ', te: 'వెనుకకు', hi: 'वापस' },
};

const PC_KEY_BUTTONS: { k: PcKey; label: string }[] = [
  { k: 'win', label: 'Win' }, { k: 'alttab', label: 'Alt+Tab' }, { k: 'desktop', label: 'Desktop' },
  { k: 'taskmgr', label: 'Task Mgr' }, { k: 'esc', label: 'Esc' }, { k: 'tab', label: 'Tab' },
  { k: 'shifttab', label: 'Shift+Tab' }, { k: 'copy', label: 'Copy' }, { k: 'paste', label: 'Paste' },
  { k: 'cut', label: 'Cut' }, { k: 'undo', label: 'Undo' }, { k: 'redo', label: 'Redo' },
  { k: 'selectall', label: 'Select all' }, { k: 'save', label: 'Save' }, { k: 'find', label: 'Find' },
  { k: 'newtab', label: 'New tab' }, { k: 'closetab', label: 'Close tab' }, { k: 'delete', label: 'Del' },
  { k: 'home', label: 'Home' }, { k: 'end', label: 'End' }, { k: 'pgup', label: 'PgUp' }, { k: 'pgdn', label: 'PgDn' },
  { k: 'f2', label: 'F2' }, { k: 'f5', label: 'F5' }, { k: 'f11', label: 'F11' }, { k: 'closewin', label: 'Alt+F4' },
];

const SVG_ICONS = {
  back: 'M15 5l-7 7 7 7',
  home: 'M4 11l8-7 8 7v9H4z',
  recents: 'M5 5h14v14H5z',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  quick: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 5v4M8 15v4',
  point: 'M12 4v3M12 17v3M4 12h3M17 12h3M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
  type: 'M3 6h18v12H3zM7 10h.01M12 10h.01M17 10h.01M8 14h8',
  keys: 'M9 9h6v6H9zM9 9V6.5a2.5 2.5 0 1 0-2.5 2.5H9M15 9V6.5a2.5 2.5 0 1 1 2.5 2.5H15M9 15v2.5a2.5 2.5 0 1 1-2.5-2.5H9M15 15v2.5a2.5 2.5 0 1 0 2.5-2.5H15',
  mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  close: 'M6 6l12 12M18 6L6 18',
  gear: 'M12 8.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1',
  phone: 'M7 2h10v20H7zM11 18h2',
  pc: 'M3 4h18v12H3zM9 20h6M12 16v4',
  copy: 'M9 9h10v10H9zM5 15H4V4h11v1',
  del: 'M9 6h11v12H9l-6-6zM12 10l4 4M16 10l-4 4',
  enter: 'M19 6v6H6M10 8l-4 4 4 4',
  plus: 'M12 5v14M5 12h14',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  shrink: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
  shield: 'M12 3l8 3v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6l8-3z',
} as const;
type IconName = keyof typeof SVG_ICONS;

function svgIcon(name: IconName, size = 20): SVGSVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('width', String(size));
  s.setAttribute('height', String(size));
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('fill', 'none');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', SVG_ICONS[name]);
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '1.8');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  s.append(path);
  return s;
}

let saved: Saved;
let size = { w: 16, h: 9 };
let login = false;
let tab: 'control' | 'share' = 'control';
let showSettings = false;
let adding = false;
let copiedAt = 0;

let pairHome: PairAsHome | null = null;
let addedHome: Link | null = null;
let pairHelper: PairAsHelper | null = null;
let addedPerson: Link | null = null;
let badCode = false;
let lastBadQr = '';
let codeDraft = '';

let camStream: MediaStream | null = null;
let camTimer: number | null = null;
let camError = false;
let camVideoEl: HTMLVideoElement | null = null;

let home: Home;
let relay: Relay;
let presence: Presence;
let session: HelperSession | null = null;
let helping: Link | null = null;

let viewerPanel: 'none' | 'type' | 'keys' = 'none';
let pointing = false;
let fullControl = true;
let hookActive = false;
let isFullscreen = false;
let chromeOpen = false;
let chromeHideTimer: number | null = null;
let viewerRefs: {
  session: HelperSession;
  root: HTMLElement;
  dot: HTMLElement;
  title: HTMLElement;
  badge: HTMLElement;
  hint: HTMLElement;
  note: HTMLElement;
  stage: HTMLElement;
  video: HTMLVideoElement;
  audio: HTMLAudioElement;
  wait: HTMLElement;
  extra: HTMLElement;
  bar: HTMLElement;
  stream: MediaStream | null;
  audioTrack: MediaStreamTrack | null;
  kind: 'android' | 'windows';
  panelKey: string;
  touch: PhoneTouch;
  touchTimer: number | null;
  heldButtons: Set<MouseButton>;
  captureSynced: boolean | null;
  releaseMove: () => void;
} | null = null;

function syncCaptureState() {
  const vr = viewerRefs;
  const want =
    !!vr &&
    vr.kind === 'windows' &&
    fullControl &&
    viewerPanel !== 'type' &&
    (vr.session.state === 'live' || vr.session.state === 'reconnecting');
  if (vr && vr.captureSynced === want) return;
  if (vr) vr.captureSynced = want;
  void pc.setCapture(want).then((active) => {
    hookActive = active;
    if (viewerRefs) syncViewer(viewerRefs.session);
  });
}

function revealChrome(ms = 2400) {
  chromeOpen = true;
  if (viewerRefs) viewerRefs.root.classList.add('chrome-open');
  if (chromeHideTimer !== null) clearTimeout(chromeHideTimer);
  chromeHideTimer = window.setTimeout(() => {
    chromeHideTimer = null;
    if (isFullscreen && fullControl && viewerPanel === 'none') {
      chromeOpen = false;
      viewerRefs?.root.classList.remove('chrome-open');
    }
  }, ms);
}

let currentWinMode: 'home' | 'android' | 'windows' = 'home';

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

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, any> = {}, ...kids: (Node | string | null | false)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, '');
    else if (v !== false && v != null) e.setAttribute(k, String(v));
  }
  for (const kid of kids) if (kid !== null && kid !== false) e.append(kid);
  return e;
}

const button = (label: string, go: () => void, kind = '', icon?: IconName) =>
  el('button', { class: kind, onclick: go }, icon ? svgIcon(icon, 18) : null, label);
const words = (title: string, sub = '') =>
  el('div', { class: 'say' }, el('h1', {}, title), sub ? el('p', {}, sub) : null);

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

function servers(): IceServer[] {
  const tr = saved.turn;
  return tr?.url ? [...STUN, { urls: tr.url, username: tr.user, credential: tr.pass }] : STUN;
}

function setWinMode(m: 'home' | 'android' | 'windows') {
  if (currentWinMode === m) return;
  currentWinMode = m;
  pc.resize(m);
}

function store(change: Partial<Saved>) {
  saved = { ...saved, ...change };
  pc.save(saved);
  home.servers = servers();
  home.setLinks(saved.helpers);
  presence.setLinks(saved.people);
  draw();
}

// ---- Home pairing (share this PC) ----

function startPairHome() {
  addedHome = null;
  pairHome = new PairAsHome(relay, { name: saved.name, kind: 'windows', lang: saved.lang });
  pairHome.onChange = draw;
  pairHome.onPaired = (l) => {
    addedHome = l;
    store({ helpers: [...saved.helpers, l] });
  };
  draw();
}

function stopPairHome() {
  const old = pairHome;
  pairHome = null;
  addedHome = null;
  if (old) setTimeout(() => old.close(), 15_000);
  draw();
}

// ---- Helper pairing (add Android phone or Windows PC) ----

function stopCamera() {
  if (camTimer !== null) {
    clearInterval(camTimer);
    camTimer = null;
  }
  if (camStream) {
    camStream.getTracks().forEach((tr) => tr.stop());
    camStream = null;
  }
  if (camVideoEl) {
    camVideoEl.srcObject = null;
    camVideoEl = null;
  }
}

async function startCamera() {
  stopCamera();
  camError = false;
  try {
    camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
  } catch {
    camError = true;
    draw();
    return;
  }
  draw();
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  camTimer = window.setInterval(() => {
    const v = camVideoEl;
    if (!v || !ctx || v.readyState < 2 || !v.videoWidth || !v.videoHeight) return;
    const scale = Math.min(1, 640 / v.videoWidth);
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const found = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
    if (found?.data) {
      if (submitPairCode(found.data)) stopCamera();
      else if (found.data !== lastBadQr) {
        lastBadQr = found.data;
        const msg = document.getElementById('bad-code-msg');
        if (msg) msg.style.display = 'block';
      }
    }
  }, 220);
}

function submitPairCode(raw: string): boolean {
  if (pairHelper) return true;
  const code = readCode(raw);
  if (!code) {
    badCode = true;
    const msg = document.getElementById('bad-code-msg');
    if (msg) msg.style.display = 'block';
    else draw();
    return false;
  }
  badCode = false;
  lastBadQr = '';
  stopCamera();
  pairHelper = new PairAsHelper(relay, code, saved.name);
  pairHelper.onChange = draw;
  pairHelper.onPaired = (l) => {
    addedPerson = l;
    store({ people: [...saved.people, l] });
  };
  draw();
  return true;
}

function openAddDevice() {
  adding = true;
  badCode = false;
  lastBadQr = '';
  camError = false;
  codeDraft = '';
  addedPerson = null;
  pairHelper = null;
  draw();
}

function closeAddDevice() {
  stopCamera();
  pairHelper?.close();
  pairHelper = null;
  addedPerson = null;
  badCode = false;
  lastBadQr = '';
  camError = false;
  codeDraft = '';
  adding = false;
  draw();
}

// ---- Outgoing helper session ----

function help(l: Link) {
  stopCamera();
  destroyViewer();
  session?.end();
  helping = l;
  viewerPanel = 'none';
  pointing = false;
  fullControl = true;
  session = new HelperSession(relay, rtc, l, servers());
  session.onChange = draw;
  draw();
}

function leaveSession() {
  if (session && session.state !== 'ended') session.send({ c: 'release' });
  destroyViewer();
  if (session && session.state !== 'ended') session.end();
  session = null;
  helping = null;
  viewerPanel = 'none';
  pointing = false;
  fullControl = true;
  hookActive = false;
  if (isFullscreen) pc.setFullscreen(false);
  void pc.setCapture(false);
  setWinMode('home');
  draw();
}

function sendWhatsAppLink(l: Link) {
  const words = text((l.lang as Lang) ?? 'en', 'message', { url: `${LINK_PAGE}?l=${l.lang ?? 'en'}` });
  pc.openLink('https://wa.me/?text=' + encodeURIComponent(words));
}

// ---- Remote viewer (stable DOM so video never flickers) ----

function destroyViewer() {
  const vr = viewerRefs;
  if (!vr) return;
  if (vr.touchTimer !== null) clearInterval(vr.touchTimer);
  if (chromeHideTimer !== null) {
    clearTimeout(chromeHideTimer);
    chromeHideTimer = null;
  }
  if (document.pointerLockElement === vr.stage) document.exitPointerLock?.();
  vr.releaseMove();
  vr.root.classList.remove('viewer-mode', 'is-fs', 'chrome-open');
  vr.video.srcObject = null;
  vr.audio.srcObject = null;
  viewerRefs = null;
  hookActive = false;
  void pc.setCapture(false);
}

function viewerRectOf(vr: NonNullable<typeof viewerRefs>) {
  const box = vr.stage.getBoundingClientRect();
  const vw = vr.video.videoWidth || vr.session.info?.w || 0;
  const vh = vr.video.videoHeight || vr.session.info?.h || 0;
  return { box, rect: videoRect(box.width, box.height, vw, vh) };
}

function createViewer(s: HelperSession): NonNullable<typeof viewerRefs> {
  const root = document.getElementById('app')!;
  const dot = el('span', { class: 'dot' });
  const title = el('span', {}, helping?.name ?? '');
  const badge = el('span', { class: 'badge', style: 'display:none' });
  const hint = el('span', { class: 'hint' });
  const top = el('div', { class: 'viewer-top' }, el('div', { class: 'who' }, dot, title, badge), hint);
  const fsTrigger = el('div', { class: 'fs-trigger' });
  fsTrigger.addEventListener('pointerenter', () => revealChrome(2800));
  const note = el('div', { class: 'viewer-note', style: 'display:none' });

  const video = el('video', { autoplay: true, playsinline: true, muted: true, disablePictureInPicture: true }) as HTMLVideoElement;
  const audio = el('audio', { autoplay: true }) as HTMLAudioElement;
  const wait = el('div', { class: 'waiting-video' }, el('div', { class: 'spinner' }));
  const stage = el('div', { class: 'viewer-stage', tabindex: '0' }, video, audio, wait);

  const extra = el('div');
  const bar = el('div', { class: 'viewer-bar' });

  const vr: NonNullable<typeof viewerRefs> = {
    session: s,
    root,
    dot,
    title,
    badge,
    hint,
    note,
    stage,
    video,
    audio,
    wait,
    extra,
    bar,
    stream: null,
    audioTrack: null,
    kind: s.info?.kind ?? helping?.kind ?? 'android',
    panelKey: '',
    touch: new PhoneTouch(
      () => {
        const { rect } = viewerRectOf(vr);
        return { w: rect.w || 1, h: rect.h || 1 };
      },
      (c) => s.send(c)
    ),
    touchTimer: null,
    heldButtons: new Set<MouseButton>(),
    captureSynced: null,
    releaseMove: () => {},
  };

  const stopTouchTimer = () => {
    if (vr.touchTimer !== null) {
      clearInterval(vr.touchTimer);
      vr.touchTimer = null;
    }
  };

  const releaseAllHeld = () => {
    stopTouchTimer();
    vr.touch.cancel();
    if (vr.kind === 'windows') {
      vr.heldButtons.clear();
      s.send({ c: 'release' });
    } else if (vr.heldButtons.size > 0) {
      vr.heldButtons.clear();
    }
  };

  const onBlur = () => releaseAllHeld();
  const onVis = () => {
    if (document.hidden) releaseAllHeld();
  };
  const onPointerLockChange = () => {
    if (viewerRefs === vr) syncViewer(s);
  };
  const onCompositionEnd = (e: CompositionEvent) => {
    if (vr.kind === 'windows' && fullControl && e.data) {
      s.send({ c: 'txt', v: e.data.slice(0, 4000) });
    }
  };
  window.addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onVis);
  document.addEventListener('pointerlockchange', onPointerLockChange);
  stage.addEventListener('compositionend', onCompositionEnd);
  vr.releaseMove = () => {
    window.removeEventListener('blur', onBlur);
    document.removeEventListener('visibilitychange', onVis);
    document.removeEventListener('pointerlockchange', onPointerLockChange);
    stage.removeEventListener('compositionend', onCompositionEnd);
  };

  stage.addEventListener('contextmenu', (e) => e.preventDefault());

  stage.addEventListener('pointerdown', (e) => {
    stage.focus({ preventScroll: true });
    if (vr.kind === 'windows') {
      if (!fullControl && viewerPanel !== 'type') {
        fullControl = true;
        syncCaptureState();
        syncViewer(s);
      }
      const btn = mouseButtonFromDom(e.button);
      if (!btn) return;
      if (document.pointerLockElement !== stage) {
        const { box, rect } = viewerRectOf(vr);
        const norm = toNorm(e.clientX - box.left, e.clientY - box.top, rect);
        if (!norm) return;
        stage.setPointerCapture(e.pointerId);
        s.send({ c: 'm', x: norm.x, y: norm.y });
      }
      vr.heldButtons.add(btn);
      s.send({ c: 'b', b: btn, d: 1 });
      return;
    }

    const { box, rect } = viewerRectOf(vr);
    const lx = e.clientX - box.left;
    const ly = e.clientY - box.top;
    const norm = toNorm(lx, ly, rect);
    if (!norm) return;

    // Android mode
    if (e.button === 2) {
      s.send({ c: 'k', k: 'back' });
      return;
    }
    if (e.button !== 0) return;
    if (pointing) {
      s.send({ c: 'point', x: norm.x, y: norm.y });
      return;
    }
    stage.setPointerCapture(e.pointerId);
    vr.touch.start([{ id: e.pointerId, x: lx - rect.x, y: ly - rect.y }], Date.now());
    stopTouchTimer();
    vr.touchTimer = window.setInterval(() => vr.touch.tick(Date.now()), 50);
  });

  stage.addEventListener('pointermove', (e) => {
    if (isFullscreen && e.clientY <= 6) revealChrome(2800);

    if (vr.kind === 'windows') {
      if (document.pointerLockElement === stage) {
        const dx = Math.round(e.movementX);
        const dy = Math.round(e.movementY);
        if (dx || dy) s.send({ c: 'mr', dx, dy });
        return;
      }
      const { box, rect } = viewerRectOf(vr);
      const norm = toNorm(e.clientX - box.left, e.clientY - box.top, rect);
      // Send cursor position immediately with zero RAF delay for lowest latency.
      if (norm) s.send({ c: 'm', x: norm.x, y: norm.y });
      return;
    }

    const { box, rect } = viewerRectOf(vr);
    const lx = e.clientX - box.left;
    const ly = e.clientY - box.top;
    const norm = toNorm(lx, ly, rect);
    if (!norm) return;
    if (pointing && e.buttons & 1) {
      s.send({ c: 'point', x: norm.x, y: norm.y });
      return;
    }
    vr.touch.move([{ id: e.pointerId, x: lx - rect.x, y: ly - rect.y }], Date.now());
  });

  const endPointer = (e: PointerEvent, cancel: boolean) => {
    if (vr.kind === 'windows') {
      if (cancel) {
        vr.heldButtons.clear();
        s.send({ c: 'release' });
        return;
      }
      const btn = mouseButtonFromDom(e.button);
      if (btn && vr.heldButtons.delete(btn)) {
        if (document.pointerLockElement !== stage) {
          const { box, rect } = viewerRectOf(vr);
          const norm = toNorm(e.clientX - box.left, e.clientY - box.top, rect);
          if (norm) s.send({ c: 'm', x: norm.x, y: norm.y });
        }
        s.send({ c: 'b', b: btn, d: 0 });
      }
      return;
    }
    stopTouchTimer();
    if (cancel) vr.touch.cancel();
    else vr.touch.end(Date.now());
  };

  stage.addEventListener('pointerup', (e) => endPointer(e, false));
  stage.addEventListener('pointercancel', (e) => endPointer(e, true));

  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (vr.kind === 'windows') {
      const cmd = wheelToPc(e.deltaX, e.deltaY, e.deltaMode);
      if (cmd) s.send(cmd);
      return;
    }
    const { box, rect } = viewerRectOf(vr);
    const norm = toNorm(e.clientX - box.left, e.clientY - box.top, rect) ?? { x: 0.5, y: 0.5 };
    const cmd = wheelToPhone(norm.x, norm.y, e.deltaY, e.deltaMode);
    if (cmd) s.send(cmd);
  }, { passive: false });

  stage.addEventListener('keydown', (e) => {
    if (vr.kind === 'windows') {
      if (!fullControl) {
        // Fallback shortcut forwarding when full takeover is paused.
        const cmd = keyToPcCommand(e);
        if (cmd) {
          e.preventDefault();
          s.send(cmd);
        }
        return;
      }
      if (e.isComposing) return;
      // Built-in escape hatch (also handled in the Win32 hook).
      if (e.ctrlKey && e.altKey && e.code === 'End') {
        e.preventDefault();
        fullControl = false;
        s.send({ c: 'release' });
        syncCaptureState();
        if (isFullscreen) pc.setFullscreen(false);
        syncViewer(s);
        return;
      }
      // If the Win32 low-level hook is active, it already forwards physical key events.
      if (hookActive) {
        e.preventDefault();
        return;
      }
      const cmd = codeToKeyCommand(e.code, true);
      if (cmd) {
        e.preventDefault();
        s.send(cmd);
        return;
      }
      const fallback = keyToPcCommand(e);
      if (fallback) {
        e.preventDefault();
        s.send(fallback);
      }
      return;
    }
    // Android: Ctrl+V pastes local clipboard text onto the phone.
    if (e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'v') {
      e.preventDefault();
      pc.paste().then((txt) => {
        if (txt) s.send({ c: 'txt', v: txt.slice(0, 4000) });
      });
      return;
    }
    const cmd = keyToAndroidCommand(e);
    if (cmd) {
      e.preventDefault();
      s.send(cmd);
    }
  });

  stage.addEventListener('keyup', (e) => {
    if (vr.kind !== 'windows' || !fullControl || hookActive || e.isComposing) return;
    const cmd = codeToKeyCommand(e.code, false);
    if (cmd) {
      e.preventDefault();
      s.send(cmd);
    }
  });

  root.classList.add('viewer-mode');
  root.replaceChildren(fsTrigger, top, note, stage, extra, bar);
  stage.focus({ preventScroll: true });
  return vr;
}

function toolBtn(icon: IconName, label: string, go: () => void, cls = '') {
  return el('button', { class: `tool ${cls}`, onclick: go, title: label, 'aria-label': label }, svgIcon(icon, 19), el('span', {}, label));
}

function syncViewer(s: HelperSession) {
  if (!viewerRefs || viewerRefs.session !== s) {
    destroyViewer();
    viewerRefs = createViewer(s);
  }
  const vr = viewerRefs;
  const kind = s.info?.kind ?? helping?.kind ?? 'android';
  vr.kind = kind;
  setWinMode(kind);
  syncCaptureState();

  const isLocked = document.pointerLockElement === vr.stage;
  const reconnecting = s.state === 'reconnecting';
  vr.dot.className = reconnecting ? 'dot warn' : 'dot';
  vr.title.textContent = helping?.name ?? '';
  if (kind === 'windows') {
    vr.badge.style.display = 'inline-block';
    vr.badge.className = fullControl ? 'badge' : 'badge off';
    vr.badge.textContent = fullControl ? (hookActive ? 'Full Control' : 'Direct Keys') : 'Paused';
    vr.hint.textContent = fullControl ? p('hintPc') : p('hintPcPaused');
  } else {
    vr.badge.style.display = 'none';
    vr.hint.textContent = p('hintAndroid');
  }
  vr.root.classList.toggle('is-fs', isFullscreen);
  vr.root.classList.toggle('chrome-open', !isFullscreen || chromeOpen || !fullControl || viewerPanel !== 'none');
  vr.stage.classList.toggle('pointing', pointing && kind === 'android');
  // Hide local cursor when controlling a Windows PC so only the receiver's hardware cursor shows.
  vr.stage.classList.toggle('hide-cursor', kind === 'windows' && fullControl && viewerPanel !== 'type');

  if (reconnecting) {
    vr.note.textContent = t('again');
    vr.note.style.display = 'block';
  } else if (s.state === 'live' && s.info && !s.info.control) {
    vr.note.textContent = t('noTap');
    vr.note.style.display = 'block';
  } else {
    vr.note.style.display = 'none';
  }

  if (s.stream && vr.stream !== s.stream) {
    vr.stream = s.stream;
    vr.video.srcObject = s.stream;
    vr.video.play().catch(() => {});
  }
  vr.wait.style.display = s.stream ? 'none' : 'flex';

  if (s.audioTrack && vr.audioTrack !== s.audioTrack) {
    vr.audioTrack = s.audioTrack;
    vr.audio.srcObject = new MediaStream([s.audioTrack]);
    vr.audio.play().catch(() => {});
  }

  // Only rebuild panel/toolbar when state affecting them changes, preserving input focus!
  const panelKey = `${saved.lang}|${kind}|${viewerPanel}|${pointing}|${s.voiceOn}|${fullControl}|${isFullscreen}|${isLocked}`;
  if (vr.panelKey !== panelKey) {
    vr.panelKey = panelKey;
    const prevType = vr.extra.querySelector('input') as HTMLInputElement | null;
    const keepVal = prevType?.value ?? '';

    if (viewerPanel === 'keys' && kind === 'windows') {
      vr.extra.replaceChildren(
        el(
          'div',
          { class: 'viewer-keys' },
          ...PC_KEY_BUTTONS.map(({ k, label }) =>
            el('button', { onclick: () => { s.send({ c: 'k', k }); vr.stage.focus({ preventScroll: true }); } }, label)
          )
        )
      );
    } else if (viewerPanel === 'type') {
      const input = el('input', {
        type: 'text',
        placeholder: p('liveTypePlaceholder'),
        maxlength: '4000',
        'aria-label': p('liveTypePlaceholder'),
      }) as HTMLInputElement;
      const diff = new LiveTextDiff((c) => s.send(c));
      input.value = keepVal;
      diff.reset(keepVal);
      input.addEventListener('input', (e) => {
        if ((e as InputEvent).isComposing) return;
        diff.update(input.value);
      });
      input.addEventListener('compositionend', () => {
        diff.update(input.value);
      });
      input.addEventListener('keydown', (e) => {
        if (e.isComposing) return;
        if (e.key === 'Enter') {
          e.preventDefault();
          s.send({ c: 'enter' });
          input.value = '';
          diff.reset('');
        } else if (e.key === 'Backspace' && input.value.length === 0) {
          e.preventDefault();
          s.send({ c: 'del' });
        }
      });
      const clearLocal = () => {
        input.value = '';
        diff.reset('');
        input.focus();
      };
      vr.extra.replaceChildren(
        el(
          'div',
          { class: 'viewer-type' },
          input,
          button(p('pasteLocal'), async () => {
            const txt = await pc.paste();
            if (txt) s.send({ c: 'txt', v: txt.slice(0, 4000) });
            input.focus();
          }, 'sm'),
          el('button', { class: 'sm icon-only', title: 'Backspace', 'aria-label': 'Backspace', onclick: () => { s.send({ c: 'del' }); input.focus(); } }, svgIcon('del', 18)),
          el('button', { class: 'sm icon-only', title: 'Enter', 'aria-label': 'Enter', onclick: () => { s.send({ c: 'enter' }); input.value = ''; diff.reset(''); input.focus(); } }, svgIcon('enter', 18)),
          button(p('clear'), clearLocal, 'sm')
        )
      );
      setTimeout(() => input.focus(), 0);
    } else {
      vr.extra.replaceChildren();
    }

    const togglePanel = (next: 'type' | 'keys') => {
      viewerPanel = viewerPanel === next ? 'none' : next;
      syncCaptureState();
      draw();
    };
    const phoneKey = (k: PhoneKey) => () => {
      s.send({ c: 'k', k });
      vr.stage.focus({ preventScroll: true });
    };

    if (kind === 'windows') {
      vr.bar.replaceChildren(
        toolBtn('shield', p('fullControl'), () => {
          fullControl = !fullControl;
          if (!fullControl) s.send({ c: 'release' });
          syncCaptureState();
          vr.stage.focus({ preventScroll: true });
          draw();
        }, fullControl ? 'on' : ''),
        toolBtn(isFullscreen ? 'shrink' : 'expand', p('fullscreen'), () => {
          pc.setFullscreen(!isFullscreen);
          vr.stage.focus({ preventScroll: true });
        }, isFullscreen ? 'on' : ''),
        toolBtn('lock', p('pointerLock'), () => {
          if (document.pointerLockElement === vr.stage) document.exitPointerLock?.();
          else vr.stage.requestPointerLock?.();
        }, isLocked ? 'on' : ''),
        toolBtn('keys', t('kKeys'), () => togglePanel('keys'), viewerPanel === 'keys' ? 'on' : ''),
        toolBtn('type', t('kType'), () => togglePanel('type'), viewerPanel === 'type' ? 'on' : ''),
        toolBtn('mic', t('kTalk'), () => { s.setVoice(!s.voiceOn); draw(); }, s.voiceOn ? 'on' : ''),
        toolBtn('close', t('kEnd'), leaveSession, 'stop')
      );
    } else {
      vr.bar.replaceChildren(
        toolBtn('back', t('kBack'), phoneKey('back')),
        toolBtn('home', t('kHome'), phoneKey('home')),
        toolBtn('recents', t('kRecents'), phoneKey('recents')),
        toolBtn('bell', t('kAlerts'), phoneKey('notifications')),
        toolBtn('quick', t('kQuick'), phoneKey('quick')),
        toolBtn('point', t('kPoint'), () => { pointing = !pointing; draw(); }, pointing ? 'on' : ''),
        toolBtn('type', t('kType'), () => togglePanel('type'), viewerPanel === 'type' ? 'on' : ''),
        toolBtn('mic', t('kTalk'), () => { s.setVoice(!s.voiceOn); draw(); }, s.voiceOn ? 'on' : ''),
        toolBtn('close', t('kEnd'), leaveSession, 'stop')
      );
    }
  }
}

// ---- Normal window screens ----

function topBar(extra?: HTMLElement): HTMLElement {
  return el(
    'div',
    { class: 'topbar' },
    el('span', { class: 'brand' }, 'TapBridge'),
    el('div', { class: 'row', style: 'gap:4px' },
      extra ?? null,
      el('button', {
        class: 'icon-btn',
        title: t('settings'),
        'aria-label': t('settings'),
        onclick: () => { stopCamera(); showSettings = true; draw(); },
      }, svgIcon('gear', 20))
    )
  );
}

function tabsRow(): HTMLElement {
  return el(
    'div',
    { class: 'tabs', role: 'tablist' },
    el('button', { role: 'tab', class: tab === 'control' ? 'on' : '', onclick: () => { stopCamera(); tab = 'control'; draw(); } }, p('tabControl')),
    el('button', { role: 'tab', class: tab === 'share' ? 'on' : '', onclick: () => { stopCamera(); tab = 'share'; draw(); } }, p('tabShare'))
  );
}

function settingsScreen(): Node[] {
  const nameIn = el('input', { type: 'text', value: saved.name, maxlength: '30', 'aria-label': p('pcName'), placeholder: p('pcName') }) as HTMLInputElement;
  const turnUrl = el('input', { type: 'url', value: saved.turn?.url ?? '', placeholder: 'turn:host:port', 'aria-label': t('relay') }) as HTMLInputElement;
  const turnUser = el('input', { type: 'text', value: saved.turn?.user ?? '', placeholder: 'User', 'aria-label': 'User' }) as HTMLInputElement;
  const turnPass = el('input', { type: 'password', value: saved.turn?.pass ?? '', placeholder: 'Password', 'aria-label': 'Password' }) as HTMLInputElement;

  const saveAll = () => {
    const url = turnUrl.value.trim();
    store({
      name: nameIn.value.trim().slice(0, 30) || saved.name,
      turn: /^turns?:.+/.test(url) ? { url, user: turnUser.value.trim(), pass: turnPass.value } : null,
    });
    showSettings = false;
    draw();
  };

  return [
    el('div', { class: 'topbar' },
      el('strong', { style: 'font-size:18px' }, t('settings')),
      el('button', { class: 'icon-btn', 'aria-label': t('close'), onclick: () => { showSettings = false; draw(); } }, svgIcon('close', 20))
    ),
    el('h2', {}, t('language')),
    el('div', { class: 'langs' }, ...LANGS.map((l) => button(l.label, () => store({ lang: l.id }), l.id === saved.lang ? 'on' : ''))),
    el('h2', {}, p('pcName')),
    nameIn,
    el('section', {}, toggle(p('login'), '', login, (on) => {
      login = on;
      pc.login(on);
    })),
    el('h2', {}, t('relay')),
    el('small', { style: 'margin-top:-4px' }, t('relaySub')),
    turnUrl,
    turnUser,
    turnPass,
    el('footer', {}, button(t('save'), saveAll, 'go')),
  ];
}

function addDeviceScreen(): Node[] {
  if (addedPerson) {
    return [
      el('div', { class: 'center-page' }, words(p('addedPeople', { name: addedPerson.name }), t('people'))),
      el('footer', {}, button(t('done'), closeAddDevice, 'go')),
    ];
  }
  if (pairHelper) {
    const failed = pairHelper.state !== 'asking' && pairHelper.state !== 'paired';
    return [
      el('div', { class: 'center-page' },
        !failed ? el('div', { class: 'spinner' }) : null,
        words(t(pairHelper.state === 'refused' ? 'pairNo' : pairHelper.state === 'timeout' ? 'pairLate' : 'waitPair'))
      ),
      el('footer', {},
        failed ? button(t('retry'), () => { pairHelper?.close(); pairHelper = null; draw(); }, 'go') : null,
        button(t('cancel'), closeAddDevice)
      ),
    ];
  }

  const input = el('input', {
    type: 'text',
    value: codeDraft,
    placeholder: p('codePlaceholder'),
    'aria-label': t('scanTitle'),
  }) as HTMLInputElement;
  input.addEventListener('input', () => {
    codeDraft = input.value;
    if (badCode) {
      badCode = false;
      const msg = document.getElementById('bad-code-msg');
      if (msg) msg.style.display = 'none';
    }
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitPairCode(input.value);
    }
  });

  let camNode: HTMLElement | null = null;
  if (camStream) {
    const v = el('video', { autoplay: true, playsinline: true, muted: true }) as HTMLVideoElement;
    v.srcObject = camStream;
    v.play().catch(() => {});
    camVideoEl = v;
    camNode = el('div', { class: 'cam-box' }, v);
  }

  return [
    topBar(),
    words(p('addTitle'), p('addSub')),
    el('section', {},
      el('div', { class: 'code-row' },
        input,
        button(p('paste'), async () => {
          const txt = (await pc.paste()).trim();
          if (txt) {
            codeDraft = txt;
            input.value = txt;
            submitPairCode(txt);
          }
        }, 'sm')
      ),
      el('small', { id: 'bad-code-msg', class: 'warn', style: badCode ? '' : 'display:none' }, t('badCode')),
      button(t('add'), () => submitPairCode(input.value), 'go')
    ),
    camNode,
    camError ? el('small', { class: 'warn' }, p('noCamera')) : null,
    camStream
      ? button(p('stopCamera'), () => { stopCamera(); draw(); })
      : button(p('useCamera'), () => void startCamera()),
    !relay.online ? el('small', { class: 'warn' }, t('connecting')) : null,
    el('footer', {}, button(t('cancel'), closeAddDevice)),
  ].filter(Boolean) as Node[];
}

function controlTabScreen(): Node[] {
  const list = saved.people;
  return [
    topBar(),
    tabsRow(),
    list.length
      ? words(t('people'))
      : words(p('emptyControl'), p('emptyControlSub')),
    ...list.map((l) => {
      const open = presence.isOpen(l.key);
      const isPc = l.kind === 'windows';
      return el(
        'section',
        {},
        el(
          'div',
          { class: 'device-head' },
          el('div', { class: `device-icon ${open ? 'online' : ''}` }, svgIcon(isPc ? 'pc' : 'phone', 20)),
          el(
            'div',
            { class: 'device-meta' },
            el('strong', {}, l.name),
            el('small', { class: open ? 'ok' : 'muted' }, `${isPc ? p('kindPc') : p('kindPhone')} · ${open ? t('openNow') : t('notOpen')}`)
          )
        ),
        el(
          'div',
          { class: 'actions' },
          button(t('connect'), () => help(l), 'go'),
          button(t('remove'), () => store({ people: saved.people.filter((x) => x.key !== l.key) }))
        )
      );
    }),
    !relay.online ? el('small', { class: 'warn' }, t('connecting')) : null,
    el('footer', {}, button(p('addDevice'), openAddDevice, list.length ? '' : 'go', 'plus')),
  ].filter(Boolean) as Node[];
}

function shareTabScreen(): Node[] {
  if (addedHome) {
    return [
      el('div', { class: 'center-page' }, words(p('added', { name: addedHome.name }))),
      el('footer', {}, button(t('done'), stopPairHome, 'go')),
    ];
  }
  if (pairHome?.asking) {
    const who = pairHome.asking;
    return [
      el('div', { class: 'center-page' }, words(t('pairAsk', { name: who }), p('askTitle', { name: who }))),
      el('footer', {}, button(t('yesAdd'), () => pairHome?.accept(), 'go'), button(t('no'), () => pairHome?.refuse())),
    ];
  }
  if (pairHome) {
    const isCopied = Date.now() - copiedAt < 2_500;
    const code = pairHome.code;
    return [
      topBar(),
      tabsRow(),
      words(p('welcome'), p('scan')),
      qr(code),
      button(isCopied ? p('copied') : p('copyCode'), () => {
        pc.copy(code);
        copiedAt = Date.now();
        draw();
        setTimeout(() => { if (!showSettings && !adding && pairHome) draw(); }, 2_600);
      }, isCopied ? '' : 'sm', 'copy'),
      !relay.online ? el('small', { class: 'warn' }, t('connecting')) : null,
      el('footer', {}, button(t('cancel'), stopPairHome)),
    ].filter(Boolean) as Node[];
  }
  return [
    topBar(),
    tabsRow(),
    words(relay.online ? t('ready') : t('connecting'), p('readySub')),
    saved.helpers.length ? el('h2', {}, p('controllers')) : null,
    ...saved.helpers.map((l) =>
      el(
        'section',
        {},
        el('div', { class: 'row' },
          el('strong', {}, l.name),
          button(t('remove'), () => store({ helpers: saved.helpers.filter((x) => x.key !== l.key) }), 'sm')
        ),
        toggle(p('always'), p('alwaysSub'), !!l.always, (on) =>
          store({ helpers: saved.helpers.map((x) => (x.key === l.key ? { ...x, always: on } : x)) })
        )
      )
    ),
    el('footer', {}, button(p('addController'), startPairHome, saved.helpers.length ? '' : 'go', 'plus')),
  ].filter(Boolean) as Node[];
}

function outgoingStatusScreen(s: HelperSession, l: Link): Node[] {
  const name = l.name;
  if (s.state === 'ended') {
    const wordsMap: Record<string, Key> = {
      refused: 'endRefused', home: 'endHome', lost: 'endLost', noroute: 'endRoute',
      nocapture: 'endCapture', busy: 'endBusy', noanswer: 'endNoAnswer', error: 'endError',
    };
    return [
      el('div', { class: 'center-page' },
        words(t(wordsMap[s.why ?? 'error'] ?? 'endError', { name }), s.why === 'noroute' ? t('endRouteSub') : '')
      ),
      el('footer', {},
        button(t('retry'), () => help(l), 'go'),
        button(t('close'), leaveSession)
      ),
    ];
  }
  const asking = s.state === 'asking';
  return [
    el('div', { class: 'center-page' },
      el('div', { class: 'spinner' }),
      words(
        asking ? t('asking', { name }) : s.state === 'accepted' ? t('accepted', { name }) : t('joining'),
        asking ? t(l.kind === 'windows' ? 'askingPcSub' : 'askingSub') : s.state === 'accepted' && l.kind !== 'windows' ? t('acceptedSub') : ''
      ),
      !relay.online ? el('small', { class: 'warn' }, t('offline')) : null
    ),
    el('footer', {},
      asking && l.kind !== 'windows' ? button(t('sendLink'), () => sendWhatsAppLink(l), 'go') : null,
      button(t('cancel'), leaveSession)
    ),
  ].filter(Boolean) as Node[];
}

let lastHomeState = '';
function draw() {
  if (!home) return;
  const s = home.state;
  const root = document.getElementById('app')!;
  document.documentElement.lang = saved.lang;

  // Safety priority: when someone asks or connects to THIS PC, always show only the
  // incoming Allow/Stop screen, and cut any outgoing helper session so nothing overlaps.
  if (s !== 'idle') {
    if (s !== 'asked' && session) {
      destroyViewer();
      session.end();
      session = null;
      helping = null;
    }
    destroyViewer();
    stopCamera();
    setWinMode('home');
    if (s === 'asked' && lastHomeState !== 'asked' && !home.who?.always) pc.show();
    lastHomeState = s;
    const name = home.who?.name ?? '';
    root.classList.remove('viewer-mode');
    if (s === 'asked') {
      root.replaceChildren(
        el('div', { class: 'center-page' }, words(p('askTitle', { name }), t('askSub'))),
        el('footer', {}, button(t('allowBtn'), () => home.accept(), 'go'), button(t('notNow'), () => home.refuse()))
      );
      return;
    }
    const title = s === 'live' ? t('liveHome', { name }) : s === 'reconnecting' ? t('again') : t('joining');
    root.replaceChildren(
      el('div', { class: 'center-page' }, words(title, t('liveHomeSub'))),
      el('footer', {}, button(t('stop'), () => home.end('home'), 'stop'))
    );
    return;
  }

  lastHomeState = s;
  if (pairHome?.asking && !addedHome) pc.show();

  if (session && helping) {
    if (session.state === 'live' || session.state === 'reconnecting') {
      syncViewer(session);
      return;
    }
    destroyViewer();
    setWinMode('home');
    root.classList.remove('viewer-mode');
    root.replaceChildren(...outgoingStatusScreen(session, helping));
    return;
  }

  destroyViewer();
  setWinMode('home');
  root.classList.remove('viewer-mode');

  if (showSettings) root.replaceChildren(...settingsScreen());
  else if (adding) root.replaceChildren(...addDeviceScreen());
  else if (tab === 'share') root.replaceChildren(...shareTabScreen());
  else root.replaceChildren(...controlTabScreen());
}

async function main() {
  const got = await pc.load();
  size = got.screen;
  login = got.login;
  const c = String(got.locale).slice(0, 2);
  const rawSaved = got.saved ?? {};
  saved = {
    lang: (rawSaved.lang ?? (LANGS.some((l) => l.id === c) ? c : 'en')) as Lang,
    name: rawSaved.name ?? String(got.name).slice(0, 30),
    helpers: rawSaved.helpers ?? [],
    people: rawSaved.people ?? [],
    turn: rawSaved.turn ?? null,
  };
  // Existing phone-only users land on Share this PC; everyone else starts on Control a device.
  tab = saved.helpers.length > 0 && saved.people.length === 0 ? 'share' : 'control';

  const own = process.env.TAPBRIDGE_RELAYS;
  relay = new Relay((u) => new WebSocket(u, 'mqtt') as any, own ? own.split(',') : PUBLIC_RELAYS);
  presence = new Presence(relay);
  presence.onChange = () => {
    // Do not interrupt active text inputs, webcam QR scanning, or live viewer sessions.
    if (home.state !== 'idle' || session || showSettings || adding || tab !== 'control') return;
    draw();
  };

  const info = (): Info => ({ kind: 'windows', ...size, control: true });
  home = new Home(relay, {
    rtc,
    async capture() {
      // The banner goes up first, so the screen is never shared without it.
      pc.begin({ helping: t('liveHome', { name: home.who?.name ?? '' }), stop: t('stop') });
      try {
        const k = Math.min(1, 1920 / size.w);
        const stream = await new Promise<MediaStream>((ok, no) => {
          (window as any).shareScreen = () =>
            navigator.mediaDevices
              .getDisplayMedia({
                audio: false,
                video: { cursor: 'always', frameRate: { ideal: 60, max: 60 }, width: { max: Math.round(size.w * k) }, height: { max: Math.round(size.h * k) } } as MediaTrackConstraints,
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
  home.servers = servers();
  home.onChange = draw;
  relay.onStatus = (on) => {
    if (on) home.announce();
    if (showSettings || (adding && camStream)) return;
    draw();
  };
  pc.onStop(() => home.end('home'));
  pc.onScreen((s) => {
    size = s;
    home.sendInfo();
  });
  pc.onRemoteKey((code, down) => {
    if (!session || viewerRefs?.kind !== 'windows') return;
    if (session.state !== 'live' && session.state !== 'reconnecting') return;
    session.send({ c: 'key', k: code as KeyCode, d: down ? 1 : 0 });
  });
  pc.onCaptureEscape(() => {
    fullControl = false;
    hookActive = false;
    if (viewerRefs && viewerRefs.kind === 'windows') {
      viewerRefs.captureSynced = false;
      session?.send({ c: 'release' });
      syncViewer(viewerRefs.session);
    }
  });
  pc.onBlurRelease(() => {
    if (viewerRefs && viewerRefs.kind === 'windows') {
      viewerRefs.heldButtons.clear();
      session?.send({ c: 'release' });
    }
  });
  pc.onFullscreen((on) => {
    isFullscreen = on;
    if (on) revealChrome(2200);
    else chromeOpen = true;
    if (viewerRefs) syncViewer(viewerRefs.session);
  });
  setInterval(() => {
    relay.tick();
    home.tick();
    session?.tick();
    pairHelper?.tick();
    if (!session) presence.tick();
  }, 1000);
  home.setLinks(saved.helpers);
  presence.setLinks(saved.people);
  relay.start();
  draw();
}
main();
