import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import { TAG_NAMES } from "../backend/src/tags.ts";
import { openPage, stories } from "./page.js";

const tags = { 1000: ["ai", "business"], 1001: ["space"], 1002: ["crypto"] };
const hide = (...hiddenTopics) => ({ hiddenTopics });
const chips = (page) => page.all(".hn-hide-tags button").map((chip) => chip.textContent);

test("the extension offers exactly the tags the backend uses", () => {
	const code = readFileSync(new URL("../extension/settings.js", import.meta.url), "utf8");
	const topics = vm.runInNewContext(`${code}; Object.keys(TOPICS)`);
	assert.deepEqual([...topics], TAG_NAMES);
});

test("hides nothing by default", async () => {
	const page = await openPage(stories(3), { tags });
	assert.deepEqual(page.hiddenStories(), []);
	assert.deepEqual(chips(page), []);
	assert.equal(page.all(".hn-hidden-count")[0].hidden, true);
	assert.equal(page.all(".hn-hide-tags option").length, TAG_NAMES.length);
});

test("adding and removing a tag applies at once and is remembered", async () => {
	const settings = {};
	const page = await openPage(stories(3), { tags, settings });
	assert.equal(page.type("business"), "", "the input is cleared");
	page.type("Crypto");
	assert.deepEqual(page.hiddenStories(), ["1000", "1002"]);
	assert.equal(page.all("tr.hn-hidden").length, 6, "all rows of a story are hidden");
	assert.deepEqual(chips(page), ["Business ×", "Crypto ×"]);
	assert.equal(page.all(".hn-hidden-count")[0].textContent, "2 stories hidden");

	const reloaded = await openPage(stories(3), { tags, settings });
	assert.deepEqual(reloaded.hiddenStories(), ["1000", "1002"]);
	reloaded.click(reloaded.all(".hn-hide-tags button")[0]);
	assert.deepEqual(reloaded.hiddenStories(), ["1002"]);
	assert.deepEqual(settings.hiddenTopics, ["crypto"]);
});

test("the input completes names on Enter and ignores unknown or repeated tags", async () => {
	const page = await openPage(stories(3), { tags });
	assert.equal(page.type("cry"), "cry");
	assert.deepEqual(chips(page), []);
	page.type("cry", "Enter");
	assert.deepEqual(chips(page), ["Crypto ×"]);
	page.type("crypto", "Enter");
	page.type("nonsense", "Enter");
	page.type("", "Enter");
	assert.deepEqual(chips(page), ["Crypto ×"]);
	page.type("", "Backspace");
	assert.deepEqual(chips(page), []);
	assert.deepEqual(page.hiddenStories(), []);
});

test("follows changes made in another tab", async () => {
	const page = await openPage(stories(3), { tags });
	page.changeSettings({ hiddenTopics: { newValue: ["space"] } });
	assert.deepEqual(page.hiddenStories(), ["1001"]);
	assert.deepEqual(chips(page), ["Space ×"]);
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
	const [link] = page.all(".hn-hide-tags a");
	page.click(link);
	assert.ok(page.document.body.classList.contains("hn-reveal"));
	assert.equal(link.textContent, "Hide again");
	page.click(link);
	assert.ok(!page.document.body.classList.contains("hn-reveal"));
});

test("hides known stories before the server answers", async () => {
	const { storage } = await openPage(stories(3), { tags });
	const respond = () => new Promise(() => {});
	const page = await openPage(stories(3), { storage, settings: hide("crypto"), respond });
	assert.deepEqual(page.hiddenStories(), ["1002"]);
});

test("hides stories that have tags but no summary", async () => {
	const respond = (ids) => ({
		items: Object.fromEntries(ids.map((id) => [id, { status: "unavailable", tags: ["ai"] }])),
	});
	const page = await openPage(stories(2), { settings: hide("ai"), respond });
	assert.equal(page.hiddenStories().length, 2);
});

test("with summaries off, loads tags only once there is something to hide", async () => {
	const page = await openPage(stories(3), { tags, settings: { tldrs: false } });
	assert.equal(page.requests.length, 0);
	page.type("AI");
	await page.advance(0);
	page.type("Space");
	await page.advance(0);
	assert.equal(page.requests.length, 1);
	assert.deepEqual(page.hiddenStories(), ["1000", "1001"]);
	assert.equal(page.all(".hn-tldr").length, 0);
});

test("applies to the front page and its later pages only", async () => {
	const settings = hide("ai");
	const second = await openPage(stories(3), { tags, settings, path: "/news", search: "?p=2" });
	assert.deepEqual(second.hiddenStories(), ["1000"]);
	const newest = await openPage(stories(3), { tags, settings, path: "/newest" });
	assert.deepEqual(newest.hiddenStories(), []);
	assert.equal(newest.all(".hn-hide-tags").length, 0);
});

test("keeps the tags of the newest 300 stories", async () => {
	const old = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [i + 1, ["ai"]]));
	const page = await openPage(stories(3), { tags, storage: { storyTopics: old } });
	const ids = Object.keys(page.storage.storyTopics);
	assert.equal(ids.length, 300);
	assert.deepEqual([ids[0], ids.at(-1)], ["4", "1002"]);
});

test("works with a server that doesn't send tags", async () => {
	const respond = (ids) => ({
		items: Object.fromEntries(ids.map((id) => [id, { status: "ready", tldr: "Text" }])),
	});
	const page = await openPage(stories(2), { settings: hide("ai"), respond });
	assert.deepEqual(page.hiddenStories(), []);
	assert.equal(page.all(".hn-tldr").length, 2);
});
