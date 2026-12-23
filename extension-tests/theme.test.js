import assert from "node:assert/strict";
import { test } from "node:test";
import { openPage, stories } from "./page.js";

const isDark = (page) => page.document.documentElement.classList.contains("hn-dark");
const toggle = (page) => page.all(".hn-show-all a").at(-1);

test("is light until dark mode is turned on, and remembers the choice", async () => {
	const page = await openPage(stories(3));
	assert.equal(isDark(page), false);
	assert.equal(toggle(page).textContent, "Dark mode");
	page.click(toggle(page));
	assert.equal(isDark(page), true);
	assert.equal(toggle(page).textContent, "Light mode");

	const reloaded = await openPage(stories(3), { siteData: page.siteData });
	assert.equal(isDark(reloaded), true);
	reloaded.click(toggle(reloaded));
	assert.equal(isDark(reloaded), false);
	assert.equal(isDark(await openPage([], { siteData: page.siteData })), false);
});

test("has a toggle on pages without stories", async () => {
	const page = await openPage([], { path: "/item" });
	assert.deepEqual(page.all(".hn-show-all a").map((link) => link.textContent), ["Dark mode"]);
});

test("follows other tabs", async () => {
	const page = await openPage(stories(1));
	page.siteData["better-hn-theme"] = "dark";
	page.notifyStorage();
	assert.equal(isDark(page), true);
	assert.equal(toggle(page).textContent, "Light mode");
});

test("leaves static pages alone", async () => {
	const siteData = { "better-hn-theme": "dark" };
	assert.equal(isDark(await openPage([], { path: "/newsguidelines.html", siteData })), false);
});
