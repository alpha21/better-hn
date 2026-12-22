const form = document.querySelector("form");
const status = document.querySelector("[role=status]");

async function showSettings() {
	const settings = await chrome.storage.sync.get(DEFAULT_SETTINGS);
	for (const feature of Object.keys(DEFAULT_SETTINGS)) {
		form.elements[feature].checked = settings[feature];
	}
}

form.addEventListener("change", async ({ target }) => {
	try {
		await chrome.storage.sync.set({ [target.name]: target.checked });
		status.textContent = "Saved. Refresh Hacker News to see the change.";
	} catch (error) {
		target.checked = !target.checked;
		status.textContent = `Couldn't save: ${error.message}`;
	}
	status.hidden = false;
});

showSettings();
