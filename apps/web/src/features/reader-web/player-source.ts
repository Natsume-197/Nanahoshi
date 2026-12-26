import { env } from "@nanahoshi/env/web";
import type {
	AudiobookPlayerData,
	PlayerSource,
} from "nanahoshi-reader/modules/player";
import {
	invalidateListeningProgress,
	invalidateRecommendations,
} from "@/lib/invalidate-progress";
import {
	coverPresets,
	getCoverFilename,
	getCoverPresetUrl,
	getCoverSrcSet,
	getCoverUrl,
} from "@/utils/covers";
import { client } from "@/utils/orpc";

export type AudiobookDetails = NonNullable<
	Awaited<ReturnType<typeof client.audiobooks.getDetails>>
>;

/** Map the audiobook detail payload to the shape the player consumes. */
export function toPlayerData(ab: AudiobookDetails): AudiobookPlayerData {
	const cover = getCoverFilename(ab.cover);
	return {
		uuid: ab.uuid,
		title: ab.title,
		filename: ab.filename,
		cover: cover
			? {
					src: getCoverPresetUrl(cover, coverPresets.thumbnail),
					srcSet: getCoverSrcSet(cover, coverPresets.thumbnail.widths),
					large: getCoverUrl(cover, 1200),
				}
			: null,
		duration: ab.duration,
		authors: ab.authors?.map((a) => ({ name: a.name })) ?? [],
		narrators: ab.narrators?.map((n) => ({ name: n.name })) ?? [],
		chapters: (ab.chapters ?? []).map((ch) => ({
			index: ch.index,
			title: ch.title,
			startTime: ch.startTime,
			endTime: ch.endTime,
		})),
		audioFiles: (ab.audioFiles ?? []).map((f) => ({
			index: f.index,
			duration: f.duration,
		})),
		seriesUuid: ab.series?.uuid ?? null,
	};
}

let completedBook: string | undefined;

export const playerSource: PlayerSource = {
	trackUrl: (uuid, index) => `${env.VITE_SERVER_URL}/stream/${uuid}/${index}`,
	loadProgress: (bookUuid) =>
		client.listeningProgress.getProgress({ bookUuid }),
	saveProgress: async (update) => {
		await client.listeningProgress.saveProgress(update, {
			// Let a final save survive tab close/mobile app suspension.
			context: { keepalive: true },
		});
		// A speed on its own changes nothing that is on screen.
		if (!update.status) return;
		invalidateListeningProgress();
		// The player never unmounts, so finishing a book is its "session end".
		const completed = update.status === "completed";
		if (completed && completedBook !== update.bookUuid)
			invalidateRecommendations();
		completedBook = completed ? update.bookUuid : undefined;
	},
	getAudiobook: async (uuid) => {
		const details = await client.audiobooks.getDetails({ uuid });
		return details ? toPlayerData(details) : null;
	},
	listSeries: (seriesUuid) => client.audiobooks.listBySeries({ seriesUuid }),
	onStopped: () =>
		client.presence
			.clearActivity({ context: { keepalive: true } })
			.catch(() => {}),
};
