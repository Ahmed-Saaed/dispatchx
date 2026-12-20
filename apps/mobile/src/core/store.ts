import { configureStore } from '@reduxjs/toolkit';
import { dispatchxApi } from './api/dispatchxApi';

/**
 * Why: Centralized Redux Toolkit store for mobile client state (active shift, outbox status)
 * and RTK Query API cache (AGENTS.md).
 */
export const store = configureStore({
  reducer: {
    [dispatchxApi.reducerPath]: dispatchxApi.reducer,
  },
  middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(dispatchxApi.middleware),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
