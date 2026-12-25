import { StatusBar } from 'expo-status-bar';
import React, { useState, useSyncExternalStore } from 'react';
import { BackHandler, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { app } from './src/state/app';
import { HelperScreen } from './src/screens/helper';
import { HomeScreen } from './src/screens/home';
import { Settings } from './src/screens/settings';
import { Start } from './src/screens/start';
import { C } from './src/ui/theme';

export default function Root() {
  useSyncExternalStore(app.subscribe, app.snapshot, app.snapshot);
  const [settings, setSettings] = useState(false);
  React.useEffect(() => {
    if (!settings) return;
    const b = BackHandler.addEventListener('hardwareBackPress', () => (setSettings(false), true));
    return () => b.remove();
  }, [settings]);
  const { role } = app.saved;
  const busy = app.home.state !== 'idle';
  return (
    <SafeAreaProvider style={{ backgroundColor: C.bg }}>
      <StatusBar style="light" />
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        {!role ? (
          <Start />
        ) : settings && !busy ? (
          <Settings close={() => setSettings(false)} />
        ) : role === 'home' ? (
          <HomeScreen openSettings={() => setSettings(true)} />
        ) : (
          <HelperScreen openSettings={() => setSettings(true)} />
        )}
      </View>
    </SafeAreaProvider>
  );
}
