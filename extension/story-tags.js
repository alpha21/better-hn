// Shows the topics of stories next to their titles, if turned on in the footer.
const showTagsLink = document.createElement("a");

function setTagsShown(shown) {
	document.body.classList.toggle("hn-show-tags", shown);
	showTagsLink.textContent = shown ? "Hide tags" : "Show tags";
}

async function addShowTagsLink() {
	const { showTags = false } = await chrome.storage.local.get("showTags");
	setTagsShown(showTags);
	showTagsLink.href = "#";
	showTagsLink.setAttribute("role", "button");
	showTagsLink.addEventListener("click", (event) => {
		event.preventDefault();
		const shown = !document.body.classList.contains("hn-show-tags");
		setTagsShown(shown);
		chrome.storage.local.set({ showTags: shown });
	});
	getShowLine().insertBefore(showTagsLink, themeLink);
}

function addTags(id, topics) {
	const names = topics.map((topic) => TOPICS[topic]).filter(Boolean);
	const title = document.getElementById(id)?.querySelector(".titleline");
	if (!title || names.length === 0) return;
	if (!document.querySelector(".hn-tags")) addShowTagsLink();
	const tags = document.createElement("span");
	tags.className = "hn-tags";
	for (const name of names) {
		const tag = document.createElement("span");
		tag.className = "hn-tag";
		tag.textContent = name;
		tags.append(tag);
	}
	title.append(" ", tags);
}
