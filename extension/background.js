// For local development, use http://localhost:8791 here and in manifest.json.
const API_BASE = "https://better-hn.alpha21.io";

// Requests go through here because a content script is bound by the page's CORS rules.
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
	if (message?.type !== "tldrs") return false;
	fetch(`${API_BASE}/v1/tldrs?ids=${message.ids.join(",")}`)
		.then(async (response) => {
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			sendResponse({ items: (await response.json()).items });
		})
		.catch((error) => sendResponse({ error: String(error) }));
	return true; // Keep the channel open for the async response.
});
