import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import InfiniteList from "@/app/components/volunteers/admin/tasks/infinite-list";

type Row = { id: number; name: string };

/** A request the test answers when it chooses. */
function deferred() {
  let resolve!: (rows: Row[]) => void;
  const promise = new Promise<Row[]>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function list(loadMore: (seenIds: number[]) => Promise<Row[]>, token: number) {
  return (
    <InfiniteList<Row>
      initialItems={null}
      refreshToken={token}
      batchSize={20}
      loadMore={loadMore}
      loadingLabel="Cargando"
      renderItem={(row) => <span>{row.name}</span>}
    />
  );
}

beforeEach(() => {
  // The sentinel never scrolls into view here: only refreshes ask for rows.
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("InfiniteList without a server batch", () => {
  it("reloads its first batch when the refresh token changes", async () => {
    const request = deferred();
    const loadMore = vi.fn(() => request.promise);
    const view = render(list(loadMore, 1));
    expect(loadMore).not.toHaveBeenCalled();

    view.rerender(list(loadMore, 2));
    expect(loadMore).toHaveBeenCalledTimes(1);
    expect(loadMore).toHaveBeenCalledWith([]);
    await act(async () => request.resolve([{ id: 1, name: "Ana" }]));
    expect(screen.getByText("Ana")).toBeTruthy();
  });

  it("asks again for a change that lands mid-reload, and drops the older answer", async () => {
    const first = deferred();
    const second = deferred();
    const loadMore = vi
      .fn<(seenIds: number[]) => Promise<Row[]>>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const view = render(list(loadMore, 1));

    view.rerender(list(loadMore, 2));
    view.rerender(list(loadMore, 3));
    expect(loadMore).toHaveBeenCalledTimes(2);

    // The older request answers last: its rows are from before the change.
    await act(async () => second.resolve([{ id: 2, name: "Beto" }]));
    await act(async () => first.resolve([{ id: 1, name: "Ana" }]));
    expect(screen.getByText("Beto")).toBeTruthy();
    expect(screen.queryByText("Ana")).toBeNull();

    // And the list is ready for the next change.
    const third = deferred();
    loadMore.mockReturnValueOnce(third.promise);
    view.rerender(list(loadMore, 4));
    expect(loadMore).toHaveBeenCalledTimes(3);
    await act(async () => third.resolve([{ id: 3, name: "Carla" }]));
    expect(screen.getByText("Carla")).toBeTruthy();
  });
});
