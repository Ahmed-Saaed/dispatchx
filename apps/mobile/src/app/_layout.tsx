import type { ReactElement } from 'react';
import { Stack } from 'expo-router';
import { Provider } from 'react-redux';
import { store } from '../core/store';

/**
 * Why: Root Expo Router layout mounts the Redux Provider once so every driver screen
 * shares one API cache and offline outbox state.
 */
export default function RootLayout(): ReactElement {
  return (
    <Provider store={store}>
      <Stack>
        <Stack.Screen name="index" options={{ title: 'DispatchX Driver' }} />
      </Stack>
    </Provider>
  );
}
