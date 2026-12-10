import { create } from 'zustand';

/** Whether the 3D world panel is open. Not persisted: it opens on demand. */
interface WorldState {
  open: boolean;
  toggle: () => void;
  setOpen: (open: boolean) => void;
}

export const useWorldStore = create<WorldState>((set) => ({
  open: false,
  toggle: () => set((s) => ({ open: !s.open })),
  setOpen: (open) => set({ open }),
}));
