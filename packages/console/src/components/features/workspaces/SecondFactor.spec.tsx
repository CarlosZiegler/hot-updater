import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { SecondFactorChallenge, SecondFactorSettings } from "./SecondFactor";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const code = "1234-5678-90AB-CDEF-1234-5678";
const key = "JBSWY3DPEHPK3PXP";

it("shows a local QR and recovery codes first, then enables only after proof", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ enabled: false, recovered: false }))
    .mockResolvedValueOnce(
      Response.json({
        uri: "otpauth://totp/Demo?secret=" + key,
        codes: [code],
      }),
    )
    .mockResolvedValueOnce(Response.json({ enabled: true, recovered: false }));
  vi.stubGlobal("fetch", request);
  const onChanged = vi.fn();
  render(<SecondFactorSettings onChanged={onChanged} />);
  fireEvent.click(await screen.findByText("Set up authenticator"));
  expect(
    (await screen.findByRole("img", { name: "Authenticator setup QR code" }))
      .tagName,
  ).toBe("svg");
  expect(screen.getByDisplayValue(key)).toBeTruthy();
  expect(screen.getByText(code)).toBeTruthy();
  expect(screen.getByText("Off")).toBeTruthy();
  fireEvent.click(screen.getByText("I saved the codes"));
  expect(screen.queryByText(code)).toBeNull();
  expect(screen.queryByDisplayValue(key)).toBeNull();
  expect(screen.queryByText("Use a recovery code")).toBeNull();
  fireEvent.change(screen.getByLabelText("Authenticator code"), {
    target: { value: "123456" },
  });
  fireEvent.click(screen.getByText("Enable two-factor authentication"));
  expect(await screen.findByText("Enabled")).toBeTruthy();
  expect(onChanged).toHaveBeenCalledOnce();
  expect(request).toHaveBeenCalledTimes(3);
  expect(request).toHaveBeenLastCalledWith(
    "/api/auth/second-factor",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ action: "activate", code: "123456" }),
    }),
  );
});

it("keeps sign out available if recovery verification is rate limited", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({}, { status: 429 }));
  vi.stubGlobal("fetch", request);
  render(<SecondFactorChallenge />);
  fireEvent.click(screen.getByText("Use a recovery code"));
  fireEvent.change(screen.getByLabelText("Recovery code"), {
    target: { value: code },
  });
  fireEvent.click(screen.getByText("Verify and continue"));
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Wait a minute",
  );
  expect((screen.getByText("Sign out") as HTMLButtonElement).disabled).toBe(
    false,
  );
  expect(request).toHaveBeenCalledWith(
    "/api/auth/second-factor",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ action: "challenge", code }),
    }),
  );
});

it("asks for another proof if the recovery window closed before confirming", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ enabled: true, recovered: true }))
    .mockResolvedValueOnce(Response.json({}, { status: 400 }));
  vi.stubGlobal("fetch", request);
  render(<SecondFactorSettings />);
  fireEvent.click(await screen.findByText("Disable"));
  expect(screen.queryByLabelText("Authenticator code")).toBeNull();
  fireEvent.click(screen.getByText("Disable two-factor authentication"));
  expect(await screen.findByLabelText("Authenticator code")).toBeTruthy();
  expect(screen.getByText("Enabled")).toBeTruthy();
});
