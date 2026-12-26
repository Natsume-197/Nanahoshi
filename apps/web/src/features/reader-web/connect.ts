import {
	serverReader,
	serverReadListen,
	serverSessions,
} from "@nanahoshi/reader";
import { bindReaderLocale } from "nanahoshi-reader";
import { playerAudio } from "nanahoshi-reader/modules/player";
import { toast } from "sonner";
import { usePlayAudiobook } from "@/components/audio-player/use-play-audiobook";
import {
	invalidateReadingProgress,
	invalidateRecommendations,
} from "@/lib/invalidate-progress";
import { posthog } from "@/lib/posthog";
import { resetThemeColor, setThemeColor } from "@/lib/theme-color";
import { getLocale } from "@/paraglide/runtime";
import { getCoverUrl } from "@/utils/covers";
import { client } from "@/utils/orpc";
import { type AudiobookDetails, toPlayerData } from "./player-source";

let appRouter: { navigate(options: { href: string }): unknown } | undefined;

/** Once at startup: the player and the statistics also speak the app's language. */
export function connectReader(router: typeof appRouter) {
	appRouter = router;
	bindReaderLocale(() => getLocale());
}

export const webReader = serverReader(client, {
	locale: () => getLocale(),
	setChromeColor: (color) =>
		color === null ? resetThemeColor() : setThemeColor(color),
	notifyError: (message) => toast.error(message),
	onProgressSaved: invalidateReadingProgress,
	onReadingEnded: invalidateRecommendations,
});

export const webSessions = serverSessions(client, {
	coverUrl: getCoverUrl,
	openLink: (href) => void appRouter?.navigate({ href }),
	usePlayAudiobook,
	track: (event, properties) => posthog?.capture(event, properties),
});

export const webReadListen = serverReadListen(
	client,
	// It comes from the server as the reader's connection asked for it.
	playerAudio((audiobook) => toPlayerData(audiobook as AudiobookDetails)),
);
