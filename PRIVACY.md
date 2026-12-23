# Better HN privacy policy

Last updated: December 23, 2026

Better HN is a Chrome extension that makes the Hacker News front page easier to scan. It only runs on `news.ycombinator.com`. It has no accounts, ads or analytics.

## What is sent to the server

To show summaries and tags, the extension sends the IDs of the Hacker News stories on the page you're viewing to `better-hn.alpha21.io`. It doesn't send your Hacker News username, your settings or which stories you open.

If story summaries are off and you aren't hiding any tags, nothing is sent.

As with any website, the server also receives your IP address and standard browser information. The IP address is used to limit the number of requests. Requests are logged to keep the service running and fix problems, and the logs may include this information. They are deleted automatically after a short time.

The server saves summaries and tags by story. It doesn't save who asked for them.

## What stays in your browser

- The front page stories you've seen and when you last visited, to highlight new ones
- The tags of recent stories, to hide them quickly
- Daily comment counts, to highlight busy discussions
- Whether tags are shown
- Whether dark mode is on

Your settings and the tags you hide are saved with Chrome's sync storage, so Google may sync them between your devices. Removing the extension deletes the data in your browser, except the dark mode choice. That is kept with the site data of Hacker News and is deleted when you clear it.

## Who else is involved

The server runs on Cloudflare, which processes requests on our behalf. Summaries are written by an AI model on Cloudflare from the public page a story links to. No information about you is given to the model.

Your data isn't sold, used for advertising, or shared with anyone else. The use of information received from Chrome APIs follows the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/), including the Limited Use requirements.

## Questions and changes

Ask questions by [opening an issue](https://github.com/alpha21/better-hn/issues). Changes to this policy are published on this page.
