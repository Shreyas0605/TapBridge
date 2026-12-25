import { getRandomValues } from 'expo-crypto';
import { getLocales } from 'expo-localization';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import nacl from 'tweetnacl';
import Control from '../../modules/tapbridge-control';
import type { Command } from '../core/commands';
import { HelperSession, Presence } from '../core/helper';
import { Home } from '../core/home';
import { Link, PairAsHelper, PairAsHome, readCode } from '../core/pairing';
import { IceServer, STUN } from '../core/peer';
import { PUBLIC_RELAYS, Relay } from '../core/relay';
import { captureScreen, rtc } from '../device/rtc';
import { load, save } from '../device/store';
import { Key, Lang, LANGS, text } from '../ui/i18n';

nacl.setPRNG((out, n) => {
  const b = new Uint8Array(n);
  getRandomValues(b);
  for (let i = 0; i < n; i++) out[i] = b[i];
});

/** The page the WhatsApp link opens. It has nothing secret in it: it only opens the app. */
export const LINK_PAGE = 'https://shreyas0605.github.io/tapbridge/';

export interface Turn {
  url: string;
  user: string;
  pass: string;
}
interface Saved {
  lang: Lang;
  role: 'home' | 'helper' | null;
  name: string;
  /** People who may help on this phone. */
  helpers: Link[];
  /** People this phone helps. */
  people: Link[];
  turn: Turn | null;
  setupDone: boolean;
}

export const canBeHome = Platform.OS !== 'ios';

const phoneLang = (): Lang => {
  const c = getLocales()[0]?.languageCode;
  return LANGS.some((l) => l.id === c) ? (c as Lang) : 'en';
};

class App {
  saved: Saved = {
    lang: phoneLang(), role: null, name: '', helpers: [], people: [], turn: null, setupDone: false,
    ...(load() ?? {}),
  };
  relay = new Relay((u) => new WebSocket(u, 'mqtt') as any, relays());
  home: Home;
  presence = new Presence(this.relay);
  session: HelperSession | null = null;
  helping: Link | null = null;
  pairHome: PairAsHome | null = null;
  pairHelper: PairAsHelper | null = null;
  justAdded: Link | null = null;
  access = false;
  perms = false;

  private version = 0;
  private watchers = new Set<() => void>();

  constructor() {
    this.home = new Home(this.relay, {
      rtc,
      capture: () => {
        const s = Control.screen();
        return captureScreen(Math.max(s.w, s.h));
      },
      info: () => ({ kind: 'android', ...(canBeHome ? Control.screen() : { w: 1, h: 1 }), control: this.access }),
      run: (c) => runCommand(c),
      begin: (l) =>
        Control.begin({
          helping: this.t('liveHome', { name: l.name }),
          stop: this.t('stop'),
          note: this.t('liveHomeSub'),
        }),
      finish: () => Control.end(),
      voice: (on) => Control.speaker(on),
    });
    const poke = () => this.changed();
    this.home.onChange = poke;
    this.presence.onChange = poke;
    this.relay.onStatus = (on) => {
      if (on) this.greet();
      poke();
    };
    if (canBeHome) this.recheck();
    Control.addListener('onTick', () => this.tick());
    Control.addListener('onStop', () => this.home.end('home'));
    Control.addListener('onScreen', () => this.home.sendInfo());
    Control.addListener('onAccess', () => {
      this.recheck();
      this.home.sendInfo();
    });
    setInterval(() => this.tick(), 1000);
    AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      if (canBeHome) this.recheck();
      this.relay.wake();
      this.greet();
    });
    this.wire();
    this.relay.start();
  }

  t = (key: Key, vars?: Record<string, string>) => text(this.saved.lang, key, vars);

  subscribe = (f: () => void) => {
    this.watchers.add(f);
    return () => void this.watchers.delete(f);
  };
  snapshot = () => this.version;
  private changed() {
    this.version++;
    this.watchers.forEach((f) => f());
  }

  update(p: Partial<Saved>) {
    this.saved = { ...this.saved, ...p };
    save(this.saved);
    this.wire();
    this.changed();
  }

  private wire() {
    const { role, helpers, people } = this.saved;
    this.home.servers = this.servers();
    this.home.setLinks(role === 'home' ? helpers : []);
    this.presence.setLinks(role === 'helper' ? people : []);
  }

  private servers(): IceServer[] {
    const t = this.saved.turn;
    return t?.url ? [...STUN, { urls: t.url, username: t.user, credential: t.pass }] : STUN;
  }

  private greet() {
    if (this.saved.role === 'home') this.home.announce();
  }

  private tick() {
    this.relay.tick();
    this.home.tick();
    this.session?.tick();
    this.pairHelper?.tick();
    if (this.saved.role === 'helper' && !this.session) this.presence.tick();
  }

  /** Looks again at what the owner has switched on in Android's settings. */
  recheck() {
    this.access = Control.access();
    if (Platform.OS === 'android') {
      const P = PermissionsAndroid.PERMISSIONS;
      Promise.all([
        PermissionsAndroid.check(P.RECORD_AUDIO),
        Number(Platform.Version) < 33 ? true : PermissionsAndroid.check(P.POST_NOTIFICATIONS),
      ]).then(([a, b]) => {
        this.perms = a && b;
        this.changed();
      });
    }
    this.changed();
  }

  async askPerms() {
    if (Platform.OS === 'android') {
      const P = PermissionsAndroid.PERMISSIONS;
      const want = Number(Platform.Version) < 33 ? [P.RECORD_AUDIO] : [P.RECORD_AUDIO, P.POST_NOTIFICATIONS];
      const got = await PermissionsAndroid.requestMultiple(want);
      if (Object.values(got).includes('never_ask_again')) Control.openAppInfo();
    } else this.perms = true;
    this.recheck();
  }

  // ---- pairing ----

  showCode() {
    this.closeCode();
    const p = new PairAsHome(this.relay, { name: this.saved.name, kind: 'android', lang: this.saved.lang });
    this.pairHome = p;
    p.onChange = () => this.changed();
    p.onPaired = (l) => {
      this.justAdded = l;
      this.update({ helpers: [...this.saved.helpers, l] });
    };
    this.changed();
  }

  closeCode() {
    const p = this.pairHome;
    this.pairHome = null;
    this.justAdded = null;
    // Stay reachable briefly in case the helper missed the reply.
    if (p) setTimeout(() => p.close(), 15_000);
    this.changed();
  }

  /** Returns false when the code is not one of ours. */
  scanned(raw: string): boolean {
    if (this.pairHelper) return true;
    const code = readCode(raw);
    if (!code) return false;
    const p = new PairAsHelper(this.relay, code, this.saved.name);
    this.pairHelper = p;
    p.onChange = () => this.changed();
    p.onPaired = (l) => {
      this.justAdded = l;
      this.update({ people: [...this.saved.people, l] });
    };
    this.changed();
    return true;
  }

  closeScan() {
    this.pairHelper?.close();
    this.pairHelper = null;
    this.justAdded = null;
    this.changed();
  }

  // ---- helping ----

  help(l: Link) {
    this.session?.end();
    this.helping = l;
    this.session = new HelperSession(this.relay, rtc, l, this.servers());
    this.session.onChange = () => this.changed();
    this.changed();
  }

  leave() {
    if (this.session?.state !== 'ended') this.session?.end();
    Control.speaker(false);
    this.session = null;
    this.helping = null;
    this.changed();
  }

  async talk(on: boolean) {
    if (!this.session) return;
    if (Platform.OS === 'android' && on) Control.speaker(true);
    await this.session.setVoice(on);
    Control.speaker(!!this.session?.voiceOn);
    this.changed();
  }
}

function runCommand(c: Command) {
  if (c.c === 'g') Control.gesture(c.s);
  else if (c.c === 'k') Control.key(c.k);
  else if (c.c === 'txt') Control.type(c.v);
  else if (c.c === 'del') Control.erase();
  else if (c.c === 'enter') Control.enter();
  else if (c.c === 'point') Control.point(c.x, c.y);
}

/** Tests can point the app at a private relay by building with EXPO_PUBLIC_RELAYS set. */
function relays(): string[] {
  const own = process.env.EXPO_PUBLIC_RELAYS;
  return own ? own.split(',') : PUBLIC_RELAYS;
}

export const app = new App();

// The browser build is only a preview for development. This lets the preview test drive it.
if (Platform.OS === 'web') (globalThis as any).tapbridge = app;
