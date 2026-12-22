import assert from "node:assert/strict";
import { test } from "node:test";
import { openPage, stories } from "./page.js";

async function summary(settings) {
	const storage = { frontPageFirstSeen: {} };
	const page = await openPage(stories(3), { settings, storage });
	return {
		requests: page.requests.length,
		tldrs: page.all(".hn-tldr").length,
		ranks: page.highlightedRanks().length,
		since: page.all(".hn-since").length,
		comments: page.all(".hn-comments").length,
	};
}
const everything = { requests: 1, tldrs: 3, ranks: 3, since: 1, comments: 3 };

test("everything is on by default", async () => {
	assert.deepEqual(await summary({}), everything);
});

test("each feature can be turned off", async () => {
	assert.deepEqual(await summary({ tldrs: false }), { ...everything, requests: 0, tldrs: 0 });
	assert.deepEqual(await summary({ newStories: false }), { ...everything, ranks: 0, since: 0 });
	assert.deepEqual(await summary({ comments: false }), { ...everything, comments: 0 });
});
