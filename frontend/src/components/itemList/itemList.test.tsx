import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ItemList } from "./itemList";
import { chunksOf } from "./chunks";
import { useItems } from "../../hooks/useItems";
import { useUiStore } from "../../stores/ui";
import { createListPane, createRootPane } from "../../lib/pane/factories";

vi.mock("../../hooks/useItems", () => ({
  useItems: vi.fn(),
  useItem: vi.fn(),
  itemsQuery: (filter: object) => ({ queryKey: ["items", filter] }),
}));

vi.mock("../prompt/prompt", () => ({
  default: () => <div data-testid="prompt-mock" />,
}));

const mockedUseItems = vi.mocked(useItems);

const ROOT_ID = "root";

function renderComponent() {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  return render(
    <QueryClientProvider client={client}>
      <ItemList paneId={ROOT_ID} />
    </QueryClientProvider>,
  );
}

describe("ItemList", () => {
  beforeEach(() => {
    const pane = createRootPane();
    useUiStore.setState({
      mode: "insert",
      panes: [pane],
      activePaneId: pane.id,
    });
  });

  it("waits for the cursor to rest before an inactive child list fetches a new group", () => {
    vi.useFakeTimers();
    try {
      mockedUseItems.mockReturnValue({ data: [], isFetching: false, isPending: true, isError: false } as any);
      const root = createRootPane();
      useUiStore.setState({ mode: "normal", panes: [root, createListPane("child", "g1")], activePaneId: root.id });
      const client = new QueryClient();
      render(
        <QueryClientProvider client={client}>
          <ItemList paneId="child" />
        </QueryClientProvider>,
      );

      act(() => {
        useUiStore.setState({ panes: [root, createListPane("child", "g2")] });
      });
      expect(mockedUseItems).toHaveBeenLastCalledWith({ parent_id: "g2" }, false);

      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(mockedUseItems).toHaveBeenLastCalledWith({ parent_id: "g2" }, true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("mounts a big list around the selection first and the rest when idle", async () => {
    vi.useFakeTimers();
    try {
      const items = Array.from({ length: 1000 }, (_, i) => ({
        guid: `g${i}`, title: `task ${i}`, type: "TASK", status: "TODO", priority: "NORMAL", tags: [],
      }));
      mockedUseItems.mockReturnValue({ data: items, isFetching: false, isPending: false, isError: false } as any);
      const root = createRootPane();
      useUiStore.setState({ mode: "normal", panes: [root], activePaneId: root.id });
      const { container } = renderComponent();

      expect(container.querySelectorAll("li[data-item-guid]")).toHaveLength(200);

      for (let i = 0; i < 5; i++) {
        await act(async () => {
          vi.runOnlyPendingTimers();
        });
      }
      expect(container.querySelectorAll("li[data-item-guid]")).toHaveLength(1000);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not push the rows down with a loading line while refreshing a list it already shows", () => {
    mockedUseItems.mockReturnValue({
      data: [{ guid: "a", title: "kept", type: "TASK", status: "TODO", priority: "NORMAL", tags: [] }],
      isFetching: true,
      isPending: false,
      isError: false,
    } as any);

    renderComponent();

    expect(screen.queryByText("loading...")).not.toBeInTheDocument();
    expect(screen.getByText("kept")).toBeInTheDocument();
  });

  it("renders loading state", () => {
    mockedUseItems.mockReturnValue({
      data: [],
      isPending: true,
      isFetching: true,
      isError: false,
      error: null,
    } as any);

    renderComponent();

    expect(screen.getByText("loading...")).toBeInTheDocument();
  });

  it("renders error state", () => {
    mockedUseItems.mockReturnValue({
      data: [],
      isFetching: false,
      isError: true,
      error: new Error("failed"),
    } as any);

    renderComponent();

    expect(screen.getByText("could not load items")).toBeInTheDocument();
  });

  it("renders empty state", () => {
    mockedUseItems.mockReturnValue({
      data: [],
      isFetching: false,
      isError: false,
      error: null,
    } as any);

    renderComponent();

    expect(screen.getByText("no items")).toBeInTheDocument();
  });

  it("renders items", () => {
    mockedUseItems.mockReturnValue({
      data: [
        {
          guid: "1",
          title: "First item",
          type: "TASK",
          status: "TODO",
          priority: "HIGH",
          tags: [],
        },
        {
          guid: "2",
          title: "Second item",
          type: "TASK",
          status: "DONE",
          priority: "NORMAL",
          tags: [],
        },
      ],
      isFetching: false,
      isError: false,
      error: null,
    } as any);

    renderComponent();

    expect(screen.getByText("First item")).toBeInTheDocument();
    expect(screen.getByText("Second item")).toBeInTheDocument();
    expect(screen.getByText("2 items")).toBeInTheDocument();
  });
});

describe("chunksOf", () => {
  it("reuses the chunks whose rows did not change, so only the edited chunk re-renders", () => {
    const items = Array.from({ length: 250 }, (_, i) => ({ guid: `g${i}` }) as never);
    const first = chunksOf(items, undefined);
    const edited = items.slice();
    edited[150] = { guid: "g150", title: "changed" } as never;

    const second = chunksOf(edited, first);

    expect(second[0]).toBe(first[0]);
    expect(second[1]).not.toBe(first[1]);
    expect(second[2]).toBe(first[2]);
  });
});
