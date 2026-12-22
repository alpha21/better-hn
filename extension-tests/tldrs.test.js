import assert from "node:assert/strict";
import { test } from "node:test";
import { openPage, stories } from "./page.js";

const sublineText = (page) => page.all(".subline")[0].textContent.replace(/\s+/g, " ").trim();

for (const [name, options, expected] of [
	["logged out", {}, /ago \| tldr \| 10 comments$/],
	["logged in", { loggedIn: true }, /\| flag \| hide \| tldr \| 10 comments$/],
	["when another extension wraps the comments link", { wrapComments: true }, /ago \| tldr \| 10 comments$/],
]) {
	test(`puts the link before the comments, ${name}`, async () => {
		assert.match(sublineText(await openPage(stories(3), options)), expected);
	});
}

test("opens and closes a summary", async () => {
	const page = await openPage(stories(3));
	const [link] = page.all(".subline [aria-controls]");
	assert.equal(page.openTldrs(), 0);
	page.click(link);
	assert.equal(page.openTldrs(), 1);
	assert.equal(link.getAttribute("aria-expanded"), "true");
	page.click(link);
	assert.equal(page.openTldrs(), 0);
});

test("only asks about stories with 5+ points, 30 at a time", async () => {
	const page = await openPage([...stories(35), { id: "1", points: 4 }]);
	assert.deepEqual(page.requests.map((ids) => ids.length), [30, 5]);
	assert.ok(!page.requests.flat().includes("1"));
});

test("adds links as summaries become ready, and recovers from errors", async () => {
	const page = await openPage(stories(3), {
		respond(ids, request) {
			if (request === 2) return { error: "HTTP 500" };
			const status = (id) => {
				if (id === "1000") return { status: "unavailable" };
				if (id === "1001" || request > 2) return { status: "ready", tldr: "<b>Text</b>" };
				return { status: "pending" };
			};
			return { items: Object.fromEntries(ids.map((id) => [id, status(id)])) };
		},
	});
	assert.equal(page.all(".hn-tldr").length, 1);
	await page.advance(60_000);
	assert.deepEqual(page.requests, [["1000", "1001", "1002"], ["1002"], ["1002"]]);
	assert.deepEqual(page.all(".hn-tldr").map((panel) => panel.id), ["tldr_1001", "tldr_1002"]);
	assert.equal(page.all(".hn-tldr b").length, 0, "summaries must not be parsed as HTML");
});

test("shows and hides all summaries, including late ones", async () => {
	const page = await openPage(stories(4), {
		respond: (ids, request) => ({
			items: Object.fromEntries(
				ids.map((id) => [
					id,
					id === "1003" && request === 1 ? { status: "pending" } : { status: "ready", tldr: "Text" },
				]),
			),
		}),
	});
	const [toggle] = page.all(".hn-show-all a");
	assert.equal(toggle.textContent, "Show all tldrs");
	page.click(toggle);
	assert.equal(toggle.textContent, "Hide all tldrs");
	await page.advance(60_000);
	assert.equal(page.openTldrs(), 4);

	page.click(page.all(".subline [aria-controls]")[0]);
	assert.equal(toggle.textContent, "Show all tldrs");
	page.click(toggle);
	assert.equal(page.openTldrs(), 4);
	page.click(toggle);
	assert.equal(page.openTldrs(), 0);
});
