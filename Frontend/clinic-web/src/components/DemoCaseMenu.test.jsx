import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import DemoCaseMenu from "./DemoCaseMenu";

jest.mock("lucide-react", () => new Proxy({}, { get: (_, key) => key === "__esModule" ? true : () => null }), { virtual: true });

const cases = [
  { id: "a", title: "Đơn hợp lệ", expect: "Lưu được" },
  { id: "b", title: "Trùng hoạt chất", expect: "Bị chặn" },
];

test("opens the case list outside clipped containers and passes the chosen case", () => {
  const onPick = jest.fn();
  render(
    <div data-testid="clipped" style={{ overflow: "hidden", height: 40 }}>
      <DemoCaseMenu label="Kê đơn mẫu" cases={cases} onPick={onPick} />
    </div>
  );
  expect(screen.queryByRole("menu")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: /Kê đơn mẫu/ }));
  const menu = screen.getByRole("menu");
  expect(screen.getByTestId("clipped").contains(menu)).toBe(false);
  expect(menu.textContent).toContain("Bị chặn");

  fireEvent.click(screen.getByRole("menuitem", { name: /Trùng hoạt chất/ }));
  expect(onPick).toHaveBeenCalledWith(cases[1]);
  expect(screen.queryByRole("menu")).toBeNull();
});

test("closes on Escape and stays shut when disabled", () => {
  const { rerender } = render(<DemoCaseMenu label="Mẫu" cases={cases} onPick={() => {}} />);
  fireEvent.click(screen.getByRole("button", { name: /Mẫu/ }));
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("menu")).toBeNull();

  rerender(<DemoCaseMenu label="Mẫu" cases={cases} onPick={() => {}} disabled />);
  fireEvent.click(screen.getByRole("button", { name: /Mẫu/ }));
  expect(screen.queryByRole("menu")).toBeNull();
});
