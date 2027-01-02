import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ActivityChart } from "./ActivityChart";

const rows = [
  { startMs: Date.parse("2026-03-31T23:00:00Z"), builds: 2, submissions: 1 },
  { startMs: Date.parse("2026-04-01T23:00:00Z"), builds: 0, submissions: 0 },
  { startMs: Date.parse("2026-04-02T23:00:00Z"), builds: 8, submissions: 3 },
];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Daily build activity", () => {
  it("announces both exact values in UTC and supports keyboard navigation", () => {
    render(<ActivityChart data={rows} />);
    const plot = screen.getByRole("slider", {
      name: "Daily builds and submissions",
    });
    fireEvent.focus(plot);
    expect(plot.getAttribute("aria-valuetext")).toBe(
      "Apr 2, 2026 UTC, builds 8, submitted 3",
    );
    expect(within(screen.getByRole("tooltip")).getByText("8")).toBeDefined();
    fireEvent.keyDown(plot, { key: "ArrowLeft" });
    expect(plot.getAttribute("aria-valuetext")).toBe(
      "Apr 1, 2026 UTC, builds 0, submitted 0",
    );
    fireEvent.keyDown(plot, { key: "Home" });
    fireEvent.keyDown(plot, { key: "ArrowLeft" });
    expect(plot.getAttribute("aria-valuetext")).toBe(
      "Mar 31, 2026 UTC, builds 2, submitted 1",
    );
    fireEvent.keyDown(plot, { key: "End" });
    fireEvent.keyDown(plot, { key: "ArrowUp" });
    expect(plot.getAttribute("aria-valuenow")).toBe("2");
    fireEvent.keyDown(plot, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("keeps daily ticks legible on a phone and tracks the closest day under the pointer", () => {
    const getStyle = window.getComputedStyle;
    vi.spyOn(window, "getComputedStyle").mockImplementation((element) => {
      const style = getStyle(element);
      if (element.getAttribute("role") === "slider") {
        style.width = "300px";
        style.height = "192px";
      }
      return style;
    });
    const data = Array.from({ length: 14 }, (_, day) => ({
      startMs: Date.UTC(2026, 3, 1 + day),
      builds: day,
      submissions: 0,
    }));
    const { rerender } = render(<ActivityChart data={[]} />);
    expect(screen.queryByRole("slider")).toBeNull();
    rerender(<ActivityChart data={data} />);
    const plot = screen.getByRole("slider");
    expect(
      within(plot)
        .getAllByText(/^Apr/)
        .map((el) => el.textContent),
    ).toEqual(["Apr 1", "Apr 5", "Apr 9", "Apr 14"]);
    fireEvent.pointerMove(plot, { clientX: 28 });
    expect(plot.getAttribute("aria-valuenow")).toBe("0");
    fireEvent.pointerMove(plot, { clientX: 900 });
    expect(plot.getAttribute("aria-valuenow")).toBe("13");
    fireEvent.pointerLeave(plot);
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.pointerDown(plot, { clientX: 151, pointerType: "touch" });
    expect(plot.getAttribute("aria-valuenow")).toBe("6");
    fireEvent.blur(plot);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("keeps a single day selectable when the selected period shrinks", () => {
    const { rerender } = render(<ActivityChart data={rows} />);
    const plot = screen.getByRole("slider");
    fireEvent.focus(plot);
    rerender(<ActivityChart data={[rows[1]]} />);
    expect(plot.getAttribute("aria-valuetext")).toBe(
      "Apr 1, 2026 UTC, builds 0, submitted 0",
    );
    expect(plot.getAttribute("aria-valuemax")).toBe("0");
  });
});

it("omits unobserved submissions from the chart and its accessible values", () => {
  render(<ActivityChart data={rows} buildsOnly />);
  expect(
    screen
      .getByRole("slider", { name: "Daily builds" })
      .getAttribute("aria-valuetext"),
  ).toBe("Apr 2, 2026 UTC, builds 8");
  expect(screen.queryByText("Submitted")).toBeNull();
});
