import type { HnItem } from "./hn.ts";
import { withTimeout } from "./timeout.ts";

const MAX_BYTES = 5 * 1024 * 1024;
// The start of an article is enough for a short summary, and this bounds the cost.
const MAX_CHARS = 40_000;
const MIN_CHARS = 200;

export async function loadContent(item: HnItem, ai: Ai): Promise<string> {
	// Ask HN and similar posts have no link, only their own text.
	if (!item.url) {
		const text = await htmlToText(new Response(item.text ?? ""));
		return text.slice(0, MAX_CHARS);
	}

	const { url } = item;
	const { bytes, type } = await withTimeout(20_000, async (signal) => download(url, signal));
	const text = await toText(bytes, type, ai);
	if (text.length < MIN_CHARS) {
		throw new Error("Page has no readable text");
	}
	return text.slice(0, MAX_CHARS);
}

async function download(
	url: string,
	signal: AbortSignal,
): Promise<{ bytes: Uint8Array; type: string }> {
	const response = await fetch(url, {
		headers: {
			"User-Agent": "Mozilla/5.0 (compatible; better-hn/1.0)",
			Accept: "text/html,application/pdf,text/plain;q=0.9,*/*;q=0.5",
		},
		signal,
	});
	if (!response.ok) {
		await response.body?.cancel();
		throw new Error(`Page returned ${response.status}`);
	}

	const type = response.headers.get("Content-Type") ?? "text/html";
	if (!/text\/|html|xml|json|pdf/i.test(type)) {
		await response.body?.cancel();
		throw new Error(`Unsupported content type ${type}`);
	}
	return { bytes: await readLimited(response), type };
}

async function toText(bytes: Uint8Array, type: string, ai: Ai): Promise<string> {
	if (/pdf/i.test(type)) {
		const result = await ai.toMarkdown({
			name: "story.pdf",
			blob: new Blob([bytes], { type: "application/pdf" }),
		});
		if (result.format === "error") {
			throw new Error(`PDF conversion failed: ${result.error}`);
		}
		return result.data;
	}
	const page = new Response(bytes, { headers: { "Content-Type": type } });
	return /html|xml/i.test(type) ? htmlToText(page) : page.text();
}

async function readLimited(response: Response): Promise<Uint8Array> {
	const chunks: Array<Uint8Array> = [];
	let size = 0;
	const body: ReadableStream<Uint8Array> | null = response.body;
	if (body === null) {
		return new Uint8Array();
	}
	for await (const chunk of body) {
		size += chunk.byteLength;
		if (size > MAX_BYTES) {
			throw new Error("Page is too large");
		}
		chunks.push(chunk);
	}
	return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

async function htmlToText(response: Response): Promise<string> {
	const parts: Array<string> = [];
	// Two passes, so that text inside removed elements is never collected.
	const stripped = new HTMLRewriter()
		.on("script, style, noscript, template, svg, nav, footer, form, iframe", {
			element(element) {
				element.remove();
			},
		})
		.transform(response);
	const collected = new HTMLRewriter()
		.on('meta[name="description"], meta[property="og:description"]', {
			element(element) {
				parts.push(element.getAttribute("content") ?? "", "\n");
			},
		})
		.on("p, div, li, h1, h2, h3, h4, br, tr, td, pre, blockquote, title", {
			element() {
				parts.push("\n");
			},
		})
		.onDocument({
			text(chunk) {
				parts.push(chunk.text);
			},
		})
		.transform(stripped);
	await collected.arrayBuffer();
	return parts
		.join("")
		.replaceAll(/[^\S\n]+/g, " ")
		.replaceAll(/\s*\n\s*/g, "\n")
		.trim();
}
