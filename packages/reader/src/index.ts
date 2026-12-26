import {
	coverLadder,
	masterWidthFromFilename,
} from "@nanahoshi/api/lib/cover-ladder";
import type { AppRouter } from "@nanahoshi/api/routers/index";
import type { RouterClient } from "@orpc/server";
import type { ReaderBook, ReaderHost } from "nanahoshi-reader";
import type {
	ReadListenAudio,
	ReadListenModuleOptions,
} from "nanahoshi-reader/modules/read-listen";
import type { SessionsOptions } from "nanahoshi-reader/modules/sessions";

export { usePresenceIdle } from "./use-presence-idle";

export interface ReaderClientContext {
	/** Let the request outlive page hide/freeze (final progress saves). */
	keepalive?: boolean;
}

export type ReaderApi = RouterClient<AppRouter, ReaderClientContext>;

/** Absolute URL of one cover rendition; each app knows its server's address. */
export type CoverUrl = (filename: string, width: number) => string;

/** What the server says of a book, in the web's loader and in the phone. */
export interface ServerBook {
	title?: string | null;
	filename?: string | null;
	cover?: string | null;
	filesizeKb?: number | null;
	filehash?: string | null;
	pageCount?: number | null;
	languageCode?: string | null;
	contentForm?: "text" | "images" | null;
}

export function readerBook(
	uuid: string,
	/** Server that authorizes this reading. */
	serverId: string | null,
	book: ServerBook | null | undefined,
	coverUrl: CoverUrl,
): ReaderBook {
	const cover = book?.cover?.split("/").pop();
	return {
		id: uuid,
		source: serverId ?? undefined,
		filename: book?.filename,
		title: book?.title,
		cover: cover && coverUrl(cover, 1_200),
		size: book?.filesizeKb ? book.filesizeKb * 1024 : undefined,
		hash: book?.filehash,
		pageCount: book?.pageCount,
		language: book?.languageCode,
		contentForm: book?.contentForm,
	};
}

/** The reader with its files, positions and settings on a Nanahoshi server. */
export function serverReader(
	api: ReaderApi,
	{
		onProgressSaved,
		onReadingEnded,
		...app
	}: Omit<ReaderHost, "openFile" | "progress" | "settings" | "onClosed"> & {
		/** Reading progress changed; refresh anything showing it. */
		onProgressSaved(): void;
		/** A book was closed; recommendations may have moved. */
		onReadingEnded(): void;
	},
): ReaderHost {
	return {
		...app,
		openFile: async ({ id, source }, { signal }) => {
			if (!source) throw new Error("Reading requires a server connection");
			return api.files.getReaderUrl({ uuid: id, serverId: source }, { signal });
		},
		progress: {
			load: async (bookUuid, { signal }) => {
				const saved = await api.readingProgress.getProgress(
					{ bookUuid },
					{ signal },
				);
				if (!saved) return null;
				// The server commits positions by when the reader moved. Any later
				// date would make an older device look newer after a delayed save.
				const movedAt = saved.positionUpdatedAt ?? saved.lastReadAt;
				return {
					exploredCharCount: saved.exploredCharCount ?? 0,
					bookCharCount: saved.bookCharCount ?? 0,
					modifiedAt:
						saved.positionIntentAt ??
						(movedAt ? new Date(movedAt).getTime() : 0),
				};
			},
			save: async (bookUuid, { modifiedAt, ...progress }, { keepalive }) => {
				await api.readingProgress.saveProgress(
					{ bookUuid, ...progress, positionIntentAt: modifiedAt },
					{ context: { keepalive } },
				);
				onProgressSaved();
			},
		},
		settings: api.userSettings,
		onClosed: () => {
			onReadingEnded();
			clearActivity(api);
		},
	};
}

/** Reading sessions and statistics, with links to the pages of Nanahoshi. */
export function serverSessions(
	api: ReaderApi,
	{
		coverUrl,
		...app
	}: Pick<SessionsOptions, "openLink" | "usePlayAudiobook" | "track"> & {
		coverUrl: CoverUrl;
	},
): SessionsOptions {
	return {
		...app,
		source: sessionsSource(api),
		links: {
			statistics: "/dashboard/stats?view=reading",
			library: "/dashboard/books",
			read: (uuid) => `/reader/${uuid}`,
			book: (uuid, mediaType) =>
				`/dashboard/${mediaType === "audiobook" ? "audiobooks" : "books"}/${uuid}`,
		},
		coverImage: (cover, widths) => {
			const filename = cover.split("/").pop();
			if (!filename) return null;
			// The server's resize buckets, up to what the original can give.
			const ladder = coverLadder(widths, masterWidthFromFilename(filename));
			return {
				src: coverUrl(filename, ladder[0] ?? widths[0] ?? 128),
				srcSet: ladder
					.map((width) => `${coverUrl(filename, width)} ${width}w`)
					.join(", "),
			};
		},
	};
}

/**
 * One by one: the client answers to any name, so handing it over whole would
 * also promise what the reader only uses where it exists.
 */
function sessionsSource({
	readingSessions: api,
}: ReaderApi): SessionsOptions["source"] {
	return {
		preferences: api.preferences,
		setPreferences: api.setPreferences,
		setGoals: api.setGoals,
		overview: api.overview,
		today: api.today,
		sync: api.sync,
		history: api.history,
		mutateRun: api.mutateRun,
		setGoal: api.setGoal,
		discardRun: api.discardRun,
		discard: api.discard,
		correct: api.correct,
	};
}

/** Read & Listen with the pairings of the server, and the app's own player. */
export function serverReadListen(
	api: ReaderApi,
	audio: ReadListenAudio,
): Pick<ReadListenModuleOptions, "source" | "audio" | "onActivity"> {
	return {
		audio,
		source: {
			getSession: (input, options) => api.readListen.getSession(input, options),
			getAudiobook: async ({ uuid }, options) => {
				const audiobook = await api.audiobooks.getDetails({ uuid }, options);
				if (!audiobook) throw new Error("The audiobook is not available");
				return audiobook;
			},
		},
		onActivity: (reading) => {
			if (reading)
				void api.presence.markReadListenActivity(reading).catch(() => {});
			else clearActivity(api);
		},
	};
}

/** Nobody sees them reading any more; without this it would take a while. */
function clearActivity(api: ReaderApi) {
	void api.presence
		.clearActivity({ context: { keepalive: true } })
		.catch(() => {});
}
