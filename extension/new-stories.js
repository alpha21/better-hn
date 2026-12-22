// Highlights the rank of stories that are new to the front page: for a few
// minutes by default, or since a point in time picked in the footer.
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const HIGHLIGHT_MS = 5 * MINUTE;
const FORGET_AFTER_MS = 30 * 24 * HOUR;
// Loading the front page again within this time continues the same visit.
const VISIT_GAP_MS = 30 * MINUTE;

function isFrontPage() {
	const page = new URLSearchParams(location.search).get("p") ?? "1";
	return ["/", "/news"].includes(location.pathname) && page === "1";
}

/** Resolves once the tab is visible, so background tabs don't count as seen. */
function whenVisible() {
	return new Promise((resolve) => {
		if (!document.hidden) return resolve();
		document.addEventListener("visibilitychange", function listener() {
			if (document.hidden) return;
			document.removeEventListener("visibilitychange", listener);
			resolve();
		});
	});
}

/** Updates what this browser has seen and returns it for the current stories. */
async function recordVisit(rows, now) {
	const { frontPageFirstSeen: saved, frontPageVisit: visit } =
		await chrome.storage.local.get(["frontPageFirstSeen", "frontPageVisit"]);
	const onPage = new Set(rows.map((row) => row.id));
	const firstSeen = Object.fromEntries(
		Object.entries(saved ?? {}).filter(
			([id, time]) => onPage.has(id) || now - time < FORGET_AFTER_MS,
		),
	);
	for (const row of rows) {
		// On the first run every story is unknown, so none of them stands out.
		firstSeen[row.id] ??= saved ? now : 0;
	}
	const continues = visit && now - visit.lastLoad < VISIT_GAP_MS;
	const visitStart = continues ? visit.start : now;
	await chrome.storage.local.set({
		frontPageFirstSeen: firstSeen,
		frontPageVisit: { start: visitStart, lastLoad: now },
	});
	return { firstSeen, visitStart };
}

/** When the story was submitted, in ms. HN gives it in UTC without a zone. */
function submittedAt(row) {
	const age = row.nextElementSibling?.querySelector(".age")?.title ?? "";
	return Date.parse(`${age.split(" ")[0]}Z`) || 0;
}

async function highlightNewStories() {
	await whenVisible();
	const rows = [...document.querySelectorAll("tr.athing.submission")];
	const { firstSeen, visitStart } = await recordVisit(rows, Date.now());

	const seenSince = (time) => rows.filter((row) => firstSeen[row.id] >= time);
	// A story submitted after a point in time is new since then, even if this
	// browser wasn't keeping track yet.
	const newSince = (time) =>
		rows.filter((row) => Math.max(firstSeen[row.id], submittedAt(row)) >= time);
	const options = [
		["your last visit", () => seenSince(visitStart)],
		["1 hour ago", () => newSince(Date.now() - HOUR)],
		["6 hours ago", () => newSince(Date.now() - 6 * HOUR)],
		["a day ago", () => newSince(Date.now() - 24 * HOUR)],
	];
	const recent = () => rows.filter((row) => Date.now() - firstSeen[row.id] < HIGHLIGHT_MS);
	let selected = null;
	const links = [];

	function render() {
		const highlighted = new Set((selected ?? recent)());
		for (const row of rows) {
			row.querySelector(".rank")?.classList.toggle("hn-new-rank", highlighted.has(row));
		}
		for (const { link, find } of links) {
			link.setAttribute("aria-pressed", String(find === selected));
		}
	}

	const line = document.createElement("div");
	line.className = "hn-footer-line hn-since";
	line.append("Highlight what's new since:");
	for (const [label, find] of options) {
		const link = document.createElement("a");
		link.href = "#";
		link.setAttribute("role", "button");
		link.textContent = label;
		link.addEventListener("click", (event) => {
			event.preventDefault();
			// Clicking the active option goes back to the default.
			selected = selected === find ? null : find;
			render();
		});
		links.push({ link, find });
		line.append(" ", link);
	}
	// Stays above the "Show all tldrs" line, whichever is added first.
	document.querySelector(".hn-show-all, .yclinks")?.before(line);

	render();
	for (const row of recent()) {
		setTimeout(render, firstSeen[row.id] + HIGHLIGHT_MS - Date.now());
	}
}

if (isFrontPage()) highlightNewStories();
