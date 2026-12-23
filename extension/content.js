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

/** Returns the footer line with the "Show…" and theme links, adding it if needed. */
function getShowLine() {
	const existing = document.querySelector(".hn-show-all");
	if (existing) return existing;
	const line = document.createElement("div");
	line.className = "hn-footer-line hn-show-all";
	line.append(themeLink);
	document.querySelector(".yclinks")?.before(line);
	return line;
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
	getShowLine().prepend(showAllLink); // Before the link for tags.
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

	let comments = findCommentsLink(subline);
	// Another extension may have wrapped it, so insert before the wrapper.
	while (comments && comments.parentElement !== subline) comments = comments.parentElement;
	if (comments) comments.before(link, " | ");
	else subline.append(" | ", link);
	subline.after(panel);

	tldrs.push({ panel, link });
	if (tldrs.length === 2) addShowAllLink();
	updateShowAllLink();
}

/** Loads summaries and topics, polling until every story has a result. */
async function loadBatch(stories, { showTldrs, hideByTag }) {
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
		const topics = {};
		for (const [id, item] of Object.entries(response.items)) {
			if (item.status === "pending" || !stories.has(id)) continue;
			// Stories without a summary get no link, but can still have topics.
			if (showTldrs && item.status === "ready") addTldr(id, stories.get(id), item.tldr);
			if (item.tags?.length > 0) {
				topics[id] = item.tags;
				addTags(id, item.tags);
			}
			stories.delete(id);
		}
		await hideByTag?.(topics);
		if (stories.size === 0) return;
	}
}

async function loadStories() {
	const { tldrs: showTldrs, hiddenTopics } = await loadSettings();
	let hideByTag = null;
	let started = false;

	function start() {
		if (started) return;
		started = true;
		const entries = [...findStories()];
		for (let i = 0; i < entries.length; i += BATCH_SIZE) {
			loadBatch(new Map(entries.slice(i, i + BATCH_SIZE)), { showTldrs, hideByTag });
		}
	}

	// With summaries off, tags are only needed once there is something to hide.
	if (isNewsList()) hideByTag = await createTagFilter(hiddenTopics, start);
	if (showTldrs || (hideByTag && hiddenTopics.length > 0)) start();
}

getShowLine(); // For the theme link, which is on every page with a footer.
loadStories();
