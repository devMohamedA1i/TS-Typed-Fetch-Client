import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { TypedFetchClient } from "../src/client";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("TypedFetchClient", () => {
  it("joins base URL and validates with zod", async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ id: 1, name: "Ada" })) as unknown as typeof fetch;
    const client = new TypedFetchClient({ baseUrl: "https://api.test/v1", fetchFn });
    const user = await client.get("/users/1", z.object({ id: z.number(), name: z.string() }));
    expect(user).toEqual({ id: 1, name: "Ada" });
    expect(fetchFn).toHaveBeenCalledWith("https://api.test/v1/users/1", expect.objectContaining({ method: "GET" }));
  });

  it("retries transient failures", async () => {
    let calls = 0;
    const fetchFn = vi.fn(async () => {
      calls += 1;
      if (calls < 3) throw new TypeError("network");
      return jsonResponse({ ok: true });
    }) as unknown as typeof fetch;
    const client = new TypedFetchClient({ fetchFn, retries: 3, retryDelayMs: 1 });
    await expect(client.get("https://api.test/ping")).resolves.toEqual({ ok: true });
    expect(calls).toBe(3);
  });

  it("throws validation errors with paths", async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ id: "x" })) as unknown as typeof fetch;
    const client = new TypedFetchClient({ fetchFn });
    await expect(client.get("https://api.test/u", z.object({ id: z.number() }))).rejects.toThrow("id:");
  });

  it("runs interceptors", async () => {
    const fetchFn = vi.fn(async (_url: string, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>)["x-trace"]).toBe("1");
      return jsonResponse({ ok: true });
    }) as unknown as typeof fetch;
    const client = new TypedFetchClient({
      fetchFn,
      interceptors: [{ onRequest: (init) => ({ ...init, headers: { ...(init.headers as any), "x-trace": "1" } }) }],
    });
    await client.get("https://api.test/x");
  });
});
