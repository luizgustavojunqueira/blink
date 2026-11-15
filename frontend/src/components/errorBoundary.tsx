import { Component, type ReactNode } from "react";
import { t } from "../lib/i18n";

interface IErrorBoundary {
  children: ReactNode;
}

export default class ErrorBoundary extends Component<IErrorBoundary, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidMount() {
    window.addEventListener("keydown", this.onKeyDown);
  }

  componentWillUnmount() {
    window.removeEventListener("keydown", this.onKeyDown);
  }

  onKeyDown = (e: KeyboardEvent) => {
    if (!this.state.error) return;
    if (e.key === "r" || e.key === "Enter") window.location.reload();
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="flex h-full w-full flex-col items-center justify-center gap-2 p-8 text-sm">
        <span className="text-urgent">{t("app.crashed")}</span>
        <span className="max-w-full truncate text-fg-muted">{this.state.error.message}</span>
        <span className="text-fg-dim">{t("app.reloadHint")}</span>
      </div>
    );
  }
}
