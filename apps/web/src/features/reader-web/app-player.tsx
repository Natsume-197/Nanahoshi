import { Button } from "@nanahoshi/ui/components/button";
import { ArrowSquareOut, Books, ListPlus } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import {
	Link,
	useNavigate,
	useRouter,
	useRouterState,
} from "@tanstack/react-router";
import {
	AudioPlayerProvider,
	type MiniPlayerProps,
	type MoreActions,
	PlayerHostProvider,
	useAudioPlayerActions,
	useAudioPlayerBook,
} from "nanahoshi-reader/modules/player";
import {
	findReadyReadListenPairing,
	rememberReadListenReaderEntry,
} from "nanahoshi-reader/modules/read-listen";
import { listeningSessions } from "nanahoshi-reader/modules/sessions";
import { type ReactNode, useMemo, useState } from "react";
import { isPlayerHiddenRoute } from "@/components/audio-player/player-route-visibility";
import { useReadListenReaderPrefetch } from "@/components/audio-player/use-read-listen-reader-prefetch";
import { AddToListModal } from "@/components/books/add-to-list-modal";
import { useOverlayBackDismiss } from "@/hooks/use-overlay-back-dismiss";
import { navigateToReadListenReader } from "@/lib/read-listen/reader-routes";
import { transitionReadListenNavigation } from "@/lib/read-listen/view-transition";
import { m } from "@/paraglide/messages";
import { orpc } from "@/utils/orpc";
import { webSessions } from "./connect";
import { playerSource } from "./player-source";

/** The audiobook player around the whole app: it goes on from page to page. */
export function AppPlayer({
	userId,
	children,
}: {
	/** Listening history is recorded only for a known account. */
	userId?: string;
	children: ReactNode;
}) {
	const follower = useMemo(
		() =>
			userId ? listeningSessions({ ...webSessions, owner: userId }) : undefined,
		[userId],
	);
	return (
		<AudioPlayerProvider source={playerSource} follower={follower}>
			<AppPlayerBar>{children}</AppPlayerBar>
		</AudioPlayerProvider>
	);
}

function AppPlayerBar({ children }: { children: ReactNode }) {
	const pathname = useRouterState({
		select: ({ location }) => location.pathname,
	});
	const readListenActive = useRouterState({
		select: ({ location }) =>
			Boolean((location.search as { pair?: string }).pair),
	});
	const openReadListen = useOpenReadListen(!readListenActive);
	// Outside the player's menu, which closes as the dialog opens.
	const [listBook, setListBook] = useState<string>();
	const [listOpen, setListOpen] = useState(false);
	const moreActions = useMemo<MoreActions>(
		() =>
			function PlayerActions({ audiobook, rowClassName, done, collapse }) {
				const row = {
					variant: "ghost",
					size: "sm",
					className: rowClassName,
				} as const;
				return (
					<>
						<Button asChild {...row} onClick={collapse}>
							<Link
								to="/dashboard/audiobooks/$uuid"
								params={{ uuid: audiobook.uuid }}
							>
								<ArrowSquareOut className="size-4" />
								{m["audiobook.player_view_details"]()}
							</Link>
						</Button>
						{audiobook.seriesUuid && (
							<Button asChild {...row} onClick={collapse}>
								<Link
									to="/dashboard/series/$uuid"
									params={{ uuid: audiobook.seriesUuid }}
								>
									<Books className="size-4" />
									{m["audiobook.player_go_to_series"]()}
								</Link>
							</Button>
						)}
						<Button
							{...row}
							onClick={() => {
								done();
								setListBook(audiobook.uuid);
								setListOpen(true);
							}}
						>
							<ListPlus className="size-4" />
							{m["add_to_list.title"]()}
						</Button>
					</>
				);
			},
		[],
	);

	return (
		<PlayerHostProvider
			hidden={isPlayerHiddenRoute(pathname, readListenActive)}
			placement={pathname.startsWith("/reader/") ? "reader" : "dashboard"}
			openReadListen={openReadListen}
			moreActions={moreActions}
			backDismiss={BackDismiss}
		>
			{children}
			{listBook && (
				<AddToListModal
					bookUuid={listBook}
					mediaType="audiobook"
					open={listOpen}
					onOpenChange={setListOpen}
				/>
			)}
		</PlayerHostProvider>
	);
}

/** Browser back closes the expanded player before it leaves the page. */
function BackDismiss({ onDismiss }: { onDismiss: () => void }) {
	return useOverlayBackDismiss(true, onDismiss);
}

/** Opens the book of what plays, when a synchronized text is ready. */
function useOpenReadListen(
	enabled: boolean,
): MiniPlayerProps["openReadListen"] {
	const audiobook = useAudioPlayerBook();
	const { getGlobalCurrentTime, setExpanded } = useAudioPlayerActions();
	const navigate = useNavigate();
	const router = useRouter();
	const pairings = useQuery({
		...orpc.readListen.getPairings.queryOptions({
			input: {
				publicationUuid:
					audiobook?.uuid ?? "00000000-0000-4000-8000-000000000000",
			},
		}),
		enabled: Boolean(audiobook) && enabled,
	});
	const pairing = findReadyReadListenPairing(pairings.data?.pairings);
	const target = useMemo(
		() =>
			pairing
				? { ebookUuid: pairing.ebook.uuid, pairUuid: pairing.id }
				: undefined,
		[pairing],
	);
	const { prepare, warm } = useReadListenReaderPrefetch(target);
	if (!target || !audiobook) return undefined;
	return {
		onIntent: warm,
		onCommitIntent: prepare,
		open: () => {
			prepare();
			rememberReadListenReaderEntry({
				...target,
				audiobookUuid: audiobook.uuid,
				originHref: router.latestLocation.href,
				originHistoryIndex:
					router.latestLocation.state.__TSR_index ??
					router.history.location.state.__TSR_index,
				playheadSeconds: getGlobalCurrentTime(),
			});
			void transitionReadListenNavigation({
				direction: "enter",
				update: async () => {
					setExpanded(false);
					await navigateToReadListenReader({
						navigate: (options) => navigate(options),
						...target,
					});
				},
			});
		},
	};
}
