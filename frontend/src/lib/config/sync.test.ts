import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSettings, saveSettings } from "../../api/auth";
import { defaultConfig, syncConfigWithAccount, useConfigStore } from "./store";

vi.mock("../../api/auth");

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(saveSettings).mockReset().mockResolvedValue(undefined);
  useConfigStore.setState(defaultConfig());
});

afterEach(() => {
  vi.useRealTimers();
});

describe("syncConfigWithAccount", () => {
  it("takes the account's settings and saves later changes back", async () => {
    vi.mocked(getSettings).mockResolvedValue({ settings: { theme: "light", keymap: {}, themes: {}, animations: "off", language: "en" } });

    await syncConfigWithAccount();
    expect(useConfigStore.getState().animations).toBe("off");
    vi.advanceTimersByTime(1000);
    expect(saveSettings).not.toHaveBeenCalled();

    useConfigStore.getState().setAnimations("on");
    useConfigStore.getState().setAnimations("auto");
    vi.advanceTimersByTime(1000);
    expect(saveSettings).toHaveBeenCalledTimes(1);
    expect(vi.mocked(saveSettings).mock.calls[0][0]).toMatchObject({ animations: "auto" });
  });

  it("uploads the local settings when the account has none", async () => {
    vi.mocked(getSettings).mockResolvedValue({ settings: null });
    useConfigStore.setState({ animations: "off" });

    await syncConfigWithAccount();
    vi.advanceTimersByTime(1000);

    expect(saveSettings).toHaveBeenCalledWith(expect.objectContaining({ animations: "off" }));
  });
});
