// Shared by the settings page and the scripts that run on Hacker News.
const DEFAULT_SETTINGS = {
	tldrs: true,
	newStories: true,
	comments: true,
	hiddenTopics: [], // Picked in the footer of the front page.
};

// Keep in sync with backend/src/tags.ts, which defines what each one covers.
const TOPICS = {
	ai: "AI",
	programming: "Programming",
	security: "Security",
	privacy: "Privacy",
	hardware: "Hardware",
	science: "Science",
	math: "Math",
	space: "Space",
	health: "Health",
	climate: "Climate & energy",
	business: "Business",
	crypto: "Crypto",
	politics: "Politics & law",
	gaming: "Gaming",
	culture: "Culture & sports",
	history: "History",
	"us-politics": "US politics",
	"non-tech": "Non-tech",
	ragebait: "Ragebait",
};

function loadSettings() {
	return chrome.storage.sync.get(DEFAULT_SETTINGS);
}

/** Runs `start` if the feature is enabled. */
async function runIfEnabled(feature, start) {
	const settings = await loadSettings();
	if (settings[feature]) start();
}
