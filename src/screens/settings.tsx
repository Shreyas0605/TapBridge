import React, { useState } from 'react';
import { Alert, Platform, Text, TextInput, View } from 'react-native';
import { app } from '../state/app';
import type { Link } from '../core/pairing';
import { Button, IconButton, Page } from '../ui/kit';
import { C, S } from '../ui/theme';
import { LangRow } from './start';

export function Settings({ close }: { close: () => void }) {
  const t = app.t;
  const s = app.saved;
  const list = s.role === 'home' ? s.helpers : s.people;
  const [name, setName] = useState(s.name);
  const [url, setUrl] = useState(s.turn?.url ?? '');
  const [user, setUser] = useState(s.turn?.user ?? '');
  const [pass, setPass] = useState(s.turn?.pass ?? '');

  const drop = (l: Link) => {
    const yes = () => {
      const rest = list.filter((x) => x.key !== l.key);
      app.update(s.role === 'home' ? { helpers: rest } : { people: rest });
    };
    if (Platform.OS === 'web') return yes();
    Alert.alert(t('removeQ', { name: l.name }), undefined, [
      { text: t('cancel'), style: 'cancel' },
      { text: t('remove'), style: 'destructive', onPress: yes },
    ]);
  };
  const done = () => {
    app.update({
      name: name.trim() || s.name,
      turn: /^turns?:.+/.test(url.trim()) ? { url: url.trim(), user: user.trim(), pass } : null,
    });
    close();
  };
  const field = (label: string, value: string, set: (v: string) => void, more: object = {}) => (
    <TextInput
      accessibilityLabel={label}
      placeholder={label}
      placeholderTextColor={C.dim}
      value={value}
      onChangeText={set}
      style={S.input}
      autoCorrect={false}
      {...more}
    />
  );
  return (
    <Page
      top={
        <>
          <Text style={S.head}>{t('settings')}</Text>
          <IconButton icon="close" label={t('close')} onPress={close} />
        </>
      }
      bottom={<Button big label={t('save')} onPress={done} />}>
      <Text style={S.head}>{t('language')}</Text>
      <LangRow />
      <Text style={S.head}>{t('yourName')}</Text>
      {field(t('yourName'), name, setName, { maxLength: 30 })}
      {list.length > 0 && <Text style={S.head}>{t(s.role === 'home' ? 'helpers' : 'people')}</Text>}
      {list.map((l) => (
        <View key={l.key} style={[S.card, { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }]}>
          <Text style={[S.head, { flex: 1 }]}>{l.name}</Text>
          <Button kind="plain" label={t('remove')} onPress={() => drop(l)} />
        </View>
      ))}
      {s.role === 'home' && (
        <Button
          kind="plain"
          icon="plus"
          label={t('addHelper')}
          onPress={() => {
            close();
            app.showCode();
          }}
        />
      )}
      <Text style={S.head}>{t('relay')}</Text>
      <Text style={S.body}>{t('relaySub')}</Text>
      {field('turn:host:port', url, setUrl, { autoCapitalize: 'none', keyboardType: 'url' })}
      {url !== '' && field('User', user, setUser, { autoCapitalize: 'none' })}
      {url !== '' && field('Password', pass, setPass, { autoCapitalize: 'none', secureTextEntry: true })}
      <Button
        kind="plain"
        label={t('switchRole')}
        onPress={() => {
          app.update({ role: null });
          close();
        }}
      />
    </Page>
  );
}
