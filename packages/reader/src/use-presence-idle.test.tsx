import "@nanahoshi/test-utils/setup-dom";
import { expect, mock, test } from "bun:test";
import { renderBindingHook } from "@nanahoshi/test-utils/render-binding-hook";
import type { ReaderApi } from "./index";
import { usePresenceIdle } from "./use-presence-idle";

test("reconciles a stale server-side away flag when idle tracking mounts", () => {
	const setIdle = mock(() => Promise.resolve());
	const api = { presence: { setIdle } } as unknown as ReaderApi;
	renderBindingHook(() => usePresenceIdle(api));

	expect(setIdle).toHaveBeenCalledTimes(1);
	expect(setIdle).toHaveBeenCalledWith({ idle: false });
});
