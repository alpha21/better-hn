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

function addTldr(id, subline, tldr) {
	const panel = document.createElement("div");
	panel.className = "hn-tldr";
	panel.id = `tldr_${id}`;
	panel.hidden = true;
	panel.textContent = tldr; // Never HTML: this text derives from arbitrary pages.

	const link = document.createElement("a");
	link.href = "#";
	link.textContent = "tldr";
	link.setAttribute("role", "button");
	link.setAttribute("aria-controls", panel.id);
	link.setAttribute("aria-expanded", "false");
	link.addEventListener("click", (event) => {
		event.preventDefault();
		panel.hidden = !panel.hidden;
		link.setAttribute("aria-expanded", String(!panel.hidden));
	});

	// The comments link is the last one, right after "hide" when logged in.
	let comments = [...subline.querySelectorAll('a[href^="item?id="]')].at(-1);
	// Another extension may have wrapped it, so insert before the wrapper.
	while (comments && comments.parentElement !== subline) comments = comments.parentElement;
	if (comments) comments.before(link, " | ");
	else subline.append(" | ", link);
	subline.after(panel);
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
