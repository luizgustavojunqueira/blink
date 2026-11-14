import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Prompt from "./prompt";
import { parse } from "../../lib/parser";
import { execute } from "../../lib/executor";
import { COMMAND_PREFIX } from "../../lib/commands/registry";
import { useUiStore } from "../../stores/ui";
import { createRootPane } from "../../lib/pane/factories";
import { useKeyMap } from "../../hooks/useKeyMap";
import { LIVE_FILTER_DELAY_MS } from "../../hooks/useLiveFilter";
import type { ListPane } from "../../lib/pane/types";
import type { AppContext } from "../../lib/types";

vi.mock("../../lib/parser", () => ({
  parse: vi.fn(() => ({ id: "filter", rawArgs: "" })),
}));

vi.mock("../../lib/executor", () => ({
  execute: vi.fn().mockResolvedValue(undefined),
}));

const mockApp = vi.hoisted(() => ({
  value: undefined as unknown,
}));

vi.mock("../../lib/appContext", () => ({
  getAppContext: () => mockApp.value,
}));

const mockHelper = vi.hoisted(() => ({ isOpen: false }));

vi.mock("../../hooks/promptHelper/usePromptHelper", () => ({
  usePromptHelper: () => ({
    options: [],
    selectedIndex: 0,
    isOpen: mockHelper.isOpen,
    update: vi.fn(),
    onKeyDown: () => mockHelper.isOpen,
    onSelect: vi.fn(),
    setSelectedIndex: vi.fn(),
  }),
}));

const ROOT_ID = "root";

function seedRoot(mode: "insert" | "normal" = "insert") {
  const pane = createRootPane();
  useUiStore.setState({ mode, panes: [pane], activePaneId: pane.id });
  mockApp.value = {
    ui: useUiStore.getState(),
    setTheme: vi.fn(),
    items: { setField: vi.fn(), create: vi.fn(), update: vi.fn() },
  };
  return pane;
}

function type(value: string) {
  fireEvent.change(screen.getByTestId("prompt"), { target: { value } });
}

describe("Prompt", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockHelper.isOpen = false;
    seedRoot();
    vi.mocked(execute).mockResolvedValue(undefined);
    vi.mocked(parse).mockReturnValue({ id: "filter", rawArgs: "" });
  });

  it("renders input", () => {
    render(<Prompt paneId={ROOT_ID} />);

    expect(screen.getByTestId("prompt")).toBeInTheDocument();
  });

  it("updates input value", () => {
    render(<Prompt paneId={ROOT_ID} />);

    const input = screen.getByTestId("prompt");

    fireEvent.change(input, { target: { value: "!high" } });

    expect(input).toHaveValue("!high");
  });

  it("parses and dispatches on Enter, passing the app context through", async () => {
    vi.mocked(parse).mockReturnValue({ id: "filter", rawArgs: "!high" });

    render(<Prompt paneId={ROOT_ID} />);

    const input = screen.getByTestId("prompt");
    type("!high");
    await act(async () => {
      fireEvent.keyDown(input, { key: "Enter" });
    });

    expect(parse).toHaveBeenCalledWith("!high");
    expect(execute).toHaveBeenCalledWith({ id: "filter", rawArgs: "!high" }, expect.any(Object));
  });

  it("lets the open autocomplete keep Enter, instead of dispatching", () => {
    mockHelper.isOpen = true;

    render(<Prompt paneId={ROOT_ID} />);

    const input = screen.getByTestId("prompt");
    fireEvent.change(input, { target: { value: "!hi" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(execute).not.toHaveBeenCalled();
  });

  it("still dispatches on Enter with empty input", async () => {
    render(<Prompt paneId={ROOT_ID} />);

    await act(async () => {
      fireEvent.keyDown(screen.getByTestId("prompt"), { key: "Enter" });
    });

    expect(parse).toHaveBeenCalledTimes(1);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("does nothing for keys other than Enter", () => {
    render(<Prompt paneId={ROOT_ID} />);

    const input = screen.getByTestId("prompt");
    type("!high");
    fireEvent.keyDown(input, { key: "a" });

    expect(execute).not.toHaveBeenCalled();
    expect(parse).toHaveBeenCalledTimes(0);
  });

  it("clears the prompt when the command asks for it", async () => {
    vi.mocked(execute).mockResolvedValue({ shouldClearPrompt: true });

    render(<Prompt paneId={ROOT_ID} />);

    const input = screen.getByTestId("prompt");
    type(`${COMMAND_PREFIX}theme nord`);
    fireEvent.keyDown(input, { key: "Enter" });

    expect(await screen.findByTestId("prompt")).toHaveValue("");
  });

  it("keeps the typed text when the command does not ask to clear", async () => {
    vi.mocked(execute).mockResolvedValue({ message: "Invalid theme" });

    render(<Prompt paneId={ROOT_ID} />);

    const input = screen.getByTestId("prompt");
    type(`${COMMAND_PREFIX}theme banana`);
    fireEvent.keyDown(input, { key: "Enter" });

    await screen.findByText("Invalid theme");
    expect(input).toHaveValue(`${COMMAND_PREFIX}theme banana`);
  });

  it("shows a thrown error as a message instead of letting it escape", async () => {
    vi.mocked(execute).mockRejectedValue(new Error("network is down"));

    render(<Prompt paneId={ROOT_ID} />);

    fireEvent.keyDown(screen.getByTestId("prompt"), { key: "Enter" });

    expect(await screen.findByText("network is down")).toBeInTheDocument();
  });

  it("keeps the typed text when a command throws, so nothing is lost", async () => {
    vi.mocked(execute).mockRejectedValue(new Error("network is down"));

    render(<Prompt paneId={ROOT_ID} />);
    const input = screen.getByTestId("prompt");
    type("buy milk");

    fireEvent.keyDown(input, { key: "Enter" });

    await screen.findByText("network is down");
    expect(input).toHaveValue("buy milk");
  });

  it("clears a stale message once a later command succeeds", async () => {
    vi.mocked(execute).mockResolvedValueOnce({ message: "Invalid theme" });

    render(<Prompt paneId={ROOT_ID} />);
    const input = screen.getByTestId("prompt");

    fireEvent.keyDown(input, { key: "Enter" });
    await screen.findByText("Invalid theme");

    vi.mocked(execute).mockResolvedValueOnce({ shouldClearPrompt: true });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => expect(screen.queryByText("Invalid theme")).not.toBeInTheDocument());
  });

  it("drops the message once the prompt is edited", async () => {
    vi.mocked(execute).mockResolvedValue({ message: "title is required" });
    render(<Prompt paneId={ROOT_ID} />);

    fireEvent.keyDown(screen.getByTestId("prompt"), { key: "Enter" });
    expect(await screen.findByText("title is required")).toBeInTheDocument();

    type("x");
    expect(screen.queryByText("title is required")).not.toBeInTheDocument();
  });

  it("shows the message a command returns", async () => {
    vi.mocked(execute).mockResolvedValue({ message: "title is required" });

    render(<Prompt paneId={ROOT_ID} />);

    fireEvent.keyDown(screen.getByTestId("prompt"), { key: "Enter" });

    expect(await screen.findByText("title is required")).toBeInTheDocument();
  });
});

describe("Prompt vs. the global keymap", () => {
  function mountBoth() {
    const pane = seedRoot("insert");
    pane.selectedGuid = "item-1";
    pane.renderedGuids = ["item-1"];
    useUiStore.setState({ mode: "insert", panes: [pane], activePaneId: pane.id });

    render(<Prompt paneId={ROOT_ID} />);
    renderHook(() => useKeyMap(mockApp.value as AppContext));

    return screen.getByTestId("prompt");
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockHelper.isOpen = false;
    vi.mocked(execute).mockResolvedValue(undefined);
    vi.mocked(parse).mockReturnValue({ id: "filter", rawArgs: "" });
  });

  it("keeps the Enter it handles away from the global keymap, even once back in normal mode", async () => {
    const input = mountBoth();
    useUiStore.setState({ mode: "normal" });

    fireEvent.keyDown(input, { key: "Enter" });
    expect(useUiStore.getState().panes).toHaveLength(1);

    await act(async () => {});
  });

  it("leaves the selection alone when the command already went back to normal mode", async () => {
    const input = mountBoth();
    vi.mocked(execute).mockImplementation(async () => {
      useUiStore.setState({ mode: "normal" });
    });

    fireEvent.keyDown(input, { key: "Enter" });
    await act(async () => {});

    const pane = useUiStore.getState().panes[0] as ListPane;
    expect(useUiStore.getState().mode).toBe("normal");
    expect(pane.selectedGuid).toBe("item-1");
  });

  it("goes back to normal mode after a command that stays in insert", async () => {
    const input = mountBoth();

    fireEvent.keyDown(input, { key: "Enter" });
    await act(async () => {});

    expect(useUiStore.getState().mode).toBe("normal");
    expect((useUiStore.getState().panes[0] as ListPane).selectedGuid).toBe("item-1");
  });

  it("keeps insert mode when the open autocomplete swallows Escape", async () => {
    mockHelper.isOpen = true;
    const input = mountBoth();

    await act(async () => {
      fireEvent.keyDown(input, { key: "Escape" });
    });

    expect(useUiStore.getState().mode).toBe("insert");
  });
});

describe("Prompt live filter", () => {
  const filter = () => (useUiStore.getState().panes[0] as ListPane).filter;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    mockHelper.isOpen = false;
    seedRoot();
    vi.mocked(execute).mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("filters once typing pauses", () => {
    render(<Prompt paneId={ROOT_ID} />);

    type("mi");
    act(() => vi.advanceTimersByTime(LIVE_FILTER_DELAY_MS - 1));
    expect(filter().title).toBeUndefined();

    act(() => vi.advanceTimersByTime(1));
    expect(filter().title).toBe("mi");
  });

  it("only applies the last text typed within the delay", () => {
    const setFilter = vi.spyOn(useUiStore.getState(), "setFilter");
    useUiStore.setState({ setFilter });
    render(<Prompt paneId={ROOT_ID} />);

    type("m");
    act(() => vi.advanceTimersByTime(LIVE_FILTER_DELAY_MS / 2));
    type("mi");
    act(() => vi.advanceTimersByTime(LIVE_FILTER_DELAY_MS / 2));
    type("milk");
    act(() => vi.advanceTimersByTime(LIVE_FILTER_DELAY_MS));

    expect(setFilter).toHaveBeenCalledOnce();
    expect(filter().title).toBe("milk");
  });

  it("leaves the list alone while a command is typed", () => {
    render(<Prompt paneId={ROOT_ID} />);
    const before = filter();

    type(`${COMMAND_PREFIX}edit @done`);
    act(() => vi.advanceTimersByTime(LIVE_FILTER_DELAY_MS));

    expect(filter()).toBe(before);
  });

  it("drops the pending filter when Enter runs the prompt", async () => {
    render(<Prompt paneId={ROOT_ID} />);

    type("milk");
    await act(async () => {
      fireEvent.keyDown(screen.getByTestId("prompt"), { key: "Enter" });
    });
    act(() => vi.advanceTimersByTime(LIVE_FILTER_DELAY_MS));

    expect(filter().title).toBeUndefined();
  });
});
