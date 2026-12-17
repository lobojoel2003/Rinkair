import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { Meta, RinkDto, User } from './types';

export interface AppState {
  meta: Meta;
  user: User;
  rinks: RinkDto[];
  rink: RinkDto | null;
  selectRink: (id: string) => void;
  refreshRinks: () => Promise<void>;
  signOut: () => Promise<void>;
}

export const AppContext = createContext<AppState | null>(null);

export function useApp(): AppState {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('AppContext missing');
  return ctx;
}

export function useRink(): RinkDto {
  const { rink } = useApp();
  if (!rink) throw new Error('No rink selected');
  return rink;
}
