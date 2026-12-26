import type { ReactNode } from "react";

// GitHub release notes, for the Markdown our releases use: headings, lists,
// paragraphs, bold, code and links. Anything else shows as the text it is, and
// nothing is ever turned into HTML.

type Block =
	| { kind: "heading"; text: string }
	| { kind: "paragraph"; text: string }
	| { kind: "list"; ordered: boolean; items: string[] };

const HEADING = /^#{1,6}\s+(.+?)\s*#*$/;
const LIST_ITEM = /^\s*(?:[-*+]|(\d+)[.)])\s+(.+)$/;
const INLINE =
	/`([^`]+)`|\*\*(.+?)\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>)]*[^\s<>).,;:!?])/;

function parseBlocks(notes: string): Block[] {
	const blocks: Block[] = [];
	let open: Block | null = null;
	const lines = notes.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/);
	for (const line of lines) {
		if (!line.trim()) {
			open = null;
			continue;
		}
		const heading = line.match(HEADING)?.[1];
		if (heading) {
			blocks.push({ kind: "heading", text: heading });
			open = null;
			continue;
		}
		const item = line.match(LIST_ITEM);
		if (item?.[2]) {
			const ordered = item[1] !== undefined;
			if (open?.kind === "list" && open.ordered === ordered) {
				open.items.push(item[2]);
			} else {
				open = { kind: "list", ordered, items: [item[2]] };
				blocks.push(open);
			}
			continue;
		}
		// A line under an open item or paragraph continues it.
		if (open?.kind === "list") {
			open.items.push(`${open.items.pop()} ${line.trim()}`);
		} else if (open) {
			open.text += `\n${line.trim()}`;
		} else {
			open = { kind: "paragraph", text: line.trim() };
			blocks.push(open);
		}
	}
	return blocks;
}

function renderInline(text: string): ReactNode {
	const match = text.match(INLINE);
	if (!match || match.index === undefined) return text;
	const [source, code, bold, label, href, url] = match;
	const target = href ?? url;
	return (
		<>
			{text.slice(0, match.index)}
			{code ? (
				<code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
					{code}
				</code>
			) : bold ? (
				<strong className="font-medium text-foreground">
					{renderInline(bold)}
				</strong>
			) : (
				<a
					href={target}
					target="_blank"
					rel="noreferrer"
					className="underline underline-offset-4 hover:text-foreground"
				>
					{label ?? url}
				</a>
			)}
			{renderInline(text.slice(match.index + source.length))}
		</>
	);
}

export function ReleaseNotes({ notes }: { notes: string }) {
	return (
		<div className="flex flex-col gap-3 break-words text-foreground/90 text-sm leading-relaxed">
			{parseBlocks(notes).map((block, index) => {
				const key = `${block.kind}-${index}`;
				if (block.kind === "heading") {
					return (
						<h4 key={key} className="font-medium text-foreground">
							{renderInline(block.text)}
						</h4>
					);
				}
				if (block.kind === "paragraph") {
					return (
						<p key={key} className="whitespace-pre-line">
							{renderInline(block.text)}
						</p>
					);
				}
				const items = block.items.map((item, position) => {
					const itemKey = `${key}-${position}`;
					return <li key={itemKey}>{renderInline(item)}</li>;
				});
				return block.ordered ? (
					<ol key={key} className="flex list-decimal flex-col gap-1.5 ps-5">
						{items}
					</ol>
				) : (
					<ul key={key} className="flex list-disc flex-col gap-1.5 ps-5">
						{items}
					</ul>
				);
			})}
		</div>
	);
}
