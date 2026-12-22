const form = document.querySelector("form");
const status = document.querySelector("[role=status]");

async function showSettings() {
	const settings = await loadSettings();
	for (const box of form.elements) box.checked = settings[box.name];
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
