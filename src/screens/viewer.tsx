import React, { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { BackHandler, GestureResponderEvent, Keyboard, KeyboardAvoidingView, Pressable, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { PcKeyboard } from '../components/PcKeyboard';
import { app } from '../state/app';
import type { Command } from '../core/commands';
import { Finger, fit, follow, PhoneTouch, Trackpad } from '../core/touch';
import { LiveTextDiff } from '../core/typing';
import { Video, videoSource } from '../device/rtc';
import { Icon, IconName } from '../ui/kit';
import { C, S } from '../ui/theme';

export function Viewer() {
  const s = app.session!;
  const i = useSafeAreaInsets();
  const t = app.t;
  const [panel, setPanel] = useState<'none' | 'type' | 'pcKeyboard'>('none');
  const [pointing, setPointing] = useState(false);
  const pc = (s.info?.kind ?? app.helping?.kind) === 'windows';
  const send = (c: Command) => s.send(c);

  // When controlling a PC, dismiss and keep the phone's own soft keyboard disabled.
  useEffect(() => {
    if (pc) {
      Keyboard.dismiss();
      if (panel === 'type') setPanel('pcKeyboard');
    } else if (panel === 'pcKeyboard') {
      setPanel('none');
    }
  }, [pc, panel]);

  useEffect(() => {
    // The helper's own Back button works as Back on the other phone.
    const b = BackHandler.addEventListener('hardwareBackPress', () => {
      if (pc && panel === 'pcKeyboard') {
        setPanel('none');
        return true;
      }
      if (!pc) send({ c: 'k', k: 'back' });
      return true;
    });
    return () => b.remove();
  }, [pc, panel]);

  // Ensure any held keys release if the session view unmounts.
  useEffect(() => {
    return () => {
      if (pc) s.send({ c: 'release' });
    };
  }, [pc, s]);

  const toggle = (p: 'type' | 'pcKeyboard') => {
    Keyboard.dismiss();
    setPanel(panel === p ? 'none' : p);
  };

  const body = (
    <View style={{ flex: 1, backgroundColor: '#000', paddingTop: i.top, paddingLeft: i.left, paddingRight: i.right }}>
      <Screen pointing={pointing} />
      {s.state === 'reconnecting' && <Note text={t('again')} />}
      {s.state === 'live' && s.info && !s.info.control && <Note text={t('noTap')} />}
      {!pc && panel === 'type' && <Typing send={send} />}
      {pc && panel === 'pcKeyboard' && <PcKeyboard send={send} onClose={() => setPanel('none')} />}
      <View style={{ backgroundColor: C.bg, paddingBottom: Math.max(i.bottom, 6), paddingTop: 6 }}>
        <View style={{ flexDirection: 'row', width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: 4 }}>
          {pc ? (
            <Tool icon="keys" label={t('kKeys')} on={panel === 'pcKeyboard'} onPress={() => toggle('pcKeyboard')} />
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
    </View>
  );

  // Only Android-to-Android typing uses the phone soft keyboard.
  if (pc) return body;
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: '#000' }}>
      {body}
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
  const diff = useMemo(() => new LiveTextDiff(send), [send]);

  const onChange = (next: string) => {
    setV(next);
    diff.update(next);
  };
  const onEnter = () => {
    send({ c: 'enter' });
    setV('');
    diff.reset('');
  };
  const onClear = () => {
    setV('');
    diff.reset('');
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
        testID="typing"
        value={v}
        onChangeText={onChange}
        onKeyPress={(e) => {
          if (e.nativeEvent.key === 'Backspace' && v.length === 0) send({ c: 'del' });
        }}
        onSubmitEditing={onEnter}
        submitBehavior="submit"
        returnKeyType="send"
        maxLength={4000}
        accessibilityLabel={t('typeHere')}
        placeholder={t('typeHere')}
        placeholderTextColor={C.dim}
        style={[S.input, { flex: 1, minWidth: 0, backgroundColor: C.bg, paddingVertical: 10, fontSize: 16 }]}
      />
      {small('del', 'Backspace', () => send({ c: 'del' }))}
      {small('enter', 'Enter', onEnter)}
      {v.length > 0 && (
        <Pressable accessibilityRole="button" onPress={onClear} style={{ height: 46, paddingHorizontal: 12, borderRadius: 10, backgroundColor: C.line, justifyContent: 'center' }}>
          <Text style={{ color: C.text, fontWeight: '600', fontSize: 14 }}>{t('close')}</Text>
        </Pressable>
      )}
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
  const rafRef = useRef<number | null>(null);
  const info = s.info ?? { kind: 'android' as const, w: 9, h: 20, control: true };
  const pc = info.kind === 'windows';
  const base = view.w ? fit(view, info.w, info.h) : { w: 0, h: 0 };
  const size = useRef(base);
  size.current = base;

  // Throttle only visual cursor re-renders to display vsync; network commands go immediately!
  const scheduleRedraw = () => {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      redraw();
    });
  };
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const phone = useMemo(() => new PhoneTouch(() => size.current, (c) => s.send(c)), [s]);
  const pad = useMemo(() => new Trackpad(() => size.current, (c) => s.send(c), scheduleRedraw), [s]);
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
