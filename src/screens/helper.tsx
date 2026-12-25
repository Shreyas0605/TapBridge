import { CameraView, useCameraPermissions } from 'expo-camera';
import React, { useEffect, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { app, LINK_PAGE } from '../state/app';
import type { Link } from '../core/pairing';
import { Key, Lang, text } from '../ui/i18n';
import { Button, Icon, IconButton, Page, Say, Waiting } from '../ui/kit';
import { C, S } from '../ui/theme';
import { Viewer } from './viewer';

export function HelperScreen({ openSettings }: { openSettings: () => void }) {
  const [adding, setAdding] = useState(false);
  if (app.session) return <Session />;
  if (adding) return <Scan close={() => (app.closeScan(), setAdding(false))} />;
  return <People add={() => setAdding(true)} openSettings={openSettings} />;
}

function People(p: { add: () => void; openSettings: () => void }) {
  const t = app.t;
  const { people } = app.saved;
  return (
    <Page
      top={
        <>
          <Text style={[S.head, { color: C.dim }]}>TapBridge</Text>
          <IconButton icon="gear" label={t('settings')} onPress={p.openSettings} />
        </>
      }
      bottom={<Button big icon="plus" kind={people.length ? 'plain' : 'go'} label={t('add')} onPress={p.add} />}>
      <Say t={people.length ? t('people') : t('empty')} sub={people.length ? undefined : t('emptySub')} />
      {people.map((l) => {
        const open = app.presence.isOpen(l.key);
        return (
          <View key={l.key} style={[S.card, { gap: 14 }]}>
            <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
              <Icon name={l.kind === 'windows' ? 'pc' : 'phone'} color={open ? C.ok : C.dim} size={30} />
              <View style={{ flex: 1 }}>
                <Text style={S.head}>{l.name}</Text>
                <Text style={[S.body, open && { color: C.ok }]}>{open ? t('openNow') : t('notOpen')}</Text>
              </View>
            </View>
            <Button label={t('connect')} onPress={() => app.help(l)} />
          </View>
        );
      })}
      {!app.relay.online && <Text style={S.body}>{t('connecting')}</Text>}
    </Page>
  );
}

function Scan({ close }: { close: () => void }) {
  const t = app.t;
  const [perm, ask] = useCameraPermissions();
  const [bad, setBad] = useState(false);
  const p = app.pairHelper;

  // The iPhone simulator has no camera, so only the automatic test build carries a code.
  // In every other build this is empty and does nothing.
  useEffect(() => {
    const code = process.env.EXPO_PUBLIC_TEST_CODE;
    if (code) app.scanned(code);
  }, []);

  if (app.justAdded) {
    return (
      <Page center bottom={<Button big label={t('done')} onPress={close} />}>
        <Icon name="check" color={C.ok} size={56} />
        <Say t={app.justAdded.name} sub={t('people')} />
      </Page>
    );
  }
  if (p) {
    const failed = p.state !== 'asking' && p.state !== 'paired';
    return (
      <Page
        center
        bottom={
          <>
            {failed && <Button big label={t('retry')} onPress={() => app.closeScan()} />}
            <Button big kind="plain" label={t('cancel')} onPress={close} />
          </>
        }>
        {!failed && <Waiting />}
        <Say t={t(p.state === 'refused' ? 'pairNo' : p.state === 'timeout' ? 'pairLate' : 'waitPair')} />
      </Page>
    );
  }
  return (
    <Page
      bottom={
        <>
          {perm && !perm.granted && (
            <Button big label={t('allowBtn')} onPress={() => (perm.canAskAgain ? ask() : Linking.openSettings())} />
          )}
          <Button big kind="plain" label={t('cancel')} onPress={close} />
        </>
      }>
      <Say t={t('scanTitle')} sub={perm?.granted ? t('emptySub') : t('camera')} />
      {perm?.granted && (
        <View style={{ width: '100%', maxWidth: 420, aspectRatio: 1, borderRadius: 14, overflow: 'hidden', backgroundColor: C.card }}>
          <CameraView
            style={{ flex: 1 }}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => setBad(!app.scanned(data))}
          />
        </View>
      )}
      {bad && <Text style={[S.body, { color: C.go }]}>{t('badCode')}</Text>}
    </Page>
  );
}

function sendLink(l: Link) {
  // In the language that the other phone uses.
  const words = text((l.lang as Lang) ?? 'en', 'message', { url: `${LINK_PAGE}?l=${l.lang ?? 'en'}` });
  Linking.openURL('https://wa.me/?text=' + encodeURIComponent(words)).catch(() => {});
}

function Session() {
  const t = app.t;
  const s = app.session!;
  const l = app.helping!;
  const name = l.name;
  if (s.state === 'live' || s.state === 'reconnecting') return <Viewer />;
  if (s.state === 'ended') {
    const words: Record<string, Key> = {
      refused: 'endRefused', home: 'endHome', lost: 'endLost', noroute: 'endRoute',
      nocapture: 'endCapture', busy: 'endBusy', noanswer: 'endNoAnswer', error: 'endError',
    };
    return (
      <Page
        center
        bottom={
          <>
            <Button big label={t('retry')} onPress={() => app.help(l)} />
            <Button big kind="plain" label={t('close')} onPress={() => app.leave()} />
          </>
        }>
        <Say t={t(words[s.why ?? 'error'] ?? 'endError', { name })} sub={s.why === 'noroute' ? t('endRouteSub') : undefined} />
      </Page>
    );
  }
  const asking = s.state === 'asking';
  return (
    <Page
      center
      bottom={
        <>
          {asking && l.kind !== 'windows' && <Button big label={t('sendLink')} onPress={() => sendLink(l)} />}
          <Button big kind="plain" label={t('cancel')} onPress={() => app.leave()} />
        </>
      }>
      <Waiting />
      <Say
        t={asking ? t('asking', { name }) : s.state === 'accepted' ? t('accepted', { name }) : t('joining')}
        sub={asking ? t(l.kind === 'windows' ? 'askingPcSub' : 'askingSub') : s.state === 'accepted' && l.kind !== 'windows' ? t('acceptedSub') : undefined}
      />
      {!app.relay.online && <Text style={[S.body, { color: C.go }]}>{t('offline')}</Text>}
    </Page>
  );
}
