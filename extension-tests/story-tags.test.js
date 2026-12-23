import assert from "node:assert/strict";
import { test } from "node:test";
import { openPage, stories } from "./page.js";

const tags = { 1000: ["ai", "us-politics"], 1001: ["space", "made-up"] };
const links = (page) => page.all(".hn-show-all a").map((link) => link.textContent);
const shown = (page) => page.document.body.classList.contains("hn-show-tags");

test("shows and hides tags next to the title, and remembers the choice", async () => {
	const page = await openPage(stories(3), { tags });
	assert.deepEqual(
		page.all(".titleline .hn-tag").map((element) => element.textContent),
		["AI", "US politics", "Space"],
	);
	assert.deepEqual(links(page), ["Show all tldrs", "Show tags", "Dark mode"]);
	assert.equal(shown(page), false);

	page.click(page.all(".hn-show-all a")[1]);
	assert.equal(shown(page), true);
	assert.deepEqual(links(page), ["Show all tldrs", "Hide tags", "Dark mode"]);

	const reloaded = await openPage(stories(3), { tags, storage: page.storage });
	assert.equal(shown(reloaded), true);
	reloaded.click(reloaded.all(".hn-show-all a")[1]);
	assert.equal(shown(reloaded), false);
	assert.equal(reloaded.storage.showTags, false);
});

test("has no link if no story has tags", async () => {
	assert.deepEqual(links(await openPage(stories(3))), ["Show all tldrs", "Dark mode"]);
});

test("works with summaries off", async () => {
	const settings = { tldrs: false, hiddenTopics: ["crypto"] };
	assert.deepEqual(links(await openPage(stories(3), { tags, settings })), ["Show tags", "Dark mode"]);
});

test("shows tags of stories without a summary", async () => {
	const respond = (ids) => ({
		items: Object.fromEntries(ids.map((id) => [id, { status: "unavailable", tags: ["ai"] }])),
	});
	const page = await openPage(stories(1), { respond });
	assert.equal(page.all(".titleline .hn-tags")[0].textContent, "AI");
	assert.equal(page.all(".hn-tldr").length, 0);
});
