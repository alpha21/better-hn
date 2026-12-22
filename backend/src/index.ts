import { loadOutcomes } from "./db.ts";

export { Story } from "./story.ts";

const MAX_IDS = 30; // One HN page.

type Item =
	| { status: "ready"; tldr: string; tags: Array<string> }
	| { status: "pending" }
	// Has tags if only the page was unreadable.
	| { status: "unavailable"; tags: Array<string> };

function parseIds(value: string | null): Array<number> | null {
	const parts = [...new Set((value ?? "").split(","))];
	if (parts.length > MAX_IDS) {
		return null;
	}
	if (!parts.every((part) => /^[1-9]\d{0,9}$/.test(part))) {
		return null;
	}
	return parts.map(Number);
}

export default {
	async fetch(request, env, ctx) {
		const url = new URL(request.url);
		if (request.method !== "GET" || url.pathname !== "/v1/tldrs") {
			return Response.json({ error: "Not found" }, { status: 404 });
		}

		const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
		const { success } = await env.RATE_LIMITER.limit({ key: ip });
		if (!success) {
			return Response.json({ error: "Too many requests" }, { status: 429 });
		}

		const ids = parseIds(url.searchParams.get("ids"));
		if (ids === null) {
			return Response.json(
				{ error: `ids must be 1-${MAX_IDS} comma-separated story IDs` },
				{ status: 400 },
			);
		}

		const items: Record<string, Item> = {};
		// HN IDs only increase, so this refuses the whole back catalogue for free.
		const minId = Number(env.MIN_STORY_ID);
		const allowed = ids.filter((id) => id >= minId);
		for (const id of ids) {
			items[id] = { status: "unavailable", tags: [] };
		}
		if (allowed.length === 0) {
			return Response.json({ items });
		}

		const outcomes = await loadOutcomes(env.DB, allowed);
		await Promise.all(
			allowed.map(async (id) => {
				const outcome = outcomes.get(id);
				if (outcome === undefined) {
					await ctx.exports.Story.getByName(String(id)).start(id);
					items[id] = { status: "pending" };
				} else if (outcome.status === "ready") {
					items[id] = { status: "ready", tldr: outcome.tldr, tags: outcome.tags };
				} else {
					items[id] = { status: "unavailable", tags: outcome.tags };
				}
			}),
		);
		return Response.json({ items }, { headers: { "Cache-Control": "no-store" } });
	},
} satisfies ExportedHandler<Env>;
