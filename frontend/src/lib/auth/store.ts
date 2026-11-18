import { create } from "zustand";
import * as authApi from "../../api/auth";
import { setUnauthorizedHandler } from "../../api/client";
import type { UserResponse } from "../../types/backend";
import { reloadApp } from "./reload";
import { syncConfigWithAccount } from "../config/store";
import { queryClient } from "../queryClient";
import { showToast, takeWelcome, welcomeAfterReload } from "../toast";
import { t } from "../i18n";

export type AuthStatus = "loading" | "anonymous" | "authenticated";

type AuthState = {
  status: AuthStatus;
  user: UserResponse | null;
  boot: () => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  signup: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  changePassword: (current: string, next: string) => Promise<void>;
  deleteAccount: (password: string) => Promise<void>;
};

export const useAuthStore = create<AuthState>((set, get) => ({
  status: "loading",
  user: null,

  boot: async () => {
    setUnauthorizedHandler(() => {
      if (get().status === "authenticated") reloadApp();
    });

    try {
      const user = await authApi.getMe();
      set({ status: "authenticated", user });
      void syncConfigWithAccount();
      const welcome = takeWelcome();
      if (welcome) showToast(t("toast.welcome", { name: user.username }));
    } catch {
      set({ status: "anonymous", user: null });
    }
  },

  login: async (username, password) => {
    await authApi.login({ username, password });
    welcomeAfterReload(username);
    reloadApp();
  },

  signup: async (username, password) => {
    await authApi.signup({ username, password });
    welcomeAfterReload(username);
    reloadApp();
  },

  logout: async () => {
    set({ status: "anonymous", user: null });
    try {
      await authApi.logout();
    } finally {
      reloadApp();
    }
  },

  changePassword: async (current, next) => {
    await authApi.changePassword({ current_password: current, new_password: next });
    queryClient.setQueryData(["agents"], []);
  },

  deleteAccount: async (password) => {
    await authApi.deleteAccount({ password });
    reloadApp();
  },
}));
