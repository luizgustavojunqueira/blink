import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { showToast, takeWelcome, TOAST_MS, useToastStore, welcomeAfterReload } from "../../lib/toast";
import Toast from "./toast";

beforeEach(() => {
  vi.useFakeTimers();
  useToastStore.setState({ id: 0, text: null });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  sessionStorage.clear();
});

describe("Toast", () => {
  it("shows the latest message and hides it on its own", () => {
    render(<Toast />);
    act(() => showToast("3 items moved"));
    act(() => showToast("2 items updated"));

    expect(screen.getByRole("status")).toHaveTextContent("2 items updated");

    act(() => vi.advanceTimersByTime(TOAST_MS - 100));
    expect(screen.getByRole("status")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(100));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("keeps the welcome across the reload after login, once", () => {
    welcomeAfterReload("alice");
    expect(takeWelcome()).toBe("alice");
    expect(takeWelcome()).toBeNull();
  });
});
