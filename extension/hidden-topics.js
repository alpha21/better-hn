// Hides front page stories about topics picked in the settings.
const MAX_SAVED_STORIES = 300;

/** Unlike isFrontPage, this includes the pages behind "More". */
function isNewsList() {
	return ["/", "/news"].includes(location.pathname);
}

/** The footer line that says how many stories are hidden and can reveal them. */
function createHiddenLine() {
	const line = document.createElement("div");
	line.className = "hn-footer-line hn-hidden-count";
	const text = document.createElement("span");
	const link = document.createElement("a");
	link.href = "#";
	link.setAttribute("role", "button");
	let count = 0;

	function render() {
		const revealed = document.body.classList.contains("hn-reveal");
		const stories = count === 1 ? "1 story" : `${count} stories`;
		text.textContent = `${stories} hidden by topic`;
		link.textContent = revealed ? "Hide again" : "Show";
		line.hidden = count === 0;
	}
	link.addEventListener("click", (event) => {
		event.preventDefault();
		document.body.classList.toggle("hn-reveal");
		render();
	});
	line.append(text, " ", link);
	document.querySelector(".hn-since, .hn-show-all, .yclinks")?.before(line);
	return (newCount) => {
		count = newCount;
		render();
	};
}

/**
 * Returns a function that takes the topics of stories, by ID, and hides those
 * that match. Topics are saved, so on later page loads known stories are hidden
 * right away instead of disappearing once the server has answered.
 */
async function createTopicFilter(hiddenTopics) {
	const { storyTopics: saved = {} } = await chrome.storage.local.get("storyTopics");
	const showCount = createHiddenLine();
	const hidden = new Set();

	function hide(topicsById) {
		for (const [id, topics] of Object.entries(topicsById)) {
			const row = document.getElementById(id);
			if (!row) continue;
			const matches = topics.some(
				(topic) =>
					hiddenTopics.includes(topic) ||
					// These stories aren't tagged as politics as well.
					(topic === "us-politics" && hiddenTopics.includes("politics")),
			);
			if (matches) hidden.add(id);
			else hidden.delete(id);
			// A story is its title row, its points row and a spacer.
			const details = row.nextElementSibling;
			const spacer = details?.nextElementSibling;
			row.classList.toggle("hn-hidden", matches);
			details?.classList.toggle("hn-hidden", matches);
			if (spacer?.classList.contains("spacer")) spacer.classList.toggle("hn-hidden", matches);
		}
		showCount(hidden.size);
	}

	hide(saved);
	return async (topicsById) => {
		hide(topicsById);
		Object.assign(saved, topicsById);
		// Numeric keys are in ascending order, so this keeps the newest stories.
		const newest = Object.entries(saved).slice(-MAX_SAVED_STORIES);
		await chrome.storage.local.set({ storyTopics: Object.fromEntries(newest) });
	};
}
