import assert from "node:assert/strict";
import { test } from "node:test";
import { DAY, HOUR, MINUTE, openPage, START, stories } from "./page.js";

const [a, b, c] = stories(3);

test("highlights nothing on the first visit", async () => {
	assert.deepEqual((await openPage([a, b])).highlightedRanks(), []);
});

test("highlights what's new since the last visit by default", async () => {
	const { storage } = await openPage([a]);
	const page = await openPage([a, b], { storage, now: START + HOUR });
	assert.deepEqual(page.highlightedRanks(), [b.id]);
	const active = page.all('.hn-since a[aria-pressed="true"]').map((link) => link.textContent);
	assert.deepEqual(active, ["your last visit"]);
	await page.advance(HOUR);
	assert.deepEqual(page.highlightedRanks(), [b.id], "stays while the page is open");
	page.clickSince("your last visit");
	assert.deepEqual(page.highlightedRanks(), [], "clicking it turns the highlight off");
	page.clickSince("your last visit");
	assert.deepEqual(page.highlightedRanks(), [b.id]);
});

test("doesn't treat a returning story as new", async () => {
	const { storage } = await openPage([a, b]);
	await openPage([a], { storage, now: START + HOUR });
	const page = await openPage([a, b], { storage, now: START + 2 * HOUR });
	assert.deepEqual(page.highlightedRanks(), []);
});

test("starts counting when the tab becomes visible", async () => {
	const { storage } = await openPage([a]);
	const page = await openPage([a, b], { storage, hidden: true, now: START + HOUR });
	await page.advance(HOUR);
	assert.ok(!(b.id in storage.frontPageFirstSeen));
	await page.show();
	assert.deepEqual(page.highlightedRanks(), [b.id]);
});

test("only runs on the front page", async () => {
	for (const location of [{ path: "/newest" }, { path: "/news", search: "?p=2" }]) {
		const page = await openPage([a], location);
		assert.equal(page.all(".hn-since").length, 0);
		assert.ok(!("frontPageFirstSeen" in page.storage));
	}
	assert.equal((await openPage([a], { path: "/news" })).all(".hn-since").length, 1);
});

test("forgets stories after 30 days, unless they're on the page", async () => {
	const { storage } = await openPage([a, b]);
	storage.frontPageFirstSeen[b.id] = START;
	await openPage([a], { storage, now: START + 31 * DAY });
	assert.deepEqual(Object.keys(storage.frontPageFirstSeen), [a.id]);
});

test("time options go by submission time only", async () => {
	const list = [
		{ id: "1", submitted: START - 30 * MINUTE },
		{ id: "2", submitted: START - 5 * HOUR },
		{ id: "3", submitted: START - 20 * HOUR },
		{ id: "4", submitted: START - 30 * HOUR },
	];
	// Every story is new to this browser, which must not matter here.
	const page = await openPage(list, { storage: { frontPageFirstSeen: {} } });
	page.clickSince("1 hour ago");
	assert.deepEqual(page.highlightedRanks(), ["1"]);
	page.clickSince("6 hours ago");
	assert.deepEqual(page.highlightedRanks(), ["1", "2"]);
	page.clickSince("a day ago");
	assert.deepEqual(page.highlightedRanks(), ["1", "2", "3"]);
	page.clickSince("a day ago");
	assert.deepEqual(page.highlightedRanks(), [], "clicking again turns it off");
});

test("last visit covers reloads less than 30 minutes apart", async () => {
	const { storage } = await openPage([a]);
	const lastVisit = async (list, now) => {
		const page = await openPage(list, { storage, now });
		return page.highlightedRanks();
	};
	assert.deepEqual(await lastVisit([a, b], START + HOUR), [b.id]);
	assert.deepEqual(await lastVisit([a, b], START + HOUR + 20 * MINUTE), [b.id]);
	assert.deepEqual(await lastVisit([a, b], START + HOUR + 40 * MINUTE), [b.id]);
	assert.deepEqual(await lastVisit([a, b, c], START + 2 * HOUR + 11 * MINUTE), [c.id]);
});
