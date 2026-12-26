import "@nanahoshi/test-utils/setup-dom";
import { afterEach, expect, test } from "bun:test";

const { cleanup, render } = await import("@testing-library/react");
const { ReleaseNotes } = await import("./release-notes");

afterEach(cleanup);

test("shows headings, lists, bold and code without their symbols", () => {
	const { container } = render(
		<ReleaseNotes
			notes={
				"<!-- generated -->\r\n## What's New\r\n- **Read & Listen (`v2`) support:** uses `<ruby>`\r\n  in every language.\r\n- Second\r\n\r\nPlain text."
			}
		/>,
	);
	expect(container.querySelector("h4")?.textContent).toBe("What's New");
	expect(
		[...container.querySelectorAll("li")].map((item) => item.textContent),
	).toEqual([
		"Read & Listen (v2) support: uses <ruby> in every language.",
		"Second",
	]);
	expect(container.querySelector("strong code")?.textContent).toBe("v2");
	expect(container.querySelector("ruby")).toBeNull();
	expect(container.querySelector("p")?.textContent).toBe("Plain text.");
});

test("links bare and labelled addresses, and only web ones", () => {
	const { container } = render(
		<ReleaseNotes
			notes={
				"**Full Changelog**: https://github.com/a/b/compare/v1...v2\n[docs](https://example.com/x). [bad](javascript:alert(1)) <img src=x>"
			}
		/>,
	);
	expect(
		[...container.querySelectorAll("a")].map((link) => [
			link.textContent,
			link.getAttribute("href"),
		]),
	).toEqual([
		[
			"https://github.com/a/b/compare/v1...v2",
			"https://github.com/a/b/compare/v1...v2",
		],
		["docs", "https://example.com/x"],
	]);
	expect(container.querySelector("img")).toBeNull();
	expect(container.textContent).toContain("[bad](javascript:alert(1))");
});
