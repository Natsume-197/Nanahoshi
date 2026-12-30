import { Skeleton } from "@nanahoshi/ui/components/skeleton";
import { cn } from "@nanahoshi/ui/lib/utils";
import { Microphone } from "@phosphor-icons/react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useMemo } from "react";
import { CollectionSearch } from "@/components/shared/collection-search";
import { CollectionToolbar } from "@/components/shared/collection-toolbar";
import { EmptyState } from "@/components/shared/empty-state";
import { type SortOption, SortSelect } from "@/components/shared/sort-select";
import { VirtualizedCardGrid } from "@/components/shared/virtualized-card-grid";
import { useDebounce } from "@/hooks/use-debounce";
import { useUiSnapshotState } from "@/hooks/use-ui-snapshot-state";
import { PAGE_SHELL } from "@/lib/page-layout";
import { m } from "@/paraglide/messages";
import { BOOK_GRID_CLASS } from "@/utils/covers";
import { orpc } from "@/utils/orpc";

const PAGE_SIZE = 30;
const SKELETON_KEYS = Array.from(
	{ length: 12 },
	(_, i) => `narrator-skeleton-${i}`,
);

type SortMode = "name" | "books";

const audiobookCount = (count: number) => m["media.audiobook_count"]({ count });

const NARRATOR_CARD_ROW_ESTIMATE = ({ columnWidth }: { columnWidth: number }) =>
	Math.ceil(columnWidth + 64);

export const Route = createFileRoute("/dashboard/narrators/")({
	component: NarratorsPage,
	beforeLoad: ({ context }) => {
		if (!context.session) {
			throw redirect({ to: "/login" });
		}
	},
});

function NarratorsPage() {
	const sortOptions: readonly SortOption<SortMode>[] = [
		{ value: "name", label: m["auth.name"]() },
		{ value: "books", label: m["catalog_pages.most_audio"]() },
	];
	const [sort, setSort] = useUiSnapshotState<SortMode>(
		"narrators-sort",
		"name",
	);
	const [search, setSearch] = useUiSnapshotState("narrators-search", "");
	const query = useDebounce(search.trim(), 300);
	const isSearching = query.length > 0;

	const {
		data,
		isLoading,
		isFetching,
		hasNextPage,
		fetchNextPage,
		isFetchingNextPage,
	} = useInfiniteQuery(
		orpc.narrators.list.infiniteOptions({
			input: (pageParam: number) => ({
				limit: PAGE_SIZE,
				cursor: pageParam,
				sort,
				query: query || undefined,
			}),
			getNextPageParam: (lastPage, _allPages, lastPageParam) =>
				lastPage.length === PAGE_SIZE ? lastPageParam + PAGE_SIZE : undefined,
			initialPageParam: 0,
			staleTime: 30_000,
		}),
	);

	const { data: total } = useQuery({
		...orpc.narrators.count.queryOptions(),
		staleTime: 30_000,
	});

	const narratorsList = useMemo(() => data?.pages.flat() ?? [], [data]);

	return (
		<div className={cn(PAGE_SHELL, "space-y-6")}>
			<CollectionToolbar
				title={m["nav.narrators"]()}
				loading={isFetching && !isLoading && !isFetchingNextPage}
				subtitle={
					!isLoading && !isSearching && narratorsList.length > 0 && total
						? m["catalog_pages.narrator_count"]({ count: total })
						: undefined
				}
				actions={
					!isLoading && (narratorsList.length > 0 || isSearching) ? (
						<>
							<CollectionSearch
								value={search}
								onChange={setSearch}
								placeholder={m["catalog_pages.search_narrators"]()}
								ariaLabel={m["catalog_pages.search_narrators"]()}
							/>
							{!isSearching && narratorsList.length > 0 && (
								<SortSelect
									value={sort}
									onChange={setSort}
									options={sortOptions}
									ariaLabel={m["common.sort"]()}
								/>
							)}
						</>
					) : undefined
				}
			/>

			{isLoading && (
				<div className={cn(BOOK_GRID_CLASS, "gap-5")}>
					{SKELETON_KEYS.map((key) => (
						<div key={key} className="flex flex-col items-center gap-2">
							<Skeleton className="aspect-square w-full rounded-full" />
							<Skeleton className="h-4 w-2/3 rounded" />
						</div>
					))}
				</div>
			)}

			{!isLoading && narratorsList.length === 0 && (
				<EmptyState
					title={
						isSearching
							? m["catalog_pages.no_matches"]()
							: m["catalog_pages.no_narrators"]()
					}
					description={
						isSearching
							? m["catalog_pages.no_query_matches"]({ query })
							: m["catalog_pages.audio_hint"]()
					}
				/>
			)}

			{narratorsList.length > 0 && (
				<VirtualizedCardGrid
					items={narratorsList}
					getKey={(narrator) => narrator.uuid}
					gap={20}
					estimateRowHeight={NARRATOR_CARD_ROW_ESTIMATE}
					hasNextPage={hasNextPage}
					isFetchingNextPage={isFetchingNextPage}
					fetchNextPage={fetchNextPage}
					renderItem={(narrator) => (
						<Link
							to="/dashboard/narrators/$uuid"
							params={{ uuid: narrator.uuid }}
							preload="intent"
							className="group block"
						>
							<div className="flex aspect-square items-center justify-center rounded-full bg-muted/70 transition-colors group-hover:bg-muted">
								<Microphone className="size-14 text-muted-foreground/40 transition-colors group-hover:text-muted-foreground/60" />
							</div>
							<div className="pt-2 text-center">
								<p className="line-clamp-2 font-medium text-sm leading-tight">
									{narrator.name}
								</p>
								<p className="text-muted-foreground text-xs">
									{audiobookCount(narrator.audiobookCount)}
								</p>
							</div>
						</Link>
					)}
				/>
			)}
		</div>
	);
}
