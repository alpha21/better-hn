const form = document.querySelector("form");
const status = document.querySelector("[role=status]");

const topicBoxes = Object.entries(TOPICS).map(([topic, name]) => {
	const box = document.createElement("input");
	box.type = "checkbox";
	box.value = topic;
	const label = document.createElement("label");
	label.append(box, name);
	document.querySelector("#topics").append(label);
	return box;
});

async function showSettings() {
	const { hiddenTopics, ...features } = await loadSettings();
	for (const [feature, enabled] of Object.entries(features)) {
		form.elements[feature].checked = enabled;
	}
	for (const box of topicBoxes) box.checked = hiddenTopics.includes(box.value);
}

form.addEventListener("change", async ({ target }) => {
	try {
		const hiddenTopics = topicBoxes.filter((box) => box.checked).map((box) => box.value);
		await chrome.storage.sync.set(
			topicBoxes.includes(target) ? { hiddenTopics } : { [target.name]: target.checked },
		);
		status.textContent = "Saved. Refresh Hacker News to see the change.";
	} catch (error) {
		target.checked = !target.checked;
		status.textContent = `Couldn't save: ${error.message}`;
	}
	status.hidden = false;
});

showSettings();
