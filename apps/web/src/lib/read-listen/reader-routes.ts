import type { loadReadListenReaderSession } from "nanahoshi-reader/modules/read-listen";

type ReadListenReaderSession = NonNullable<
	ReturnType<typeof loadReadListenReaderSession>
>;

export type ReadListenReaderExitPlan =
	| { type: "back" }
	| { type: "navigate"; href: string };

function safeOriginHref(href: string | undefined): string | undefined {
	if (!href?.startsWith("/") || href.startsWith("//")) return undefined;
	try {
		const url = new URL(href, "https://nanahoshi.invalid");
		if (/^\/(?:[a-z]{2}\/)?reader(?:\/|$)/u.test(url.pathname)) {
			return undefined;
		}
		return `${url.pathname}${url.search}${url.hash}`;
	} catch {
		return undefined;
	}
}

export function planReadListenReaderExit({
	session,
	currentHistoryIndex,
	fallbackAudiobookUuid,
	fallbackEbookUuid,
}: {
	session?: ReadListenReaderSession;
	currentHistoryIndex?: number;
	fallbackAudiobookUuid?: string;
	fallbackEbookUuid?: string;
}): ReadListenReaderExitPlan {
	if (session && currentHistoryIndex === session.originHistoryIndex + 1) {
		return { type: "back" };
	}
	const originHref = safeOriginHref(session?.originHref);
	if (originHref) return { type: "navigate", href: originHref };
	const audiobookUuid = fallbackAudiobookUuid ?? session?.audiobookUuid;
	if (audiobookUuid) {
		return {
			type: "navigate",
			href: `/dashboard/audiobooks/${encodeURIComponent(audiobookUuid)}`,
		};
	}
	return {
		type: "navigate",
		href: `/dashboard/books/${encodeURIComponent(
			fallbackEbookUuid ?? session?.ebookUuid ?? "",
		)}`,
	};
}

type ReadListenReaderNavigate = (options: {
	to: "/reader/$uuid";
	params: { uuid: string };
	search: { pair: string } | Record<string, never>;
	replace: true;
	resetScroll: false;
}) => void | Promise<void>;

type OpenReadListenReaderNavigate = (options: {
	to: "/reader/$uuid";
	params: { uuid: string };
	search: { pair: string };
}) => void | Promise<void>;

/** Enters the synchronized reader without changing or recreating playback. */
export async function navigateToReadListenReader({
	navigate,
	ebookUuid,
	pairUuid,
}: {
	navigate: OpenReadListenReaderNavigate;
	ebookUuid: string;
	pairUuid: string;
}): Promise<void> {
	await navigate({
		to: "/reader/$uuid",
		params: { uuid: ebookUuid },
		search: { pair: pairUuid },
	});
}

export async function navigateReadListenReaderMode({
	navigate,
	uuid,
	pairUuid,
}: {
	navigate: ReadListenReaderNavigate;
	uuid: string;
	pairUuid?: string;
}): Promise<void> {
	await navigate({
		to: "/reader/$uuid",
		params: { uuid },
		search: pairUuid ? { pair: pairUuid } : {},
		replace: true,
		resetScroll: false,
	});
}
