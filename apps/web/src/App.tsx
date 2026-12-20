import type { ReactElement } from 'react';
import { useGetHealthQuery } from './core/api/dispatchxApi';

/**
 * Why: Unstyled shell proving web -> API -> shared @dispatchx/contracts wiring.
 * Visual tokens and components arrive in Feature 6 (Design system & UI foundation).
 */
export function App(): ReactElement {
  const { data, isLoading, isError } = useGetHealthQuery();

  return (
    <main style={{ fontFamily: 'sans-serif', padding: '2rem', maxWidth: '40rem' }}>
      <h1>DispatchX Dispatcher Dashboard</h1>
      <p>Scaffold shell connected to the NestJS API.</p>
      {isLoading && <p>Checking API status...</p>}
      {isError && <p role="alert">API unreachable. Start apps/api on port 3000.</p>}
      {data && (
        <dl>
          <dt>Service</dt>
          <dd>{data.service}</dd>
          <dt>Status</dt>
          <dd>{data.status}</dd>
          <dt>Database</dt>
          <dd>{data.database}</dd>
          <dt>Server Time (UTC)</dt>
          <dd>{data.serverTimeUtc}</dd>
        </dl>
      )}
    </main>
  );
}
