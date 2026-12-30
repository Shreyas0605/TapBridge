import React, { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AppState, GestureResponderEvent, Keyboard, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { Command, PcKey } from '../core/commands';
import { hitTestVkb, layoutVkb, VirtualKeyboard, VKB_ROWS, VkbLayer, VkbTouch } from '../core/vkb';
import { C } from '../ui/theme';

const QUICK_SHORTCUTS: { k: PcKey; label: string }[] = [
  { k: 'alttab', label: 'Alt+Tab' },
  { k: 'desktop', label: 'Win+D' },
  { k: 'taskmgr', label: 'Task Mgr' },
  { k: 'copy', label: 'Copy' },
  { k: 'paste', label: 'Paste' },
  { k: 'cut', label: 'Cut' },
  { k: 'undo', label: 'Undo' },
  { k: 'selectall', label: 'All' },
  { k: 'closewin', label: 'Alt+F4' },
];

const GAP = 3;

export function PcKeyboard({
  send,
  onClose,
}: {
  send: (cmd: Command) => void;
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const [layer, setLayer] = useState<VkbLayer>('main');
  const [gridSize, setGridSize] = useState({ w: 0, h: 0 });
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const gridRef = useRef<React.ComponentRef<typeof View>>(null);
  const originRef = useRef({ x: 0, y: 0 });
  const measuredRef = useRef(false);

  const vkb = useMemo(() => new VirtualKeyboard(send, redraw), [send]);

  // Ensure the phone's own soft keyboard stays dismissed while this custom PC keyboard is open.
  useEffect(() => {
    Keyboard.dismiss();
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') vkb.releaseAll();
    });
    return () => {
      sub.remove();
      vkb.releaseAll();
    };
  }, [vkb]);

  const rows = VKB_ROWS[layer];
  const rects = useMemo(
    () => layoutVkb(rows, gridSize.w, gridSize.h, GAP),
    [rows, gridSize.w, gridSize.h]
  );
  const rectsRef = useRef(rects);
  rectsRef.current = rects;

  const hit = (x: number, y: number) => hitTestVkb(rectsRef.current, x, y);

  const measure = () => {
    gridRef.current?.measureInWindow((x, y) => {
      if (Number.isFinite(x) && Number.isFinite(y)) {
        originRef.current = { x, y };
        measuredRef.current = true;
      }
    });
  };

  const readTouches = (e: GestureResponderEvent, excludeEnded = false): VkbTouch[] => {
    const native = e.nativeEvent;
    const endedIds = new Set<number>();
    if (excludeEnded && Array.isArray(native.changedTouches)) {
      for (const ct of native.changedTouches) {
        const id = Number(ct.identifier);
        if (Number.isFinite(id)) endedIds.add(id);
      }
    }
    const rawList = Array.isArray(native.touches) ? native.touches : [];
    const list = rawList.length || excludeEnded ? rawList : [native];
    const ox = originRef.current.x;
    const oy = originRef.current.y;
    const out: VkbTouch[] = [];
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      const id = Number.isFinite(Number(t.identifier)) ? Number(t.identifier) : i;
      if (excludeEnded && endedIds.has(id)) continue;
      // Prefer measured window coords for reliable multi-touch; fall back to locationX/Y before first measure.
      const x = measuredRef.current ? t.pageX - ox : t.locationX;
      const y = measuredRef.current ? t.pageY - oy : t.locationY;
      out.push({ id, x, y });
    }
    return out;
  };

  const kbHeight = landscape ? Math.min(200, Math.max(150, height * 0.44)) : Math.min(260, Math.max(215, height * 0.31));
  const chord = vkb.chordLabel;
  const shifted = vkb.shifted;

  return (
    <View style={st.shell}>
      {/* Compact top bar: Fn layer toggle, live active keys badge, quick shortcuts, hide */}
      <View style={st.topRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Function keys"
          accessibilityState={{ selected: layer === 'fn' }}
          onPress={() => {
            vkb.releaseAll();
            setLayer(layer === 'main' ? 'fn' : 'main');
          }}
          style={[st.chip, layer === 'fn' && st.chipOn]}>
          <Text style={[st.chipTxt, layer === 'fn' && st.chipTxtOn]}>Fn</Text>
        </Pressable>

        {chord.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Release held keys: ${chord}`}
            onPress={() => vkb.releaseAll()}
            style={st.chordBadge}>
            <Text numberOfLines={1} style={st.chordTxt}>{chord}</Text>
          </Pressable>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ flex: 1 }}
            contentContainerStyle={{ gap: 5, alignItems: 'center', paddingRight: 4 }}>
            {QUICK_SHORTCUTS.map(({ k, label }) => (
              <Pressable
                key={k}
                accessibilityRole="button"
                onPress={() => send({ c: 'k', k })}
                style={({ pressed }) => [st.chip, pressed && st.chipOn]}>
                <Text style={st.chipTxt}>{label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Hide keyboard"
          onPress={() => {
            vkb.releaseAll();
            onClose();
          }}
          style={st.chip}>
          <Text style={st.chipTxt}>Hide</Text>
        </Pressable>
      </View>

      {/* Single multi-touch responder surface for true N-key rollover */}
      <View
        ref={gridRef}
        style={[st.grid, { height: kbHeight }]}
        onLayout={(e) => {
          const { width: w, height: h } = e.nativeEvent.layout;
          setGridSize({ w, h });
          measure();
        }}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => {
          measure();
          vkb.updateTouches(readTouches(e), hit, Date.now());
        }}
        onResponderMove={(e) => {
          vkb.updateTouches(readTouches(e), hit, Date.now());
        }}
        onTouchEnd={(e) => {
          vkb.updateTouches(readTouches(e, true), hit, Date.now());
        }}
        onResponderRelease={() => {
          vkb.updateTouches([], hit, Date.now());
        }}
        onResponderTerminate={() => {
          vkb.releaseAll();
        }}>
        {rects.map((r) => {
          const { key } = r;
          const down = vkb.isPhysicallyDown(key.code);
          const mode = vkb.modMode(key.code);
          const active = vkb.isActive(key.code);
          const bg =
            down
              ? C.go
              : mode === 'locked'
                ? '#d98f00'
                : mode === 'latched'
                  ? '#5c4308'
                  : key.kind === 'mod' || key.kind === 'act' || key.kind === 'fn'
                    ? '#232926'
                    : '#171c1a';
          const border = active ? C.go : '#2c3330';
          const ink = down ? C.onGo : active ? C.go : C.text;
          const displayLabel = shifted && key.shift ? key.shift : key.label;
          const isSmallText = displayLabel.length > 2;

          return (
            <View
              key={`${layer}-${r.row}-${r.col}-${key.code}`}
              pointerEvents="none"
              style={[
                st.key,
                {
                  left: r.x,
                  top: r.y,
                  width: r.w,
                  height: r.h,
                  backgroundColor: bg,
                  borderColor: border,
                },
              ]}>
              {key.shift && !shifted && (
                <Text style={st.shiftHint} numberOfLines={1}>{key.shift}</Text>
              )}
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[
                  st.keyTxt,
                  isSmallText && st.keyTxtSmall,
                  { color: ink },
                ]}>
                {displayLabel}
              </Text>
              {mode === 'locked' && <View style={st.lockDot} />}
            </View>
          );
        })}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  shell: {
    backgroundColor: '#0c0f0e',
    borderTopWidth: 1,
    borderTopColor: '#242b28',
    paddingHorizontal: 4,
    paddingTop: 5,
    paddingBottom: 4,
    gap: 5,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 30,
  },
  chip: {
    height: 28,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: '#1d2320',
    borderWidth: 1,
    borderColor: '#2c3330',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: {
    backgroundColor: C.go,
    borderColor: C.go,
  },
  chipTxt: {
    color: C.text,
    fontSize: 12,
    fontWeight: '600',
  },
  chipTxtOn: {
    color: C.onGo,
    fontWeight: '700',
  },
  chordBadge: {
    flex: 1,
    height: 28,
    borderRadius: 8,
    paddingHorizontal: 10,
    backgroundColor: '#2b2207',
    borderWidth: 1,
    borderColor: C.go,
    justifyContent: 'center',
  },
  chordTxt: {
    color: C.go,
    fontSize: 12,
    fontWeight: '700',
  },
  grid: {
    position: 'relative',
    width: '100%',
    overflow: 'hidden',
  },
  key: {
    position: 'absolute',
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 1,
  },
  keyTxt: {
    fontSize: 13,
    fontWeight: '600',
  },
  keyTxtSmall: {
    fontSize: 10,
    fontWeight: '700',
  },
  shiftHint: {
    position: 'absolute',
    top: 1,
    right: 3,
    fontSize: 7,
    color: C.dim,
    lineHeight: 9,
  },
  lockDot: {
    position: 'absolute',
    top: 3,
    right: 3,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: C.bg,
  },
});
