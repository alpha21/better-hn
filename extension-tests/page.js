// Runs the extension's content scripts on a made-up Hacker News page, with a
// fake clock and fake Chrome APIs.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { parseHTML } from "linkedom";

const EXTENSION = new URL("../extension/", import.meta.url);
const read = (file) => readFileSync(new URL(file, EXTENSION), "utf8");
const scripts = JSON.parse(read("manifest.json")).content_scripts.flatMap(({ js }) => js);

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
export const START = Date.parse("2026-01-10T12:00:00Z");

function storyHtml({ id, points = 100, comments = 10, submitted = START - 48 * HOUR }, options) {
	const age = new Date(submitted).toISOString().slice(0, 19);
	const label = comments === 0 ? "discuss" : `${comments}&nbsp;comment${comments === 1 ? "" : "s"}`;
	let commentsLink = `<a href="item?id=${id}">${label}</a>`;
	if (options.wrapComments) commentsLink = `<span><b>${commentsLink}</b></span>`;
	const actions = options.loggedIn ? '<a href="flag">flag</a> | <a href="hide">hide</a> | ' : "";
	return `<tr class="athing submission" id="${id}">
		<td><span class="rank">1.</span></td>
		<td class="title"><span class="titleline"><a href="https://example.com/${id}">Story ${id}</a></span></td>
	</tr>
	<tr><td class="subtext"><span class="subline">
		<span class="score" id="score_${id}">${points} points</span> by <a href="user?id=x">x</a>
		<span class="age" title="${age} 0"><a href="item?id=${id}">some time ago</a></span>
		<span id="unv_${id}"></span> | ${actions}${commentsLink}
	</span></td></tr>
	<tr class="spacer"><td></td></tr>`;
}

export const stories = (count, overrides = {}) =>
	Array.from({ length: count }, (_, i) => ({ id: String(1000 + i), ...overrides }));

/** Lets pending promises settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 1));

export async function openPage(list, options = {}) {
	const { path = "/", search = "", storage = {}, settings = {}, respond } = options;
	let now = options.now ?? START;
	let hidden = options.hidden ?? false;
	const requests = [];
	const { document, Event } = parseHTML(`<html><body>
		<span class="pagetop"><b>Hacker News</b> <a href="newest">new</a></span>
		<table>${list.map((story) => storyHtml(story, options)).join("")}</table>
		<span class="yclinks">Guidelines</span></body></html>`);

	const siteData = options.siteData ?? {};
	let onStorage;
	let onVisibilityChange;
	let onSettingsChanged;
	Object.defineProperty(document, "hidden", { get: () => hidden });
	document.addEventListener = (_type, listener) => (onVisibilityChange = listener);
	document.removeEventListener = () => (onVisibilityChange = undefined);

	const timers = [];
	class FakeDate extends Date {
		constructor(...args) {
			super(...(args.length > 0 ? args : [now]));
		}
		static now() {
			return now;
		}
	}
	const local = {
		async get(keys) {
			const found = [keys].flat().filter((key) => key in storage);
			return structuredClone(Object.fromEntries(found.map((key) => [key, storage[key]])));
		},
		async set(values) {
			Object.assign(storage, structuredClone(values));
		},
	};
	const ready = (ids) => ({
		items: Object.fromEntries(ids.map((id) => [id, { status: "ready", tldr: `About ${id}`, tags: options.tags?.[id] ?? [] }])),
	});
	const context = vm.createContext({
		document,
		URLSearchParams,
		addEventListener: (_type, listener) => (onStorage = listener),
		localStorage: {
			getItem: (key) => siteData[key] ?? null,
			setItem: (key, value) => (siteData[key] = value),
		},
		Date: FakeDate,
		location: { pathname: path, search },
		console: { warn() {} },
		setTimeout: (run, delay) => timers.push({ run, at: now + delay }),
		chrome: {
			runtime: {
				async sendMessage({ ids }) {
					requests.push([...ids]);
					return (respond ?? ready)(ids, requests.length);
				},
			},
			storage: {
				local,
				sync: {
					get: async (defaults) => ({ ...defaults, ...settings }),
					async set(values) {
						Object.assign(settings, structuredClone(values));
					},
					onChanged: { addListener: (listener) => (onSettingsChanged = listener) },
				},
			},
		},
	});
	for (const script of scripts) vm.runInContext(read(script), context, { filename: script });

	const all = (selector) => [...document.querySelectorAll(selector)];
	const page = {
		document,
		storage,
		siteData,
		requests,
		all,
		/** Moves the clock forward, running timers on the way. */
		async advance(ms) {
			const end = now + ms;
			await settle();
			for (;;) {
				timers.sort((a, b) => a.at - b.at);
				if (timers.length === 0 || timers[0].at > end) break;
				const timer = timers.shift();
				now = Math.max(now, timer.at);
				timer.run();
				await settle();
			}
			now = end;
		},
		async show() {
			hidden = false;
			onVisibilityChange?.();
			await settle();
		},
		click: (element) => element.dispatchEvent(new Event("click", { cancelable: true })),
		/** Types into the footer's tag input, then presses a key if given. */
		type(text, key) {
			const [input] = all(".hn-hide-tags input");
			input.value = text;
			input.dispatchEvent(new Event("input"));
			if (key) input.dispatchEvent(Object.assign(new Event("keydown", { cancelable: true }), { key }));
			return input.value;
		},
		/** Tells the page that another tab changed the site data. */
		notifyStorage: () => onStorage(),
		changeSettings: (changes) => onSettingsChanged(changes),
		clickSince: (label) =>
			page.click(all(".hn-since a").find((link) => link.textContent === label)),
		highlightedRanks: () => all(".hn-new-rank").map((rank) => rank.closest("tr").id),
		hiddenStories: () => all("tr.athing.hn-hidden").map((row) => row.id),
		openTldrs: () => all(".hn-tldr").filter((panel) => !panel.hidden).length,
		/** Maps comment counts to highlight strength. */
		commentHighlights: () =>
			Object.fromEntries(
				all(".hn-comments").map((link) => [
					Number.parseInt(link.textContent, 10),
					Number(/--hn-heat:\s*([\d.]+)/.exec(link.getAttribute("style"))[1]),
				]),
			),
	};
	await page.advance(0);
	return page;
}
