// Highlights comments links: the more comments, the stronger the orange.
// Shares of a typical day's busiest thread at which the highlight gets stronger.
// Threads below the first one have no highlight.
const THRESHOLDS = [0.15, 0.35, 0.7];
const MAX_OPACITY = 0.5; // Keeps the text readable.
const DAYS_TO_COMPARE = 7;

/** The comments link is the last one, right after "hide" when logged in. */
function findCommentsLink(subline) {
	return [...subline.querySelectorAll('a[href^="item?id="]')].at(-1);
}

function median(numbers) {
	const sorted = numbers.toSorted((a, b) => a - b);
	const middle = sorted.length / 2;
	return (sorted[Math.floor(middle)] + sorted[Math.ceil(middle) - 1]) / 2;
}

/**
 * Returns how many comments the busiest front page story typically has, based
 * on the last days this browser visited. Comparing with a single page would
 * give a small thread the strongest highlight on a slow day.
 */
async function typicalMaximum(pageMax) {
	const { dailyMaxComments: saved = {} } = await chrome.storage.local.get("dailyMaxComments");
	if (isFrontPage()) {
		const today = new Date().toISOString().slice(0, 10);
		saved[today] = Math.max(saved[today] ?? 0, pageMax);
	}
	const days = Object.entries(saved).toSorted().slice(-DAYS_TO_COMPARE);
	if (days.length === 0) return pageMax;
	if (isFrontPage()) {
		await chrome.storage.local.set({ dailyMaxComments: Object.fromEntries(days) });
	}
	return median(days.map(([, max]) => max));
}

async function highlightComments() {
	const links = [];
	for (const subline of document.querySelectorAll(".subline")) {
		const link = findCommentsLink(subline);
		// Stories without comments say "discuss" instead.
		const count = /^(\d+)\s+comments?$/.exec(link?.textContent.trim() ?? "")?.[1];
		if (count) links.push({ link, count: Number(count) });
	}
	if (links.length === 0) return;

	const max = await typicalMaximum(Math.max(...links.map(({ count }) => count)));
	for (const { link, count } of links) {
		const level = THRESHOLDS.filter((share) => count / max >= share).length;
		if (level === 0) continue;
		link.classList.add("hn-comments");
		link.style.setProperty("--hn-heat", ((level / THRESHOLDS.length) * MAX_OPACITY).toFixed(2));
	}
}

runIfEnabled("comments", highlightComments);
