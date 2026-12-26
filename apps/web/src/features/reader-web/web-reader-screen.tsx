import {
	readerBook,
	type ServerBook,
	usePresenceIdle,
} from "@nanahoshi/reader";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useRouter, useRouterState } from "@tanstack/react-router";
import { Reader, ReaderLoadingScreen } from "nanahoshi-reader";
import {
	useAudioPlayerActions,
	useAudioPlayerBook,
	useAudioPlayerExpanded,
} from "nanahoshi-reader/modules/player";
import {
	findReadyReadListenPairing,
	loadReadListenReaderSession,
	readListen,
} from "nanahoshi-reader/modules/read-listen";
import { sessions } from "nanahoshi-reader/modules/sessions";
import { shouldReserveReaderPlayerSpace } from "@/components/audio-player/player-route-visibility";
import { usePresenceEvents } from "@/hooks/use-presence-events";
import { useSyncActiveOrg } from "@/hooks/use-sync-active-org";
import { authClient } from "@/lib/auth-client";
import {
	navigateReadListenReaderMode,
	planReadListenReaderExit,
} from "@/lib/read-listen/reader-routes";
import { transitionReadListenNavigation } from "@/lib/read-listen/view-transition";
import { getCoverUrl } from "@/utils/covers";
import { client, orpc } from "@/utils/orpc";
import { webReader, webReadListen, webSessions } from "./connect";
import { resolveReaderServerId } from "./reader-server-id";

export function ReaderRoutePending() {
	const audioPlayerBook = useAudioPlayerBook();
	const readListenActive = useRouterState({
		select: ({ location }) =>
			Boolean((location.search as { pair?: string }).pair),
	});
	return (
		<ReaderLoadingScreen
			state={{ phase: "loading" }}
			entering
			reservePlayerSpace={shouldReserveReaderPlayerSpace(
				readListenActive,
				Boolean(audioPlayerBook),
			)}
		/>
	);
}

/** The reader inside the web app: org, presence, audio player and Read & Listen. */
export function WebReaderScreen({
	book,
	switchedOrgId,
	uuid,
	userId,
	sessionServerId,
	readListenPairUuid,
}: {
	book: ServerBook | null | undefined;
	switchedOrgId: string | null | undefined;
	uuid: string;
	userId: string;
	/** The session's active server, known before the auth org store loads. */
	sessionServerId?: string | null;
	readListenPairUuid?: string;
}) {
	const navigate = useNavigate();
	const router = useRouter();
	const isAudioPlayerExpanded = useAudioPlayerExpanded();
	const audioPlayerBook = useAudioPlayerBook();
	const { stop } = useAudioPlayerActions();
	const reservePlayerSpace = shouldReserveReaderPlayerSpace(
		Boolean(readListenPairUuid),
		Boolean(audioPlayerBook),
	);
	const pairingsQuery = useQuery(
		orpc.readListen.getPairings.queryOptions({
			input: { publicationUuid: uuid },
		}),
	);
	const readyPairing = findReadyReadListenPairing(pairingsQuery.data?.pairings);
	const readListenModule = readListen({
		...webReadListen,
		pairUuid: readListenPairUuid,
		readyPairUuid: readyPairing?.id,
		stopAudio: stop,
		enterMode: (pairUuid) =>
			navigateReadListenReaderMode({
				navigate: (options) => navigate(options),
				uuid,
				pairUuid,
			}),
		leaveMode: () =>
			navigateReadListenReaderMode({
				navigate: (options) => navigate(options),
				uuid,
			}),
		// Back to wherever Read & Listen was started from (the audiobook, or
		// the book's page), with the web's view transition.
		exitReadListen: () =>
			transitionReadListenNavigation({
				direction: "exit",
				update: async () => {
					const plan = planReadListenReaderExit({
						session: readListenPairUuid
							? loadReadListenReaderSession({ pairUuid: readListenPairUuid })
							: undefined,
						currentHistoryIndex:
							router.latestLocation.state.__TSR_index ??
							router.history.location.state.__TSR_index,
						fallbackAudiobookUuid: audioPlayerBook?.uuid,
						fallbackEbookUuid: uuid,
					});
					if (plan.type === "back") {
						await new Promise<void>((resolve) => {
							const unsubscribe = router.subscribe("onResolved", () => {
								unsubscribe();
								resolve();
							});
							router.history.back();
						});
						return;
					}
					await router.navigate({ href: plan.href });
				},
			}),
		playerBar: reservePlayerSpace
			? { expanded: isAudioPlayerExpanded }
			: undefined,
	});

	useSyncActiveOrg(switchedOrgId);
	// The reader is a full-page route outside DashboardLayout, so it would
	// otherwise drop the presence connection mid-read. Keeping the socket open
	// here holds them "online" (and "reading" via the sync).
	usePresenceEvents();
	usePresenceIdle(client);

	const { data: activeOrg, isPending: activeOrgPending } =
		authClient.useActiveOrganization();
	const serverId = resolveReaderServerId({
		switchedOrgId,
		activeOrgId: activeOrg?.id,
		activeOrgPending,
		sessionServerId,
	});

	const openBookDetail = () =>
		navigate({ to: "/dashboard/books/$uuid", params: { uuid } });
	const exitReader = () => {
		if (!readListenPairUuid) {
			void openBookDetail();
			return;
		}
		void transitionReadListenNavigation({
			direction: "exit",
			update: openBookDetail,
		});
	};

	// On a cold load the server is known a moment later, once the session loads.
	if (!serverId && activeOrgPending)
		return (
			<ReaderLoadingScreen
				state={{ phase: "loading" }}
				reservePlayerSpace={reservePlayerSpace}
			/>
		);

	return (
		<Reader
			host={webReader}
			book={readerBook(uuid, serverId, book, getCoverUrl)}
			owner={userId}
			modules={[readListenModule, sessions(webSessions)]}
			onExit={exitReader}
			onBookCompleted={openBookDetail}
		/>
	);
}
