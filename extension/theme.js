// Dark mode. Runs before the page is drawn. The choice is in localStorage because
// chrome.storage is asynchronous, which would make every page flash white first.
const THEME_KEY = "better-hn-theme";
const themeLink = document.createElement("a");

function applyTheme() {
	const dark = localStorage.getItem(THEME_KEY) === "dark";
	// Static pages such as the guidelines have a design of their own.
	const supported = !location.pathname.endsWith(".html");
	document.documentElement.classList.toggle("hn-dark", dark && supported);
	themeLink.textContent = dark ? "Light mode" : "Dark mode";
}

themeLink.href = "#";
themeLink.setAttribute("role", "button");
themeLink.addEventListener("click", (event) => {
	event.preventDefault();
	const dark = document.documentElement.classList.contains("hn-dark");
	localStorage.setItem(THEME_KEY, dark ? "light" : "dark");
	applyTheme();
});
// Follows changes made in other tabs.
addEventListener("storage", applyTheme);
applyTheme();
