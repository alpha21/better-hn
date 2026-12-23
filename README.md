# Better HN

A Chrome extension that makes the [Hacker News](https://news.ycombinator.com) front page easier to scan.

**[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/better-hn/phakhfnijmigcpdilhaedehlldbgljbg)**

![Hacker News with Better HN](screenshots/homepage.png)

- **Story summaries.** A `tldr` link opens a two or three sentence summary of the linked page. A link in the footer opens or closes all of them.
- **New stories.** The ranks of stories that are new to the front page since your last visit are highlighted. Page loads less than 30 minutes apart count as one visit. The footer can switch this to stories submitted in the last hour, 6 hours or day, or turn it off.
- **Busy discussions.** The comments link is highlighted on stories with many comments, compared with the front pages you've seen over the last week.
- **Tags.** Each story gets up to three tags, such as AI, Security or US politics. Click `Show tags` in the footer to see them next to the titles.
- **Hidden tags.** Add tags you don't care about to `Hide stories with these tags` in the footer, and stories with them disappear from the front page right away. `Show` brings them back temporarily. Your tags are remembered.
- **Dark mode.** Click `Dark mode` in the footer. It applies to all of Hacker News, including comments, except static pages such as the guidelines.

![Hacker News in dark mode](screenshots/dark-mode.png)

<img src="screenshots/footer.png" alt="The links Better HN adds to the footer" width="578">

Summaries and both kinds of highlights can be turned off by clicking the extension's icon:

<img src="screenshots/extension-settings.png" alt="Better HN settings" width="363">

## Install

Install it from the [Chrome Web Store](https://chromewebstore.google.com/detail/better-hn/phakhfnijmigcpdilhaedehlldbgljbg), or load the latest code yourself:

1. Download or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.

## Good to know

- Summaries and tags come from an AI model and can be wrong.
- Only stories with 5 or more points get a summary, and only if they were posted after November 22, 2026. Some pages can't be read, such as those behind a login or on sites that block automated requests. Those stories have no `tldr` link.
- The first time anyone sees a story, its summary can take a few seconds to appear.

## Privacy

With summaries on or tags hidden, the extension sends the IDs of the stories on the page to `better-hn.alpha21.io`, which runs on Cloudflare. The server uses your IP address to limit the request rate, and requests are logged. If summaries are off and no tags are hidden, the extension sends nothing.

The stories you've seen, their tags and the comment counts are stored in your browser only. Your settings and hidden tags sync through Chrome if you use Chrome sync. See the [privacy policy](PRIVACY.md).

## How the backend works

The [backend](backend) is a Cloudflare Worker with one endpoint:

```
GET /v1/tldrs?ids=50996047,51000839
```

```json
{
  "items": {
    "50996047": { "status": "ready", "tldr": "…", "tags": ["ai", "programming"] },
    "51000839": { "status": "pending" }
  }
}
```

It takes up to 30 story IDs. The status is `ready`, `pending` (ask again in a few seconds) or `unavailable`. Unavailable stories can still have tags, guessed from their title and URL. The possible tags are in [`backend/src/tags.ts`](backend/src/tags.ts).

Each story is summarized and tagged in a single model call, and the result is saved in D1 for everyone. Pages that can't be read are tried again after an hour. A Durable Object per story acts as the lock, so simultaneous requests don't cause duplicate work. The server checks a story's points with the Hacker News API, fetches the page, and summarizes it with a Workers AI model. A rate limit per IP address and a daily cap on summaries limit the cost.

## Development

The extension is plain JavaScript with no build step. After a change, reload it in `chrome://extensions` and refresh Hacker News.

To run the backend, you need Node.js and a Cloudflare account. The AI model always runs on Cloudflare, so local use counts towards your account's usage.

```sh
cd backend
npm install
npx cf auth login
cp .env.example .env      # then fill in your account ID
npm run db:migrate:local
npm run dev               # http://localhost:8791
```

To use it from the extension, change the server address in `extension/background.js` and `extension/manifest.json`.

Before sending a change, run `npm run check` and `npm test` in `backend`, and `npm install` and `npm test` in `extension-tests`.

### Deploy your own

1. In `backend/cloudflare.config.ts`, change `domains` to a domain on your Cloudflare account, or remove the line to use `workers.dev`. Set `MIN_STORY_ID` to a recent story ID and review `DAILY_SUMMARY_LIMIT`.
2. Run `npm run deploy`. The first deploy creates the database.
3. Run `npx cf d1 list` to find the ID of the `better-hn` database, then `npx cf d1 migrations apply <id>` to create its tables.
4. Change the server address in `extension/background.js` and `extension/manifest.json`.

## License

[MIT](LICENSE)

Better HN is not affiliated with Hacker News or Y Combinator.
