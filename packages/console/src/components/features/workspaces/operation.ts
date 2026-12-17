export async function operation<T = unknown>(
  body: Record<string, unknown>,
): Promise<T> {
  const response = await fetch("/api/auth/operations", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Operation failed.");
  return response.json();
}
