import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import init from "../migrations/0001_init.sql?raw";
import addTags from "../migrations/0002_tags.sql?raw";
import { reserveBudget } from "../src/db.ts";
import { limitTags } from "../src/tags.ts";
import { withTimeout } from "../src/timeout.ts";

type Items = Record<string, { status: string; tldr?: string; tags?: Array<string> }>;

const ARTICLE = `<html><head><title>T</title><script>SECRET_SCRIPT</script></head>
<body><nav>SECRET_NAV</nav><p>${"Real article text. ".repeat(30)}</p></body></html>`;

let score = 100;
let pageStatus = 200;
let pageType = "text/html";
let modelReply = "Topics: ai, Security, made-up\nus-politics: no\nA concise\nsummary.";
let modelInputs: Array<string> = [];

beforeEach(async () => {
	score = 100;
	pageStatus = 200;
	pageType = "text/html";
	modelReply = "Topics: ai, Security, made-up\nus-politics: no\nA concise\nsummary.";
	modelInputs = [];
	await env.DB.batch([
		env.DB.prepare("DROP TABLE IF EXISTS summaries"),
		env.DB.prepare("DROP TABLE IF EXISTS daily_usage"),
		...`${init}${addTags}`
			.split(";")
			.filter((sql) => sql.trim() !== "")
			.map((sql) => env.DB.prepare(sql)),
	]);
	vi.spyOn(env.AI, "run").mockImplementation(async (_model, inputs) => {
		modelInputs.push(JSON.stringify(inputs));
		await new Promise((resolve) => {
			setTimeout(resolve, 100);
		});
		return {
			choices: [{ finish_reason: "stop", message: { content: modelReply } }],
		};
	});
	vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
		const request = new Request(input, init);
		const { hostname, pathname } = new URL(request.url);
		if (hostname === "hacker-news.firebaseio.com") {
			const id = Number(/(\d+)\.json$/.exec(pathname)?.[1]);
			return Response.json({
				id,
				type: "story",
				title: "A title",
				score,
				url: "https://example.com/article",
			});
		}
		if (pageType === "application/pdf") {
			return new Response("%PDF", { headers: { "Content-Type": pageType } });
		}
		return new Response(ARTICLE, {
			status: pageStatus,
			headers: { "Content-Type": "text/html" },
		});
	});
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

let nextIp = 0;
async function request(ids: string, ip = `ip-${nextIp++}`): Promise<Response> {
	return exports.default.fetch(`https://api.test/v1/tldrs?ids=${ids}`, {
		headers: { "CF-Connecting-IP": ip },
	});
}

async function getItems(ids: string): Promise<Items> {
	const response = await request(ids);
	expect(response.status).toBe(200);
	return (await response.json<{ items: Items }>()).items;
}

async function waitForItem(id: string) {
	return vi.waitFor(
		async () => {
			const item = (await getItems(id))[id];
			expect(item?.status).not.toBe("pending");
			return item;
		},
		{ timeout: 5000, interval: 20 },
	);
}

it("makes one model call for 100 simultaneous requests", async () => {
	const all = await Promise.all(Array.from({ length: 100 }, () => getItems("51000001")));
	expect(all.every((items) => items["51000001"]?.status === "pending")).toBe(true);
	// Polling while the job runs must not start another one either.
	expect(await waitForItem("51000001")).toEqual({
		status: "ready",
		tldr: "A concise summary.",
		tags: ["ai", "security"],
	});
	await Promise.all(Array.from({ length: 20 }, () => getItems("51000001")));
	expect(modelInputs).toHaveLength(1);
});

it("sends article text without scripts or navigation", async () => {
	await getItems("51000002");
	await waitForItem("51000002");
	expect(modelInputs[0]).toContain("Real article text.");
	expect(modelInputs[0]).not.toContain("SECRET");
});

it("handles a batch of stories", async () => {
	await getItems("51000003,51000004,51000005");
	await Promise.all(["51000003", "51000004", "51000005"].map(waitForItem));
	expect(Object.values(await getItems("51000003,51000004,51000005")).map((i) => i.status)).toEqual([
		"ready",
		"ready",
		"ready",
	]);
	expect(modelInputs).toHaveLength(3);
});

it("rejects stories below 5 points, then accepts them once they qualify", async () => {
	score = 4;
	await getItems("51000006");
	expect(await waitForItem("51000006")).toEqual({ status: "unavailable", tags: [] });
	expect(modelInputs).toHaveLength(0);

	score = 5;
	await env.DB.prepare("UPDATE summaries SET retry_at = 0").run();
	expect((await waitForItem("51000006"))?.status).toBe("ready");
});

it("only tags pages it can't read, and remembers that", async () => {
	pageStatus = 403;
	const expected = { status: "unavailable", tags: ["ai", "security"] };
	await getItems("51000007");
	expect(await waitForItem("51000007")).toEqual(expected);
	expect(modelInputs[0]).toContain("could not be read");
	expect(modelInputs[0]).toContain(String.raw`Title: A title\nURL: https://example.com/article`);
	pageStatus = 200;
	expect((await getItems("51000007"))["51000007"]).toEqual(expected);
	expect(modelInputs).toHaveLength(1);
});

it("does not show a summary of a login wall, but keeps its tags", async () => {
	modelReply = "Topics: politics: government, laws, regulation\nragebait: no\nNONE";
	await getItems("51000008");
	expect(await waitForItem("51000008")).toEqual({ status: "unavailable", tags: ["politics"] });
});

it("keeps at most three tags: the main topic, labels, then other topics", async () => {
	modelReply =
		"Topics: ai, business, politics\nus-politics: yes\nnon-tech: no\nRagebait: Yes\n\nText.";
	await getItems("51000016");
	const expected = ["ai", "us-politics", "ragebait"];
	expect((await waitForItem("51000016"))?.tags).toEqual(expected);
	expect(limitTags(["ai", "business", "security", "health"])).toEqual([
		"ai",
		"business",
		"security",
	]);
	expect(limitTags(["ai", "business", "security", "ragebait"])).toEqual([
		"ai",
		"business",
		"ragebait",
	]);
	expect(limitTags(["politics", "us-politics"])).toEqual(["us-politics"]);
});

it("limits tags saved before the limit without another model call", async () => {
	await env.DB.prepare(
		"INSERT INTO summaries (id, status, tldr, tags) VALUES (51000017, 'ready', 'Text', 'ai,business,politics,us-politics,ragebait')",
	).run();
	expect((await getItems("51000017"))["51000017"]?.tags).toEqual(["ai", "us-politics", "ragebait"]);
	expect(modelInputs).toHaveLength(0);
});

it("still shows a summary if the model leaves out the tags", async () => {
	modelReply = "Just a summary.";
	await getItems("51000014");
	expect(await waitForItem("51000014")).toEqual({
		status: "ready",
		tldr: "Just a summary.",
		tags: [],
	});
});

it("adds tags to results from before tags existed", async () => {
	await env.DB.batch([
		env.DB.prepare("INSERT INTO summaries (id, status, tldr) VALUES (51000015, 'ready', 'Old')"),
		env.DB.prepare(
			"INSERT INTO summaries (id, status, retry_at) VALUES (51000018, 'failed', 9e15)",
		),
	]);
	await getItems("51000015,51000018");
	expect((await waitForItem("51000015"))?.tags).toEqual(["ai", "security"]);
	expect((await waitForItem("51000018"))?.tags).toEqual(["ai", "security"]);
	expect(modelInputs).toHaveLength(2);
});

it("never exceeds the daily budget, even concurrently", async () => {
	const results = await Promise.all(Array.from({ length: 10 }, () => reserveBudget(env.DB, 3)));
	expect(results.filter(Boolean)).toHaveLength(3);
	expect(await reserveBudget(env.DB, 0)).toBe(false);
});

it("stops calling the model once the daily budget is used", async () => {
	await env.DB.prepare("INSERT INTO daily_usage VALUES (?, 1000)")
		.bind(new Date().toISOString().slice(0, 10))
		.run();
	await getItems("51000009");
	expect(await waitForItem("51000009")).toEqual({ status: "unavailable", tags: [] });
	expect(modelInputs).toHaveLength(0);
});

it("rejects invalid IDs", async () => {
	const tooMany = Array.from({ length: 31 }, (_, i) => i + 1).join(",");
	const responses = await Promise.all(
		["", "abc", "1,,2", "-1", "1.5", tooMany].map((ids) => request(ids)),
	);
	expect(responses.map((r) => r.status)).toEqual([400, 400, 400, 400, 400, 400]);
});

it("rate limits by IP", async () => {
	const statuses: Array<number> = [];
	for (let i = 0; i < 70; i++) {
		statuses.push((await request("", "same-ip")).status);
	}
	expect(statuses).toContain(429);
});

it("refuses stories from before the launch cutoff without doing any work", async () => {
	expect(await getItems("50979999,51000010")).toEqual({
		"50979999": { status: "unavailable", tags: [] },
		"51000010": { status: "pending" },
	});
	await waitForItem("51000010");
	expect(modelInputs).toHaveLength(1);
});

it("converts PDFs to text and limits their length", async () => {
	pageType = "application/pdf";
	vi.spyOn(env.AI, "toMarkdown").mockResolvedValue({
		id: "1",
		name: "story.pdf",
		mimeType: "application/pdf",
		format: "markdown",
		tokens: 1,
		data: `PDF_TEXT ${"x".repeat(100_000)}`,
	});
	await getItems("51000011");
	expect((await waitForItem("51000011"))?.status).toBe("ready");
	expect(modelInputs[0]).toContain("PDF_TEXT");
	expect(modelInputs[0]?.length).toBeLessThan(45_000);
});

it("retries a failed model call once", async () => {
	vi.spyOn(env.AI, "run").mockRejectedValueOnce(new Error("busy"));
	await getItems("51000012");
	expect((await waitForItem("51000012"))?.status).toBe("ready");
});

it("tries again within minutes when the model is unavailable", async () => {
	vi.spyOn(env.AI, "run").mockRejectedValue(new Error("busy"));
	await getItems("51000013");
	expect(await waitForItem("51000013")).toEqual({ status: "unavailable", tags: [] });
	const row = await env.DB.prepare("SELECT retry_at FROM summaries").first<{
		retry_at: number;
	}>();
	expect(row?.retry_at).toBeLessThan(Date.now() + 3 * 60_000);
});

it("times out stalled work and aborts it", async () => {
	let aborted = false;
	const stalled = withTimeout(20, async (signal) => {
		signal.addEventListener("abort", () => {
			aborted = true;
		});
		return new Promise<never>(() => {});
	});
	await expect(stalled).rejects.toThrow("Timed out");
	expect(aborted).toBe(true);
});
