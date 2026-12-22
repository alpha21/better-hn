// Shared by the settings page and the scripts that run on Hacker News.
const DEFAULT_SETTINGS = {
	tldrs: true,
	newStories: true,
	comments: true,
};

/** Runs `start` if the feature is enabled. */
async function runIfEnabled(feature, start) {
	const settings = await chrome.storage.sync.get(DEFAULT_SETTINGS);
	if (settings[feature]) start();
}
