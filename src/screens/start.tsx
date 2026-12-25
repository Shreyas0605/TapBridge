import React, { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { app, canBeHome } from '../state/app';
import { LANGS } from '../ui/i18n';
import { Button, Icon, IconName, Page, Say } from '../ui/kit';
import { C, S } from '../ui/theme';

export function LangRow() {
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {LANGS.map((l) => {
        const on = l.id === app.saved.lang;
        return (
          <Pressable
            key={l.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => app.update({ lang: l.id })}
            style={{ minHeight: 48, paddingHorizontal: 18, borderRadius: 24, justifyContent: 'center', backgroundColor: on ? C.text : C.card }}>
            <Text style={{ color: on ? C.bg : C.text, fontSize: 17, lineHeight: 26, fontWeight: '600' }}>{l.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Choice(p: { icon: IconName; title: string; sub: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={p.onPress} style={({ pressed }) => [S.card, { flexDirection: 'row', gap: 16, minHeight: 104, alignItems: 'center' }, pressed && { backgroundColor: C.line }]}>
      <Icon name={p.icon} color={C.go} size={32} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={S.head}>{p.title}</Text>
        <Text style={S.body}>{p.sub}</Text>
      </View>
    </Pressable>
  );
}

export function Start() {
  const [role, setRole] = useState<'home' | 'helper' | null>(null);
  const [name, setName] = useState(app.saved.name);
  const t = app.t;
  if (!role) {
    return (
      <Page>
        <LangRow />
        <View style={{ height: 6 }} />
        <Say t={t('whatFor')} />
        {canBeHome && <Choice icon="phone" title={t('roleHome')} sub={t('roleHomeSub')} onPress={() => setRole('home')} />}
        <Choice icon="point" title={t('roleHelper')} sub={t('roleHelperSub')} onPress={() => setRole('helper')} />
        {!canBeHome && <Text style={S.body}>{t('iosHome')}</Text>}
      </Page>
    );
  }
  const go = () => name.trim() && app.update({ role, name: name.trim() });
  return (
    <Page
      bottom={
        <>
          <Button big label={t('next')} disabled={!name.trim()} onPress={go} />
          <Button kind="plain" label={t('cancel')} onPress={() => setRole(null)} />
        </>
      }>
      <Say t={t('yourName')} sub={t('nameHint')} />
      <TextInput
        autoFocus
        testID="name"
        accessibilityLabel={t('yourName')}
        value={name}
        onChangeText={setName}
        maxLength={30}
        returnKeyType="done"
        onSubmitEditing={go}
        placeholder={role === 'home' ? 'Amma' : 'Shreyas'}
        placeholderTextColor={C.dim}
        style={S.input}
      />
    </Page>
  );
}
