import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import type { HealthResponse } from '@dispatchx/contracts';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://localhost:3000/v1';

/**
 * Why: RTK Query manages API state on mobile and shares the exact @dispatchx/contracts
 * response types with the web dashboard and NestJS API (AGENTS.md, Spec 0001).
 */
export const dispatchxApi = createApi({
  reducerPath: 'dispatchxApi',
  baseQuery: fetchBaseQuery({
    baseUrl: API_BASE_URL,
  }),
  endpoints: (builder) => ({
    getHealth: builder.query<HealthResponse, void>({
      query: () => '/health',
    }),
  }),
});

export const { useGetHealthQuery } = dispatchxApi;
