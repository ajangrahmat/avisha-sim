import { create } from 'zustand';

/**
 * Simple toolbar: the top bar shows what a first project needs (Run, board,
 * Serial, Add) and everything else stays reachable from the menus. Turning
 * it off brings back every button. A setting of the person, not the project,
 * so it lives in localStorage; the default is simple.
 */
const KEY = 'avisha-sim.simple-toolbar';

function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

interface UiState {
  simple: boolean;
  setSimple: (simple: boolean) => void;
}

export const useUiStore = create<UiState>((set) => ({
  simple: read(),
  setSimple: (simple) => {
    try {
      localStorage.setItem(KEY, simple ? 'on' : 'off');
    } catch {
      /* private window: the choice lasts for this visit only */
    }
    set({ simple });
  },
}));
