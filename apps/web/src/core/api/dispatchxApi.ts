import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import type { HealthResponse } from '@dispatchx/contracts';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000/v1';

/**
 * Why: RTK Query owns server state on web and imports types directly from @dispatchx/contracts
 * so client and server stay type safe without an extra codegen step (Spec 0001, AGENTS.md).
 */
export const dispatchxApi = createApi({
  reducerPath: 'dispatchxApi',
  baseQuery: fetchBaseQuery({
    baseUrl: API_BASE_URL,
    credentials: 'include',
  }),
  endpoints: (builder) => ({
    getHealth: builder.query<HealthResponse, void>({
      query: () => '/health',
    }),
  }),
});

export const { useGetHealthQuery } = dispatchxApi;
