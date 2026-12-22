import assert from "node:assert/strict";
import { test } from "node:test";
import { DAY, openPage, START } from "./page.js";

const withComments = (...counts) =>
	counts.map((comments, i) => ({ id: String(1000 + i), comments }));
const week = (...counts) => ({
	dailyMaxComments: Object.fromEntries(
		counts.map((count, i) => [`2026-01-0${i + 3}`, count]),
	),
});

test("uses three strengths, up to 50%", async () => {
	const page = await openPage(withComments(1000, 700, 699, 350, 349, 150, 149, 1, 0));
	assert.deepEqual(page.commentHighlights(), {
		1000: 0.5, 700: 0.5, 699: 0.33, 350: 0.33, 349: 0.17, 150: 0.17,
	});
});

test("stays calm on a slow day", async () => {
	const storage = week(900, 1100, 800, 1000, 700, 950);
	const page = await openPage(withComments(60, 20), { storage });
	assert.deepEqual(page.commentHighlights(), {});
});

test("one huge thread doesn't skew the following days", async () => {
	const storage = week(900, 1100, 800, 1000, 700, 9000);
	const page = await openPage(withComments(1000, 200), { storage });
	assert.deepEqual(page.commentHighlights(), { 1000: 0.5, 200: 0.17 });
});

test("keeps each day's maximum for 7 days", async () => {
	const storage = week(1, 2, 3, 4, 5, 6, 7);
	await openPage(withComments(500), { storage });
	await openPage(withComments(50), { storage });
	assert.equal(storage.dailyMaxComments["2026-01-10"], 500);
	await openPage(withComments(80), { storage, now: START + DAY });
	assert.equal(Object.keys(storage.dailyMaxComments).length, 7);
	assert.equal(storage.dailyMaxComments["2026-01-11"], 80);
});

test("other pages use the scale but don't change it", async () => {
	const storage = week(1000);
	const page = await openPage(withComments(5000, 200), { storage, path: "/newest" });
	assert.deepEqual(page.commentHighlights(), { 5000: 0.5, 200: 0.17 });
	assert.deepEqual(storage, week(1000));
});
