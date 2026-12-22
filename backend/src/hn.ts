import { withTimeout } from "./timeout.ts";

export const MIN_POINTS = 5;

export interface HnItem {
	id: number;
	type?: string;
	title?: string;
	url?: string;
	text?: string;
	score?: number;
	dead?: boolean;
	deleted?: boolean;
}

export async function fetchItem(id: number): Promise<HnItem | null> {
	return withTimeout(10_000, async (signal) => {
		const response = await fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`, {
			signal,
		});
		if (!response.ok) {
			throw new Error(`HN API returned ${response.status}`);
		}
		return response.json<HnItem | null>();
	});
}

export function isEligible(item: HnItem | null): item is HnItem {
	return (
		item !== null &&
		item.type === "story" &&
		!item.dead &&
		!item.deleted &&
		(item.score ?? 0) >= MIN_POINTS
	);
}
