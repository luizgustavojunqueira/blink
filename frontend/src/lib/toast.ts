import { create } from "zustand";

export const TOAST_MS = 2500;
const WELCOME_KEY = "blink:welcome";

type ToastState = { id: number; text: string | null };

export const useToastStore = create<ToastState>(() => ({ id: 0, text: null }));

let timer: ReturnType<typeof setTimeout> | undefined;

export function showToast(text: string) {
  clearTimeout(timer);
  useToastStore.setState((s) => ({ id: s.id + 1, text }));
  timer = setTimeout(() => useToastStore.setState({ text: null }), TOAST_MS);
}

export function welcomeAfterReload(username: string) {
  sessionStorage.setItem(WELCOME_KEY, username);
}

export function takeWelcome(): string | null {
  const name = sessionStorage.getItem(WELCOME_KEY);
  sessionStorage.removeItem(WELCOME_KEY);
  return name;
}
