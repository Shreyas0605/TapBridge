import React, { useState } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import Control from '../../modules/tapbridge-control';
import { app } from '../state/app';
import { Button, Icon, IconButton, Page, Qr, Say, Waiting } from '../ui/kit';
import { C, S } from '../ui/theme';

/** Everything on the phone that receives help. Big words, one decision per screen. */
export function HomeScreen({ openSettings }: { openSettings: () => void }) {
  const t = app.t;
  const { state, who } = app.home;
  const name = who?.name ?? '';

  if (state === 'asked') {
    return (
      <Page
        center
        bottom={
          <>
            <Button big label={t('allowBtn')} onPress={() => app.home.accept()} />
            <Button big kind="plain" label={t('notNow')} onPress={() => app.home.refuse()} />
          </>
        }>
        <Say t={t('askTitle', { name })} sub={t('askSub')} />
      </Page>
    );
  }
  if (state === 'starting') {
    return (
      <Page center bottom={<Button big kind="plain" label={t('cancel')} onPress={() => app.home.end('home')} />}>
        <Say t={t('system')} sub={t('systemSub')} />
      </Page>
    );
  }
  if (state !== 'idle') {
    const waiting = state !== 'live';
    return (
      <Page center bottom={<Button big kind="stop" label={t('stop')} onPress={() => app.home.end('home')} />}>
        {waiting && <Waiting />}
        <Say
          t={state === 'connecting' ? t('joining') : state === 'reconnecting' ? t('again') : t('liveHome', { name })}
          sub={t('liveHomeSub')}
        />
      </Page>
    );
  }
  if (app.pairHome) return <Code />;
  if (!app.saved.setupDone || app.saved.helpers.length === 0) return <Setup openSettings={openSettings} />;
  return <Ready openSettings={openSettings} />;
}

function Code() {
  const t = app.t;
  const p = app.pairHome!;
  const { width, height } = useWindowDimensions();
  if (app.justAdded) {
    return (
      <Page center bottom={<Button big label={t('done')} onPress={() => app.closeCode()} />}>
        <Icon name="check" color={C.ok} size={56} />
        <Say t={t('added', { name: app.justAdded.name })} sub={t('readySub')} />
      </Page>
    );
  }
  if (p.asking) {
    return (
      <Page
        center
        bottom={
          <>
            <Button big label={t('yesAdd')} onPress={() => p.accept()} />
            <Button big kind="plain" label={t('no')} onPress={() => p.refuse()} />
          </>
        }>
        <Say t={t('pairAsk', { name: p.asking })} sub={t('pairAskSub', { name: p.asking })} />
      </Page>
    );
  }
  return (
    <Page bottom={<Button big kind="plain" label={t('cancel')} onPress={() => app.closeCode()} />}>
      <Say t={t('scanMe')} sub={t('scanMeSub')} />
      <Qr value={p.code} size={Math.min(width - 48, height * 0.45, 360)} />
      {!app.relay.online && <Text style={[S.body, { color: C.go }]}>{t('connecting')}</Text>}
    </Page>
  );
}

function Setup({ openSettings }: { openSettings: () => void }) {
  const t = app.t;
  const [tried, setTried] = useState(false);
  const paired = app.saved.helpers.length > 0;
  const all = app.access && app.perms && paired;
  return (
    <Page
      top={
        <>
          <Text style={[S.head, { color: C.dim }]}>TapBridge</Text>
          <IconButton icon="gear" label={t('settings')} onPress={openSettings} />
        </>
      }
      bottom={paired ? <Button big label={t('done')} kind={all ? 'go' : 'plain'} onPress={() => app.update({ setupDone: true })} /> : undefined}>
      <Say t={t('setupTitle')} />
      <Step n={1} done={app.access} title={t('s1')} sub={t('s1Sub')}>
        <Button
          label={t('openSettings')}
          onPress={() => {
            setTried(true);
            Control.openAccess();
          }}
        />
        {tried && (
          <View style={{ gap: 8, paddingTop: 8 }}>
            <Text style={[S.body, { color: C.text, fontWeight: '600' }]}>{t('grey')}</Text>
            <Text style={S.body}>{t('greySub')}</Text>
            <Button kind="plain" label={t('openInfo')} onPress={() => Control.openAppInfo()} />
          </View>
        )}
      </Step>
      <Step n={2} done={app.perms} title={t('s2')} sub={t('s2Sub')}>
        <Button label={t('allowBtn')} onPress={() => app.askPerms()} />
      </Step>
      <Step n={3} done={paired} title={t('s3')} sub={t('s3Sub')}>
        <Button label={t('showCode')} onPress={() => app.showCode()} />
      </Step>
    </Page>
  );
}

function Step(p: { n: number; done: boolean; title: string; sub: string; children: React.ReactNode }) {
  return (
    <View style={[S.card, { gap: 12 }]}>
      <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
        <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: p.done ? C.ok : C.line }}>
          {p.done ? <Icon name="check" color={C.bg} size={20} /> : <Text style={{ color: C.text, fontSize: 17, fontWeight: '700' }}>{p.n}</Text>}
        </View>
        <Text style={[S.head, { flex: 1 }, p.done && { color: C.dim }]}>{p.title}</Text>
      </View>
      {!p.done && (
        <>
          <Text style={S.body}>{p.sub}</Text>
          {p.children}
        </>
      )}
    </View>
  );
}

function Ready({ openSettings }: { openSettings: () => void }) {
  const t = app.t;
  const on = app.relay.online;
  return (
    <Page
      center
      top={
        <>
          <Text style={[S.head, { color: C.dim }]}>TapBridge</Text>
          <IconButton icon="gear" label={t('settings')} onPress={openSettings} />
        </>
      }
      bottom={!app.access ? <Button big label={t('openSettings')} onPress={() => Control.openAccess()} /> : undefined}>
      {on ? <Icon name="check" color={C.ok} size={56} /> : <Waiting />}
      <Say t={on ? t('ready') : t('connecting')} sub={app.access ? t('readySub') : t('s1Sub')} />
      <Text style={S.body}>{app.saved.helpers.map((h) => h.name).join(', ')}</Text>
    </Page>
  );
}
