import React, { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import HomeScreen from './screens/HomeScreen';
import LoginScreen from './screens/LoginScreen';
import SignUpScreen from './screens/SignUpScreen';
import { requestPermissions, setupNotifications } from './utils/notifications';

type Screen = 'login' | 'signup' | 'home';

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (this.state.error) {
      return (
        <View style={{ flex: 1, backgroundColor: '#fff', paddingTop: 60, paddingHorizontal: 20 }}>
          <Text style={{ fontSize: 16, fontWeight: 'bold', color: 'red', marginBottom: 10 }}>Crash details:</Text>
          <ScrollView>
            <Text style={{ fontSize: 12, color: '#333' }}>{String(this.state.error)}</Text>
          </ScrollView>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('login');

  useEffect(() => {
    requestPermissions().then(() => setupNotifications());
  }, []);

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <StatusBar style="auto" />
        {screen === 'login' && (
          <LoginScreen
            onLogin={() => setScreen('home')}
            onGoSignUp={() => setScreen('signup')}
          />
        )}
        {screen === 'signup' && (
          <SignUpScreen
            onSignUp={() => setScreen('home')}
            onGoLogin={() => setScreen('login')}
          />
        )}
        {screen === 'home' && <HomeScreen onLogout={() => setScreen('login')} />}
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
