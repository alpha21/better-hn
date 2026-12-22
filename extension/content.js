const MIN_POINTS = 5; // Also enforced by the backend.
const BATCH_SIZE = 30;
// Saved summaries come back immediately; new ones usually take a few seconds.
const POLL_DELAYS_MS = [0, 2000, 2000, 3000, 5000, 10000, 20000, 30000];

/** Maps story IDs to the line that holds their points and comments link. */
function findStories() {
	const stories = new Map();
	for (const row of document.querySelectorAll("tr.athing.submission")) {
		const score = document.getElementById(`score_${row.id}`);
		const subline = score?.closest(".subline");
		if (subline && Number.parseInt(score.textContent, 10) >= MIN_POINTS) {
			stories.set(row.id, subline);
		}
	}
	return stories;
}

const tldrs = [];
const showAllLink = document.createElement("a");
let showAll = false;

function setOpen({ panel, link }, open) {
	panel.hidden = !open;
	link.setAttribute("aria-expanded", String(open));
}

function updateShowAllLink() {
	const anyClosed = tldrs.some(({ panel }) => panel.hidden);
	showAllLink.textContent = anyClosed ? "Show all tldrs" : "Hide all tldrs";
}

/** Adds a link to HN's footer that opens or closes every summary. */
function addShowAllLink() {
	showAllLink.href = "#";
	showAllLink.setAttribute("role", "button");
	showAllLink.addEventListener("click", (event) => {
		event.preventDefault();
		// Also applies to summaries that are still being written.
		showAll = tldrs.some(({ panel }) => panel.hidden);
		for (const tldr of tldrs) setOpen(tldr, showAll);
		updateShowAllLink();
	});
	const line = document.createElement("div");
	line.className = "hn-footer-line hn-show-all";
	line.append(showAllLink);
	document.querySelector(".yclinks")?.before(line);
}

function addTldr(id, subline, tldr) {
	const panel = document.createElement("div");
	panel.className = "hn-tldr";
	panel.id = `tldr_${id}`;
	panel.textContent = tldr; // Never HTML: this text derives from arbitrary pages.

	const link = document.createElement("a");
	link.href = "#";
	link.textContent = "tldr";
	link.setAttribute("role", "button");
	link.setAttribute("aria-controls", panel.id);
	link.addEventListener("click", (event) => {
		event.preventDefault();
		setOpen({ panel, link }, panel.hidden);
		updateShowAllLink();
	});
	setOpen({ panel, link }, showAll);

	// The comments link is the last one, right after "hide" when logged in.
	let comments = [...subline.querySelectorAll('a[href^="item?id="]')].at(-1);
	// Another extension may have wrapped it, so insert before the wrapper.
	while (comments && comments.parentElement !== subline) comments = comments.parentElement;
	if (comments) comments.before(link, " | ");
	else subline.append(" | ", link);
	subline.after(panel);

	tldrs.push({ panel, link });
	if (tldrs.length === 2) addShowAllLink();
	updateShowAllLink();
}

/** Adds a link to each story once its summary is ready, and to no others. */
async function loadBatch(stories) {
	for (const delay of POLL_DELAYS_MS) {
		await new Promise((resolve) => setTimeout(resolve, delay));
		const response = await chrome.runtime.sendMessage({
			type: "tldrs",
			ids: [...stories.keys()],
		});
		if (!response?.items) {
			console.warn("Better HN:", response?.error);
			continue;
		}
		for (const [id, item] of Object.entries(response.items)) {
			if (item.status === "pending" || !stories.has(id)) continue;
			if (item.status === "ready") addTldr(id, stories.get(id), item.tldr);
			stories.delete(id);
		}
		if (stories.size === 0) return;
	}
}

const entries = [...findStories()];
for (let i = 0; i < entries.length; i += BATCH_SIZE) {
	loadBatch(new Map(entries.slice(i, i + BATCH_SIZE)));
}
