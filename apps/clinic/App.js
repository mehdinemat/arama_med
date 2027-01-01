import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { ClinicGate } from './src/iam.generated';
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  View,
  StatusBar,
  Platform,
  KeyboardAvoidingView,
  BackHandler,
  useWindowDimensions,
  ActivityIndicator,
  Text,
} from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { createClinic } from './src/clinic';
import { C, Clinic, T, center, grow } from './src/ui';
import { Home } from './src/Home';
import { ClinicNav, clinicTabs } from './src/ClinicNav';
import { Scenario } from './src/Page';
import { Sheets } from './src/Sheets';
import * as visits from './src/Visits';
import * as booking from './src/Booking';
import * as calendar from './src/Calendar';
import * as cash from './src/Cash';

const screens = {
  home: Home,
  people: visits.PeopleScreen,
  register: visits.RegisterScreen,
  profile: visits.ProfileScreen,
  details: visits.DetailsScreen,
  requests: visits.RequestsScreen,
  request: visits.RequestScreen,
  alerts: visits.AlertsScreen,
  select: booking.SelectScreen,
  service: booking.ServiceScreen,
  slots: booking.SlotsScreen,
  review: booking.ReviewScreen,
  success: booking.SuccessScreen,
  calendar: calendar.CalendarScreen,
  shifts: calendar.ShiftsScreen,
  shiftForm: calendar.ShiftFormScreen,
  cash: cash.CashScreen,
  report: cash.ReportScreen,
  closeDay: cash.CloseDayScreen,
  pay: cash.PayScreen,
  receipt: cash.ReceiptScreen,
};
function linkedTab() {
  if (Platform.OS !== 'web') return;
  return clinicTabs.find((item) => window.location.hash === '#tab/' + item.id)?.id;
}
function Reception() {
  const [store] = useState(() => {
    const value = createClinic();
    const tab = linkedTab();
    if (tab) value.act('root:' + tab);
    return value;
  });
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const { width: viewport, fontScale } = useWindowDimensions();
  const width = Platform.OS === 'web' && viewport > 780 ? 412 : Math.min(viewport, 520),
    small = width <= 380,
    scale = state.large ? 1.5 : 1;
  const insets = useSafeAreaInsets(),
    trigger = useRef(null);
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', state.hardwareBack);
    const esc = (e) => {
      if (e.key === 'Escape') state.hardwareBack();
    };
    const previous = (event) => {
      const current = store.getSnapshot();
      const tab = linkedTab() || (event.state?.clinic && !window.location.hash ? 'home' : null);
      if (
        tab &&
        !current.modal &&
        !current.scenario &&
        clinicTabs.some((item) => item.id === current.screen.name)
      ) {
        if (tab !== current.screen.name) store.act('root:' + tab);
        return;
      }
      if (!state.hardwareBack()) {
        window.history.back();
        return;
      }
      window.history.pushState({ clinic: true }, '');
    };
    if (Platform.OS === 'web') {
      const viewport = document.querySelector('meta[name="viewport"]');
      if (viewport && !viewport.content.includes('viewport-fit=')) viewport.content += ', viewport-fit=cover';
      try {
        if (!window.history.state?.clinic) window.history.pushState({ clinic: true }, '');
      } catch {}
      window.addEventListener('popstate', previous);
    }
    if (Platform.OS === 'web') window.addEventListener('keydown', esc);
    return () => {
      back.remove();
      if (Platform.OS === 'web') {
        window.removeEventListener('keydown', esc);
        window.removeEventListener('popstate', previous);
      }
      store.dispose();
    };
  }, [store]);
  const showNav = !state.scenario && clinicTabs.some((item) => item.id === state.screen.name);
  useEffect(() => {
    if (Platform.OS !== 'web' || !showNav) return;
    if ((linkedTab() || 'home') !== state.screen.name) {
      window.history.pushState({ clinic: true }, '', '#tab/' + state.screen.name);
    }
  }, [showNav, state.screen.name]);
  const content = useRef(null);
  useEffect(() => {
    if (Platform.OS === 'web' && content.current) content.current.inert = !!state.modal;
  }, [state.modal]);
  const Screen = state.scenario ? Scenario : screens[state.screen.name];
  return (
    <Clinic.Provider
      value={{
        ...state,
        trigger,
        bottom: insets.bottom,
        pad: small ? 14 : 20,
        tight: width < 400,
        small,
        big: scale * fontScale > 1.17 || width < 350,
        scale,
      }}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{
          flex: 1,
          paddingTop: insets.top,
          width: '100%',
          maxWidth: 520,
          alignSelf: 'center',
          backgroundColor: C.bg,
          direction: 'ltr',
          overflow: 'hidden',
        }}
      >
        <View
          ref={content}
          style={grow}
          accessibilityElementsHidden={!!state.modal}
          importantForAccessibility={state.modal ? 'no-hide-descendants' : 'auto'}
          pointerEvents={state.modal ? 'none' : 'auto'}
        >
          <Screen />
          {showNav && (
            <ClinicNav
              active={state.screen.name}
              bottom={insets.bottom}
              onSelect={(id) => state.act('root:' + id)}
            />
          )}
        </View>
        {state.modal && <Sheets key={state.modal.key} />}
        {!!state.message && (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              bottom: 92 + insets.bottom,
              left: 16,
              right: 16,
              backgroundColor: '#18383d',
              borderRadius: 15,
              padding: 14,
            }}
          >
            <T accessibilityRole="alert" accessibilityLiveRegion="polite" align="center" c="white" s={14}>
              {state.message}
            </T>
          </View>
        )}
      </KeyboardAvoidingView>
    </Clinic.Provider>
  );
}
// Separate secure slot. Never use the demo store or browser storage for credentials.
const slotKey = 'arama.fixture.iam.refresh.v1';
const slotOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const fixtureSlot = {
  get: () => SecureStore.getItemAsync(slotKey, slotOptions),
  put: value => SecureStore.setItemAsync(slotKey, value, slotOptions),
  clear: () => SecureStore.deleteItemAsync(slotKey, slotOptions),
  newKey: async () => Crypto.randomUUID(),
  journal: {
    get: accountId => SecureStore.getItemAsync('arama.fixture.command.v1.'+accountId,slotOptions),
    put: (accountId,value) => SecureStore.setItemAsync('arama.fixture.command.v1.'+accountId,value,slotOptions),
    clear: accountId => SecureStore.deleteItemAsync('arama.fixture.command.v1.'+accountId,slotOptions),
  },
};
export default function App() {
  const [ready, error] = useFonts({
    V400: require('./assets/V400.ttf'),
    V500: require('./assets/V500.ttf'),
    V550: require('./assets/V550.ttf'),
    V650: require('./assets/V650.ttf'),
    V700: require('./assets/V700.ttf'),
    V750: require('./assets/V750.ttf'),
    V810: require('./assets/V810.ttf'),
  });
  return (
    <SafeAreaProvider style={{ backgroundColor: '#e2efeb' }}>
      <StatusBar barStyle="dark-content" />
      {ready ? (
        <ClinicGate enabled={__DEV__ && process.env.EXPO_PUBLIC_ARAMA_SYNTHETIC_IAM === '1'} reverseTunnel={__DEV__ && process.env.EXPO_PUBLIC_ARAMA_SYNTHETIC_REVERSE === '1'} slot={fixtureSlot}><Reception /></ClinicGate>
      ) : (
        <View style={[grow, center]}>
          {error ? <Text>{error.message}</Text> : <ActivityIndicator color={C.teal} />}
        </View>
      )}
    </SafeAreaProvider>
  );
}
