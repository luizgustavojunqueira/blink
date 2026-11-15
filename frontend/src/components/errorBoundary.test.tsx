import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ErrorBoundary from "./errorBoundary";

function Broken(): never {
  throw new Error("kaboom");
}

describe("ErrorBoundary", () => {
  it("shows the error and reloads on r instead of leaving a blank page", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });

    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("kaboom");
    fireEvent.keyDown(window, { key: "r" });
    expect(reload).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
