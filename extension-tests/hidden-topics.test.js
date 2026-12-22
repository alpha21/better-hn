import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import { TAG_NAMES } from "../backend/src/tags.ts";
import { openPage, stories } from "./page.js";

const tags = { 1000: ["ai", "business"], 1001: ["space"], 1002: ["crypto"] };
const hide = (...hiddenTopics) => ({ hiddenTopics });

test("the settings offer exactly the topics the backend uses", () => {
	const code = readFileSync(new URL("../extension/settings.js", import.meta.url), "utf8");
	const topics = vm.runInNewContext(`${code}; Object.keys(TOPICS)`);
	assert.deepEqual([...topics], TAG_NAMES);
});

test("hides nothing by default", async () => {
	const page = await openPage(stories(3), { tags });
	assert.deepEqual(page.hiddenStories(), []);
	assert.equal(page.all(".hn-hidden-count").length, 0);
});

test("hides stories with any of the topics, with all their rows", async () => {
	const page = await openPage(stories(3), { tags, settings: hide("business", "crypto") });
	assert.deepEqual(page.hiddenStories(), ["1000", "1002"]);
	assert.equal(page.all("tr.hn-hidden").length, 6);
	assert.match(page.all(".hn-hidden-count")[0].textContent, /^2 stories hidden by topic Show$/);
});

test("hiding politics hides US politics, but not the other way around", async () => {
	const politics = { 1000: ["us-politics"], 1001: ["politics"] };
	const all = await openPage(stories(3), { tags: politics, settings: hide("politics") });
	assert.deepEqual(all.hiddenStories(), ["1000", "1001"]);
	const us = await openPage(stories(3), { tags: politics, settings: hide("us-politics") });
	assert.deepEqual(us.hiddenStories(), ["1000"]);
});

test("can reveal the hidden stories", async () => {
	const page = await openPage(stories(3), { tags, settings: hide("ai") });
	const [link] = page.all(".hn-hidden-count a");
	page.click(link);
	assert.ok(page.document.body.classList.contains("hn-reveal"));
	assert.equal(link.textContent, "Hide again");
	page.click(link);
	assert.ok(!page.document.body.classList.contains("hn-reveal"));
});

test("the line is hidden while nothing is", async () => {
	const page = await openPage(stories(3), { tags, settings: hide("gaming") });
	assert.equal(page.all(".hn-hidden-count")[0].hidden, true);
});

test("hides known stories before the server answers", async () => {
	const { storage } = await openPage(stories(3), { tags, settings: hide("ai") });
	const respond = () => new Promise(() => {});
	const page = await openPage(stories(3), { storage, settings: hide("crypto"), respond });
	assert.deepEqual(page.hiddenStories(), ["1002"]);
});

test("hides stories that have topics but no summary", async () => {
	const respond = (ids) => ({
		items: Object.fromEntries(ids.map((id) => [id, { status: "unavailable", tags: ["ai"] }])),
	});
	const page = await openPage(stories(2), { settings: hide("ai"), respond });
	assert.equal(page.hiddenStories().length, 2);
});

test("works with summaries off, and only on the front page and its later pages", async () => {
	const settings = { ...hide("ai"), tldrs: false };
	const open = (location) => openPage(stories(3), { tags, settings, ...location });
	const second = await open({ path: "/news", search: "?p=2" });
	assert.deepEqual(second.hiddenStories(), ["1000"]);
	assert.equal(second.all(".hn-tldr").length, 0);
	const newest = await open({ path: "/newest" });
	assert.deepEqual(newest.hiddenStories(), []);
	assert.equal(newest.requests.length, 0);
});

test("keeps the topics of the newest 300 stories", async () => {
	const old = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [i + 1, ["ai"]]));
	const page = await openPage(stories(3), {
		tags,
		settings: hide("ai"),
		storage: { storyTopics: old },
	});
	const ids = Object.keys(page.storage.storyTopics);
	assert.equal(ids.length, 300);
	assert.deepEqual([ids[0], ids.at(-1)], ["4", "1002"]);
});

test("works with a server that doesn't send topics", async () => {
	const respond = (ids) => ({
		items: Object.fromEntries(ids.map((id) => [id, { status: "ready", tldr: "Text" }])),
	});
	const page = await openPage(stories(2), { settings: hide("ai"), respond });
	assert.deepEqual(page.hiddenStories(), []);
	assert.equal(page.all(".hn-tldr").length, 2);
});
