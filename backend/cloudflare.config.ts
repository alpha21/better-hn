import { bindings, defineConfig, exports } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

// Matches the db:migrate:local script. Production uses the provisioned database.
const LOCAL_DB_ID = "5f0c6c1e-3c1b-4b7a-9a53-2f4b1c7d8e90";

export default defineConfig(({ mode }) => ({
	worker: {
		name: "better-hn",
		compatibilityDate: "2026-12-16",
		entrypoint,
		domains: ["better-hn.alpha21.io"],
		observability: {
			enabled: true,
			logs: { enabled: true },
			traces: { enabled: true, headSamplingRate: 0.05 },
			issues: { enabled: true },
		},
		env: {
			DB: bindings.d1({ name: "better-hn", id: mode === "development" ? LOCAL_DB_ID : undefined }),
			// Models always run on Cloudflare, so local use counts towards the account.
			AI: bindings.ai({ dev: { remote: mode !== "test" } }),
			// Older stories are refused. This one was posted 2026-11-22 03:38 UTC.
			// HN sometimes puts stories that are days old back on the front page.
			MIN_STORY_ID: bindings.text("50596000"),
			// Hard cap on model calls per UTC day, across all users.
			DAILY_SUMMARY_LIMIT: bindings.text("1000"),
			// Per IP. One page view is one request, plus a few polls for new stories.
			RATE_LIMITER: bindings.rateLimit({
				namespace: "1001",
				simple: { limit: 60, period: 60 },
			}),
		},
		exports: {
			Story: exports.durableObject({ storage: "sqlite" }),
		},
	},
}));
