export async function operation<T = unknown>(
  body: Record<string, unknown>,
): Promise<T> {
  const account =
    typeof window === "undefined"
      ? null
      : new URLSearchParams(window.location.search).get("account");
  const path = "/api/auth/operations";
  const response = await fetch(
    account && body.appId
      ? path + "?account=" + encodeURIComponent(account)
      : path,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      credentials: "same-origin",
      cache: "no-store",
    },
  );
  if (!response.ok) throw new Error("Operation failed.");
  return response.json();
}
