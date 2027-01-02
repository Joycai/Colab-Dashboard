'use client';

import { createContext, useContext } from 'react';
import type {
  ConsoleActionsContextValue,
  ConsoleDataContextValue,
  ConsoleUiContextValue,
} from '@/components/console/types';

export const ConsoleDataContext =
  createContext<ConsoleDataContextValue | null>(null);

export const ConsoleUiContext = createContext<ConsoleUiContextValue | null>(
  null,
);

export const ConsoleActionsContext =
  createContext<ConsoleActionsContextValue | null>(null);

export function useConsoleData(): ConsoleDataContextValue {
  const ctx = useContext(ConsoleDataContext);
  if (!ctx) {
    throw new Error('useConsoleData must be used inside ConsoleProvider');
  }
  return ctx;
}

export function useConsoleUi(): ConsoleUiContextValue {
  const ctx = useContext(ConsoleUiContext);
  if (!ctx) {
    throw new Error('useConsoleUi must be used inside ConsoleProvider');
  }
  return ctx;
}

export function useConsoleActions(): ConsoleActionsContextValue {
  const ctx = useContext(ConsoleActionsContext);
  if (!ctx) {
    throw new Error('useConsoleActions must be used inside ConsoleProvider');
  }
  return ctx;
}
