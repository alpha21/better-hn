// Hides front page stories that have any of the tags picked in the footer.
const MAX_SAVED_STORIES = 300;

/** Unlike isFrontPage, this includes the pages behind "More". */
function isNewsList() {
	return ["/", "/news"].includes(location.pathname);
}

/** Finds the tag someone typed. A partial name counts if `partial` is set. */
function findTag(text, options, partial) {
	const typed = text.trim().toLowerCase();
	if (typed === "") return undefined;
	const matches = (name) => (partial ? name.startsWith(typed) : name === typed);
	return options.find((tag) => matches(TOPICS[tag].toLowerCase()));
}

/**
 * Adds the footer line for picking tags. Returns a function that takes the tags
 * of stories, by ID, and hides those that match. Tags are saved, so on later
 * page loads known stories are hidden before the server has answered.
 */
async function createTagFilter(initialTags, onTagAdded) {
	const { storyTopics: storyTags = {} } = await chrome.storage.local.get("storyTopics");
	let hiddenTags = initialTags;

	const line = document.createElement("div");
	line.className = "hn-footer-line hn-hide-tags";
	const chips = document.createElement("span");
	const input = document.createElement("input");
	input.placeholder = "add a tag";
	input.autocomplete = "off";
	input.setAttribute("aria-label", "Hide stories with this tag");
	const suggestions = document.createElement("datalist");
	suggestions.id = "hn-tag-suggestions";
	input.setAttribute("list", suggestions.id);
	const count = document.createElement("span");
	count.className = "hn-hidden-count";
	const reveal = document.createElement("a");
	reveal.href = "#";
	reveal.setAttribute("role", "button");
	line.append("Hide stories with these tags: ", chips, input, suggestions, count, reveal);
	document.querySelector(".hn-since, .hn-show-all, .yclinks")?.before(line);

	const available = () => Object.keys(TOPICS).filter((tag) => !hiddenTags.includes(tag));

	function hideStories() {
		let hidden = 0;
		for (const row of document.querySelectorAll("tr.athing.submission")) {
			const matches = (storyTags[row.id] ?? []).some(
				(tag) =>
					hiddenTags.includes(tag) ||
					// These stories aren't tagged as politics as well.
					(tag === "us-politics" && hiddenTags.includes("politics")),
			);
			if (matches) hidden++;
			// A story is its title row, its points row and a spacer.
			const details = row.nextElementSibling;
			const spacer = details?.nextElementSibling;
			row.classList.toggle("hn-hidden", matches);
			details?.classList.toggle("hn-hidden", matches);
			if (spacer?.classList.contains("spacer")) spacer.classList.toggle("hn-hidden", matches);
		}
		const revealed = document.body.classList.contains("hn-reveal");
		count.textContent = hidden === 1 ? "1 story hidden" : `${hidden} stories hidden`;
		reveal.textContent = revealed ? "Hide again" : "Show";
		count.hidden = hidden === 0;
		reveal.hidden = hidden === 0;
	}

	function render() {
		chips.replaceChildren(
			...hiddenTags.map((tag) => {
				const chip = document.createElement("button");
				chip.type = "button";
				chip.textContent = `${TOPICS[tag]} ×`;
				chip.setAttribute("aria-label", `Stop hiding ${TOPICS[tag]}`);
				chip.addEventListener("click", () => {
					setTags(hiddenTags.filter((other) => other !== tag));
					input.focus();
				});
				return chip;
			}),
		);
		suggestions.replaceChildren(
			...available().map((tag) => {
				const option = document.createElement("option");
				option.value = TOPICS[tag];
				return option;
			}),
		);
		hideStories();
	}

	function setTags(tags) {
		hiddenTags = tags;
		render();
		chrome.storage.sync.set({ hiddenTopics: tags });
	}

	function addTyped(partial) {
		const tag = findTag(input.value, available(), partial);
		if (!tag) return;
		input.value = "";
		setTags([...hiddenTags, tag]);
		onTagAdded();
	}

	// Picking a suggestion or typing a full name adds it right away.
	input.addEventListener("input", () => addTyped(false));
	input.addEventListener("keydown", (event) => {
		if (event.key === "Enter") {
			event.preventDefault();
			addTyped(true);
		} else if (event.key === "Backspace" && input.value === "" && hiddenTags.length > 0) {
			setTags(hiddenTags.slice(0, -1));
		}
	});
	reveal.addEventListener("click", (event) => {
		event.preventDefault();
		document.body.classList.toggle("hn-reveal");
		hideStories();
	});
	// Another tab may change the tags too.
	chrome.storage.sync.onChanged.addListener((changes) => {
		if (!changes.hiddenTopics) return;
		hiddenTags = changes.hiddenTopics.newValue ?? [];
		render();
	});

	render();
	return async (tagsById) => {
		Object.assign(storyTags, tagsById);
		hideStories();
		// Numeric keys are in ascending order, so this keeps the newest stories.
		const newest = Object.entries(storyTags).slice(-MAX_SAVED_STORIES);
		await chrome.storage.local.set({ storyTopics: Object.fromEntries(newest) });
	};
}
