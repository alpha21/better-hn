import { limitTags } from "./tags.ts";

export type Outcome =
	| { status: "ready"; tldr: string; tags: Array<string> }
	// Not cached forever: may be tried again after retryAt (ms since epoch).
	| { status: "skipped" | "failed"; retryAt: number; tags: Array<string> };

interface Row {
	id: number;
	status: Outcome["status"];
	tldr: string | null;
	retry_at: number | null;
	tags: string | null;
}

/** Returns stored outcomes that are still valid; expired failures are omitted. */
export async function loadOutcomes(
	db: D1Database,
	ids: Array<number>,
): Promise<Map<number, Outcome>> {
	const placeholders = ids.map(() => "?").join(",");
	const { results } = await db
		.prepare(`SELECT id, status, tldr, retry_at, tags FROM summaries WHERE id IN (${placeholders})`)
		.bind(...ids)
		.all<Row>();

	const outcomes = new Map<number, Outcome>();
	for (const row of results) {
		// Results from before tags existed count as missing, so they get tags.
		if (row.tags === null) {
			continue;
		}
		const tags = limitTags(row.tags.split(","));
		if (row.status === "ready") {
			outcomes.set(row.id, { status: "ready", tldr: row.tldr ?? "", tags });
		} else if ((row.retry_at ?? 0) > Date.now()) {
			outcomes.set(row.id, { status: row.status, retryAt: row.retry_at ?? 0, tags });
		}
	}
	return outcomes;
}

export async function saveOutcome(db: D1Database, id: number, outcome: Outcome): Promise<void> {
	const ready = outcome.status === "ready";
	await db
		.prepare(
			"INSERT OR REPLACE INTO summaries (id, status, tldr, retry_at, tags) VALUES (?, ?, ?, ?, ?)",
		)
		.bind(
			id,
			outcome.status,
			ready ? outcome.tldr : null,
			ready ? null : outcome.retryAt,
			outcome.tags.join(","),
		)
		.run();
}

/** Atomically takes one unit of today's budget. Returns false if none is left. */
export async function reserveBudget(db: D1Database, limit: number): Promise<boolean> {
	const day = new Date().toISOString().slice(0, 10);
	const row = await db
		.prepare(
			`INSERT INTO daily_usage (day, count) SELECT ?1, 1 WHERE ?2 > 0
			ON CONFLICT (day) DO UPDATE SET count = count + 1 WHERE count < ?2
			RETURNING count`,
		)
		.bind(day, limit)
		.first();
	return row !== null;
}
