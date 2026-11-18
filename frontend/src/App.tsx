import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "./lib/queryClient";
import { useEffect, useState } from "react";
import { getAppContext } from "./lib/appContext";
import { useKeyMap } from "./hooks/useKeyMap";
import { useUiStore } from "./stores/ui";
import { useVisiblePanes } from "./hooks/usePane";
import { paneRegistry } from "./lib/pane/registry";
import Hint from "./components/hint/hint";
import Toast from "./components/toast/toast";
import Loading from "./components/loading";
import { bootUrlState, hasUrlState } from "./lib/urlState";
import { startLiveUpdates } from "./lib/liveUpdates";
import { useAuthStore } from "./lib/auth/store";
import AuthScreen from "./components/auth/authScreen";
import { useLocale } from "./lib/i18n";
import { useTouch, useTouchShell } from "./hooks/useTouch";
import TouchBar from "./components/touch/touchBar";

function Main() {
  useKeyMap(getAppContext());

  const [ready, setReady] = useState(() => !hasUrlState());

  useEffect(() => {
    bootUrlState(queryClient).then(() => setReady(true));
  }, []);

  useEffect(() => startLiveUpdates(queryClient), []);

  const panes = useVisiblePanes(2);
  const activePaneId = useUiStore((s) => s.activePaneId);

  const colCount = panes.length;

  const touch = useTouch();
  useTouchShell(touch && ready);

  if (!ready) return <Loading />;

  if (touch) {
    return (
      <div className="fixed inset-x-0 top-[var(--app-top,0px)] flex h-[var(--app-h,100dvh)] flex-col overflow-hidden bg-bg pt-[env(safe-area-inset-top)] font-mono text-fg">
        <div className="relative min-h-0 flex-1">
          {panes.map((pane) => {
            const { Component } = paneRegistry[pane.type];
            return (
              <div
                key={pane.id}
                className={`absolute inset-0 overflow-hidden ${pane.id === activePaneId ? "animate-pane-in" : "invisible"}`}
              >
                <Component paneId={pane.id} />
              </div>
            );
          })}
        </div>
        <TouchBar />
        <Toast />
      </div>
    );
  }

  return (
    <div
      className={`grid grid-rows-1 h-screen bg-bg text-fg font-mono overflow-hidden`}
      style={{ gridTemplateColumns: colCount === 1 ? "1fr" : "1fr 2fr" }}
    >
      {panes.map((pane) => {
        const { Component } = paneRegistry[pane.type];
        return (
          <div
            key={pane.id}
            className="min-w-0 overflow-hidden animate-pane-in"
          >
            <Component paneId={pane.id} />
          </div>
        );
      })}
      <Hint />
      <Toast />
    </div>
  );
}

function Gate() {
  const status = useAuthStore((s) => s.status);
  const locale = useLocale();

  useEffect(() => {
    void useAuthStore.getState().boot();
  }, []);

  if (status === "loading") return <Loading />;
  if (status === "anonymous") return <AuthScreen key={locale} />;

  return <Main key={locale} />;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Gate />
    </QueryClientProvider>
  );
}
