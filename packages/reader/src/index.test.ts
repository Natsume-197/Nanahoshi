import { beforeEach, describe, expect, mock, test } from "bun:test";
import {
	type ReaderApi,
	readerBook,
	serverReader,
	serverReadListen,
	serverSessions,
} from "./index";

const calls: [string, ...unknown[]][] = [];
let answers: Record<string, unknown> = {};
/** Any procedure of the server: notes the call and gives the answer set for it. */
const procedure = (path: string): unknown =>
	new Proxy(() => {}, {
		get: (_, name) =>
			procedure(path ? `${path}.${String(name)}` : String(name)),
		apply: async (_, __, args) => {
			calls.push([path, ...args]);
			const answer = answers[path];
			if (answer instanceof Error) throw answer;
			return answer;
		},
	});
const api = procedure("") as ReaderApi;
const coverUrl = (filename: string, width: number) => `${filename}@${width}`;

const onProgressSaved = mock(() => void calls.push(["onProgressSaved"]));
const onReadingEnded = mock(() => void calls.push(["onReadingEnded"]));
const host = serverReader(api, {
	locale: () => "es",
	onProgressSaved,
	onReadingEnded,
});

beforeEach(() => {
	calls.length = 0;
	answers = {};
});

describe("a book of the server", () => {
	test("keeps what the reader needs to know before opening it", () => {
		expect(
			readerBook(
				"book",
				"server",
				{
					title: "夜の駅",
					filename: "yoru.epub",
					cover: "/covers/abc_1400.avif",
					filesizeKb: 2,
					filehash: "hash",
					pageCount: 9,
					languageCode: "ja",
					contentForm: "text",
				},
				coverUrl,
			),
		).toEqual({
			id: "book",
			source: "server",
			title: "夜の駅",
			filename: "yoru.epub",
			cover: "abc_1400.avif@1200",
			size: 2048,
			hash: "hash",
			pageCount: 9,
			language: "ja",
			contentForm: "text",
		});
	});

	test("is asked of the server that has it, and never without one", async () => {
		answers["files.getReaderUrl"] = { url: "/file", filename: "yoru.epub" };
		const { signal } = new AbortController();
		await expect(
			host.openFile({ id: "book", source: "server" }, { signal }),
		).resolves.toEqual({ url: "/file", filename: "yoru.epub" });
		expect(calls).toEqual([
			["files.getReaderUrl", { uuid: "book", serverId: "server" }, { signal }],
		]);
		await expect(host.openFile({ id: "book" }, {})).rejects.toThrow(
			"server connection",
		);
	});
});

describe("the position on the server", () => {
	const load = async (saved: object | null) => {
		answers["readingProgress.getProgress"] = saved;
		return host.progress?.load("book", {});
	};

	test("is dated by when the reader moved, not by when it was saved", async () => {
		const saved = {
			exploredCharCount: 40,
			bookCharCount: 100,
			positionIntentAt: 1_000,
			positionUpdatedAt: new Date(5_000),
			lastReadAt: new Date(9_000),
		};
		const position = { exploredCharCount: 40, bookCharCount: 100 };
		expect(await load(saved)).toEqual({ ...position, modifiedAt: 1_000 });
		// Positions from before that date was kept.
		const older = { ...saved, positionIntentAt: null };
		expect(await load(older)).toEqual({ ...position, modifiedAt: 5_000 });
		expect(await load({ ...older, positionUpdatedAt: null })).toEqual({
			...position,
			modifiedAt: 9_000,
		});
		expect(await load({ exploredCharCount: null })).toEqual({
			exploredCharCount: 0,
			bookCharCount: 0,
			modifiedAt: 0,
		});
		expect(await load(null)).toBeNull();
	});

	test("is saved with that date, in a request that outlives the page", async () => {
		await host.progress?.save(
			"book",
			{
				exploredCharCount: 40,
				bookCharCount: 100,
				modifiedAt: 1_000,
				status: "reading",
			},
			{ keepalive: true },
		);
		expect(calls).toEqual([
			[
				"readingProgress.saveProgress",
				{
					bookUuid: "book",
					exploredCharCount: 40,
					bookCharCount: 100,
					status: "reading",
					positionIntentAt: 1_000,
				},
				{ context: { keepalive: true } },
			],
			["onProgressSaved"],
		]);
	});

	test("refreshes nothing when it could not be saved", async () => {
		answers["readingProgress.saveProgress"] = new Error("offline");
		await expect(
			host.progress?.save(
				"book",
				{ bookCharCount: 100, status: "reading" },
				{ keepalive: true },
			),
		).rejects.toThrow("offline");
		expect(calls.map(([name]) => name)).toEqual([
			"readingProgress.saveProgress",
		]);
	});
});

test("closing a book ends the reading for everybody else", async () => {
	answers["presence.clearActivity"] = new Error("offline");
	host.onClosed?.("book");
	expect(calls).toEqual([
		["onReadingEnded"],
		["presence.clearActivity", { context: { keepalive: true } }],
	]);
});

test("the reader is not promised more than the server has", async () => {
	const { source } = serverSessions(api, { coverUrl });
	expect(source.watch).toBeUndefined();
	expect(source.worksOffline).toBeUndefined();
	await source.today({ timeZone: "America/Bogota" });
	expect(calls).toEqual([
		["readingSessions.today", { timeZone: "America/Bogota" }],
	]);
});

test("Read & Listen says what is being read until it ends", () => {
	const { onActivity } = serverReadListen(api, {} as never);
	onActivity?.({ pairUuid: "pair", ebookUuid: "book" });
	onActivity?.(null);
	expect(calls).toEqual([
		[
			"presence.markReadListenActivity",
			{ pairUuid: "pair", ebookUuid: "book" },
		],
		["presence.clearActivity", { context: { keepalive: true } }],
	]);
});

test("the statistics ask for covers in sizes the server has", () => {
	const { coverImage, links } = serverSessions(api, { coverUrl });
	// Its original is 200 pixels wide: a bigger one would lie about its size.
	expect(coverImage?.("/covers/abc_w200.avif", [128, 200, 300])).toEqual({
		src: "abc_w200.avif@128",
		srcSet: expect.stringContaining("abc_w200.avif@128 128w"),
	});
	expect(links?.book?.("a", "audiobook")).toBe("/dashboard/audiobooks/a");
	expect(links?.book?.("a", "ebook")).toBe("/dashboard/books/a");
});
