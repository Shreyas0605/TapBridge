import React, { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { BackHandler, GestureResponderEvent, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { app } from '../state/app';
import type { Command, PcKey } from '../core/commands';
import { Finger, fit, follow, PhoneTouch, Trackpad } from '../core/touch';
import { Video, videoSource } from '../device/rtc';
import { Icon, IconName } from '../ui/kit';
import { C, S } from '../ui/theme';

const PC_KEYS: { k: PcKey; label: string }[] = [
  { k: 'win', label: 'Win' }, { k: 'esc', label: 'Esc' }, { k: 'tab', label: 'Tab' }, { k: 'alttab', label: 'Alt+Tab' },
  { k: 'desktop', label: 'Desktop' }, { k: 'copy', label: 'Copy' }, { k: 'paste', label: 'Paste' }, { k: 'undo', label: 'Undo' },
  { k: 'selectall', label: 'Select all' }, { k: 'delete', label: 'Delete' }, { k: 'up', label: '↑' }, { k: 'down', label: '↓' },
  { k: 'left', label: '←' }, { k: 'right', label: '→' }, { k: 'closewin', label: 'Close window' }, { k: 'taskmgr', label: 'Task Manager' },
];

export function Viewer() {
  const s = app.session!;
  const i = useSafeAreaInsets();
  const t = app.t;
  const [panel, setPanel] = useState<'none' | 'type' | 'keys'>('none');
  const [pointing, setPointing] = useState(false);
  const pc = s.info?.kind === 'windows';
  const send = (c: Command) => s.send(c);

  useEffect(() => {
    // The helper's own Back button works as Back on the other phone.
    const b = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!pc) send({ c: 'k', k: 'back' });
      return true;
    });
    return () => b.remove();
  }, [pc]);

  const toggle = (p: 'type' | 'keys') => {
    if (panel === p) Keyboard.dismiss();
    setPanel(panel === p ? 'none' : p);
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, backgroundColor: '#000', paddingTop: i.top, paddingLeft: i.left, paddingRight: i.right }}>
      <Screen pointing={pointing} />
      {s.state === 'reconnecting' && <Note text={t('again')} />}
      {s.state === 'live' && s.info && !s.info.control && <Note text={t('noTap')} />}
      {panel === 'type' && <Typing send={send} />}
      {panel === 'keys' && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" style={{ flexGrow: 0, backgroundColor: C.card }} contentContainerStyle={{ gap: 8, padding: 8 }}>
          {PC_KEYS.map(({ k, label }) => (
            <Pressable key={k} accessibilityRole="button" onPress={() => send({ c: 'k', k })} style={({ pressed }) => ({ backgroundColor: pressed ? C.go : C.line, borderRadius: 10, minHeight: 44, minWidth: 48, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' })}>
              <Text style={{ color: C.text, fontSize: 15, fontWeight: '600' }}>{label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      <View style={{ backgroundColor: C.bg, paddingBottom: Math.max(i.bottom, 6), paddingTop: 6 }}>
        <View style={{ flexDirection: 'row', width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: 4 }}>
          {pc ? (
            <>
              <Tool icon="keys" label={t('kKeys')} on={panel === 'keys'} onPress={() => toggle('keys')} />
              <Tool icon="type" label={t('kType')} on={panel === 'type'} onPress={() => toggle('type')} />
            </>
          ) : (
            <>
              <Tool icon="back" label={t('kBack')} onPress={() => send({ c: 'k', k: 'back' })} />
              <Tool icon="home" label={t('kHome')} onPress={() => send({ c: 'k', k: 'home' })} />
              <Tool icon="recents" label={t('kRecents')} onPress={() => send({ c: 'k', k: 'recents' })} />
              <Tool icon="bell" label={t('kAlerts')} onPress={() => send({ c: 'k', k: 'notifications' })} />
              <Tool icon="type" label={t('kType')} on={panel === 'type'} onPress={() => toggle('type')} />
              <Tool icon="point" label={t('kPoint')} on={pointing} onPress={() => setPointing(!pointing)} />
            </>
          )}
          <Tool icon="mic" label={t('kTalk')} on={s.voiceOn} onPress={() => app.talk(!s.voiceOn)} />
          <Tool icon="close" label={t('kEnd')} stop onPress={() => app.leave()} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

function Tool(p: { icon: IconName; label: string; on?: boolean; stop?: boolean; onPress: () => void }) {
  const ink = p.on ? C.onGo : C.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={p.label}
      accessibilityState={{ selected: !!p.on }}
      onPress={p.onPress}
      style={({ pressed }) => ({ flex: 1, minHeight: 54, borderRadius: 12, alignItems: 'center', justifyContent: 'center', gap: 2, backgroundColor: p.stop ? C.stop : p.on ? C.go : pressed ? C.line : 'transparent' })}>
      <Icon name={p.icon} color={ink} size={22} />
      <Text numberOfLines={1} style={{ color: ink, fontSize: 11, lineHeight: 16 }}>{p.label}</Text>
    </Pressable>
  );
}

const Note = ({ text }: { text: string }) => (
  <Text style={[S.body, { color: C.go, backgroundColor: C.card, textAlign: 'center', padding: 10, fontSize: 14, lineHeight: 21 }]}>{text}</Text>
);

function Typing({ send }: { send: (c: Command) => void }) {
  const t = app.t;
  const [v, setV] = useState('');
  const go = () => {
    if (v) send({ c: 'txt', v });
    setV('');
  };
  const small = (icon: IconName, label: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ width: 46, height: 46, borderRadius: 10, backgroundColor: C.line, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={22} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', gap: 8, padding: 8, backgroundColor: C.card, alignItems: 'center' }}>
      <TextInput
        autoFocus
        value={v}
        onChangeText={setV}
        onSubmitEditing={go}
        submitBehavior="submit"
        returnKeyType="send"
        maxLength={4000}
        accessibilityLabel={t('typeHere')}
        placeholder={t('typeHere')}
        placeholderTextColor={C.dim}
        style={[S.input, { flex: 1, minWidth: 0, backgroundColor: C.bg, paddingVertical: 10, fontSize: 16 }]}
      />
      {small('del', 'Backspace', () => send({ c: 'del' }))}
      {small('enter', 'Enter', () => send({ c: 'enter' }))}
      <Pressable accessibilityRole="button" onPress={go} style={{ height: 46, paddingHorizontal: 14, borderRadius: 10, backgroundColor: C.go, justifyContent: 'center' }}>
        <Text style={{ color: C.onGo, fontWeight: '700', fontSize: 15 }}>{t('send')}</Text>
      </Pressable>
    </View>
  );
}

/** The other device's screen, and the fingers on it. */
function Screen({ pointing }: { pointing: boolean }) {
  const s = app.session!;
  const [view, setView] = useState({ w: 0, h: 0 });
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const area = useRef<React.ComponentRef<typeof View>>(null);
  const origin = useRef({ x: 0, y: 0 });
  const info = s.info ?? { kind: 'android' as const, w: 9, h: 20, control: true };
  const pc = info.kind === 'windows';
  const base = view.w ? fit(view, info.w, info.h) : { w: 0, h: 0 };
  const size = useRef(base);
  size.current = base;

  const phone = useMemo(() => new PhoneTouch(() => size.current, (c) => s.send(c)), [s]);
  const pad = useMemo(() => new Trackpad(() => size.current, (c) => s.send(c), redraw), [s]);
  const touch = pc ? pad : phone;
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopTimer = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  useEffect(() => stopTimer, []);

  const zoom = pc ? pad.zoom : 1;
  const pic = { w: base.w * zoom, h: base.h * zoom };
  const at = follow(view, pic, pad.x, pad.y);

  const read = (e: GestureResponderEvent): Finger[] => {
    const list = e.nativeEvent.touches.length ? e.nativeEvent.touches : [e.nativeEvent];
    // On a phone, positions count from the corner of the picture itself.
    const dx = origin.current.x + (pc ? 0 : at.left);
    const dy = origin.current.y + (pc ? 0 : at.top);
    return list.map((v) => ({ id: Number(v.identifier) || 0, x: v.pageX - dx, y: v.pageY - dy }));
  };
  const point = (e: GestureResponderEvent) => {
    const f = read(e)[0];
    if (f) s.send({ c: 'point', x: Math.min(1, Math.max(0, f.x / base.w)), y: Math.min(1, Math.max(0, f.y / base.h)) });
  };
  const measure = () => area.current?.measureInWindow((x, y) => (origin.current = { x, y }));

  return (
    <View
      ref={area}
      style={{ flex: 1, overflow: 'hidden' }}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setView({ w: width, h: height });
        measure();
      }}
      accessibilityLabel={app.helping?.name}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        if (pointing && !pc) return point(e);
        touch.start(read(e), Date.now());
        stopTimer();
        timer.current = setInterval(() => touch.tick(Date.now()), 50);
      }}
      onResponderMove={(e) => (pointing && !pc ? point(e) : touch.move(read(e), Date.now()))}
      onResponderRelease={() => {
        stopTimer();
        if (!pointing || pc) touch.end(Date.now());
      }}
      onResponderTerminate={() => {
        stopTimer();
        touch.cancel();
      }}>
      {s.stream && view.w > 0 && (
        <View pointerEvents="none" style={{ position: 'absolute', left: at.left, top: at.top, width: pic.w, height: pic.h }}>
          <Video {...(videoSource(s.stream) as any)} objectFit="contain" style={{ width: pic.w, height: pic.h }} />
          {pc && (
            <Svg width={26} height={26} viewBox="0 0 24 24" style={{ position: 'absolute', left: pad.x * pic.w - 3, top: pad.y * pic.h - 2 }}>
              <Path d="M3 2l16 9-7 1.600L8.500 19z" fill="#fff" stroke="#000" strokeWidth={1.5} />
            </Svg>
          )}
        </View>
      )}
    </View>
  );
}
