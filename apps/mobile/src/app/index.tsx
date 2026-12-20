import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useGetHealthQuery } from '../core/api/dispatchxApi';

/**
 * Why: Unstyled driver shell proving Expo Router + Redux Toolkit + @dispatchx/contracts
 * compile cleanly. Design tokens and bilingual RTL arrive in Features 6 and 7.
 */
export default function DriverHomeScreen(): ReactElement {
  const { data, isLoading, isError } = useGetHealthQuery();

  return (
    <View style={styles.container}>
      <Text style={styles.title}>DispatchX Driver App</Text>
      <Text style={styles.subtitle}>Scaffold shell connected to the NestJS API.</Text>
      {isLoading && <Text>Checking API status...</Text>}
      {isError && (
        <Text style={styles.error}>
          API unreachable. Start apps/api and run adb reverse tcp:3000 tcp:3000.
        </Text>
      )}
      {data && (
        <View style={styles.card}>
          <Text>Service: {data.service}</Text>
          <Text>Status: {data.status}</Text>
          <Text>Database: {data.database}</Text>
          <Text>Server Time (UTC): {data.serverTimeUtc}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 24,
    gap: 8,
    backgroundColor: '#ffffff',
  },
  title: {
    fontSize: 22,
    fontWeight: '600',
  },
  subtitle: {
    fontSize: 14,
    color: '#444444',
  },
  error: {
    color: '#b00020',
  },
  card: {
    marginTop: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#dddddd',
    borderRadius: 6,
    gap: 4,
  },
});
