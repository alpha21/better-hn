import { DurableObject } from "cloudflare:workers";

import { loadContent } from "./content.ts";
import type { Outcome } from "./db.ts";
import { loadOutcomes, reserveBudget, saveOutcome } from "./db.ts";
import { fetchItem, isEligible } from "./hn.ts";
import { ModelUnavailableError, summarize } from "./summarize.ts";

const MINUTE = 60_000;
// Longer than all timeouts in a job combined.
const STALE_AFTER = 5 * MINUTE;

/**
 * One object per story ID, which makes it the lock for that story: however many
 * requests arrive, only one job is scheduled. The job runs in an alarm, so it
 * doesn't depend on any client staying connected and is retried after a crash.
 */
export class Story extends DurableObject<Env> {
	async start(id: number): Promise<void> {
		const startedAt = await this.ctx.storage.get<number>("startedAt");
		if (startedAt !== undefined && Date.now() - startedAt < STALE_AFTER) {
			return;
		}
		await this.ctx.storage.put({ id, startedAt: Date.now() });
		await this.ctx.storage.setAlarm(Date.now());
	}

	override async alarm(): Promise<void> {
		const id = await this.ctx.storage.get<number>("id");
		if (id === undefined) {
			return;
		}

		// A request can read "missing" just before an earlier job saves its result
		// and then start another one, so check again before doing any work.
		const existing = await loadOutcomes(this.env.DB, [id]);
		if (!existing.has(id)) {
			// Kept until saved, so a failed save doesn't cause a second model call.
			let outcome = await this.ctx.storage.get<Outcome>("outcome");
			if (outcome === undefined) {
				outcome = await this.run(id);
				await this.ctx.storage.put("outcome", outcome);
			}
			await saveOutcome(this.env.DB, id, outcome);
		}
		await this.ctx.storage.deleteAll();
	}

	private async run(id: number): Promise<Outcome> {
		try {
			const item = await fetchItem(id);
			if (!isEligible(item)) {
				return { status: "skipped", retryAt: Date.now() + 2 * MINUTE };
			}
			const text = await loadContent(item, this.env.AI);
			const limit = Number(this.env.DAILY_SUMMARY_LIMIT);
			if (!(await reserveBudget(this.env.DB, limit))) {
				console.warn("Daily summary limit reached", { id });
				return { status: "failed", retryAt: Date.now() + 60 * MINUTE };
			}
			const tldr = await summarize(this.env.AI, item.title ?? "", text);
			return { status: "ready", tldr };
		} catch (error) {
			console.error("Summary failed", { id, error: String(error) });
			const minutes = error instanceof ModelUnavailableError ? 2 : 60;
			return { status: "failed", retryAt: Date.now() + minutes * MINUTE };
		}
	}
}
