import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  pathname: "/merch",
  search: "",
  push: vi.fn(),
  replace: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useSearchParams: () => new URLSearchParams(state.search),
  useRouter: () => ({ push: state.push, replace: state.replace }),
}));

import StoreSearch from "./store-search";

beforeEach(() => {
  vi.useFakeTimers();
  state.pathname = "/merch";
  state.search = "";
  state.push.mockClear();
  state.replace.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const field = () =>
  screen.getByRole("searchbox", { name: "Buscar en la tiendita" });
const type = (text: string) =>
  fireEvent.change(field(), { target: { value: text } });
const wait = (ms = 300) => act(() => vi.advanceTimersByTime(ms));

it("searches as the person types, with nothing to press", () => {
  render(<StoreSearch />);
  expect(screen.queryByRole("button")).toBeNull();

  type("t");
  type("to");
  type("tote");
  // Not once per letter: only when the typing pauses.
  expect(state.replace).not.toHaveBeenCalled();
  wait();
  expect(state.replace).toHaveBeenCalledTimes(1);
  expect(state.replace).toHaveBeenCalledWith("/merch?q=tote#catalogo", {
    scroll: false,
  });
  expect(state.push).not.toHaveBeenCalled();
});

it("keeps the catalog's other choices and drops the search when cleared", () => {
  state.search = "sort=price-asc&available=1&q=tote";
  render(<StoreSearch />);
  expect((field() as HTMLInputElement).value).toBe("tote");

  type("");
  wait();
  expect(state.replace).toHaveBeenCalledWith(
    "/merch?sort=price-asc&available=1#catalogo",
    { scroll: false },
  );
});

it("takes the person to the catalog from another store page", () => {
  state.pathname = "/merch/category/totebags";
  render(<StoreSearch />);

  type("pin");
  wait();
  expect(state.push).toHaveBeenCalledWith("/merch?q=pin#catalogo");
  expect(state.replace).not.toHaveBeenCalled();
});

it("does not leave the page for an empty search", () => {
  state.pathname = "/merch/category/totebags";
  render(<StoreSearch />);

  type("   ");
  wait();
  expect(state.push).not.toHaveBeenCalled();
});

it("searches at once on Enter and tells the header it can close", () => {
  const onSearch = vi.fn();
  render(<StoreSearch onSearch={onSearch} />);

  type("tote");
  fireEvent.submit(field().closest("form")!);
  expect(state.replace).toHaveBeenCalledTimes(1);
  expect(onSearch).toHaveBeenCalledTimes(1);
  // The pending search does not fire a second time.
  wait();
  expect(state.replace).toHaveBeenCalledTimes(1);
});

it("follows the URL when the search is cleared from outside the field", () => {
  state.search = "q=tote";
  const { rerender } = render(<StoreSearch />);
  expect((field() as HTMLInputElement).value).toBe("tote");

  state.search = "";
  rerender(<StoreSearch />);
  expect((field() as HTMLInputElement).value).toBe("");
});
