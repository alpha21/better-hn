/** What a story is about. The model picks one to three. */
const TOPICS = {
	ai: "AI, machine learning, LLMs, and AI companies and their models, such as OpenAI, GPT, Astra, Anthropic, Claude, Opus, Sonnet, Fable, Gemini or DeepSeek",
	programming: "software development, languages, developer tools, databases",
	security: "vulnerabilities, hacking, malware, cryptography",
	privacy: "surveillance, tracking, data collection, age and identity checks, encryption bans",
	hardware: "chips, computers, electronics, robotics, devices",
	science: "research in physics, chemistry, biology and other sciences",
	math: "mathematics and theoretical computer science",
	space: "astronomy, spaceflight",
	health: "medicine, nutrition, mental health",
	climate: "climate, environment, energy",
	business: "companies, startups, finance, economics, jobs",
	crypto: "cryptocurrencies, blockchains",
	politics: "government, laws, regulation, elections, war, in any country",
	gaming: "video games and other games",
	culture: "books, film, music, art, sports, food, travel",
	history: "historical events, retrocomputing",
};

/** What kind of story it is, whatever the topic. */
const LABELS = {
	"us-politics":
		"yes if it involves the US government, Congress, courts, police, agencies, elections, parties or policies",
	"non-tech":
		"yes if most software developers would call it off-topic for a technology site: archaeology finds, historical quirks, literature, sports, nature, science trivia, everyday life",
	ragebait:
		"yes if its main appeal is outrage at a company, government or person rather than technical substance: antitrust rulings, EU fines, DMCA fights, spying, layoffs, or what an airline, landlord or corporation did to someone",
};

/**
 * The list is fixed so that hiding a tag is reliable. Keep the names in sync
 * with extension/settings.js.
 */
export const TAG_NAMES = [...Object.keys(TOPICS), ...Object.keys(LABELS)];

const MAX_TAGS = 3;

const describe = (tags: Record<string, string>): string =>
	Object.entries(tags)
		.map(([name, description]) => `- ${name}: ${description}`)
		.join("\n");

export const TAG_INSTRUCTIONS = `Always write the topics line and a line for each label. Readers use them to hide stories they don't care about.

Topics: choose one to three that the story is mainly about, not what it merely mentions. One is often enough, but never write none: if it is unclear, guess from the title and URL. These are the names, each followed by what it covers:
${describe(TOPICS)}

Labels: answer yes or no for each. They are independent of the topics, so a story about AI can also be ragebait:
${describe(LABELS)}`;

/** Keeps the main topic, then labels, then other topics if there is room. */
export function limitTags(tags: Array<string>): Array<string> {
	const labels = tags.filter((tag) => Object.hasOwn(LABELS, tag));
	const [main, ...others] = tags.filter(
		(tag) =>
			Object.hasOwn(TOPICS, tag) &&
			// Says less than us-politics. The extension hides both with "politics".
			!(tag === "politics" && labels.includes("us-politics")),
	);
	const kept = new Set(
		[...(main === undefined ? [] : [main]), ...labels, ...others].slice(0, MAX_TAGS),
	);
	return [main, ...others, ...labels].filter((tag) => tag !== undefined && kept.has(tag));
}

/** The lines of the reply that parseTags reads. */
export const TAG_FORMAT = `Topics: <topic names, separated by commas>
${Object.keys(LABELS)
	.map((name) => `${name}: <yes or no>`)
	.join("\n")}`;

/** Splits the model's reply, which can contain anything, into tags and the rest. */
export function parseTags(reply: string): { tags: Array<string>; rest: string } {
	const topics = new Set<string>();
	const labels: Array<string> = [];
	const lines = reply.trim().split("\n");
	while (lines.length > 0) {
		const [, key = "", value = ""] = /^\s*([\w-]+):(.*)$/.exec(lines[0] ?? "") ?? [];
		const name = key.toLowerCase();
		if (name === "topics") {
			for (const part of value.split(",")) {
				// The model sometimes adds the description: "ai: machine learning, LLMs".
				const topic = part.replace(/:.*/, "").trim().toLowerCase();
				if (Object.hasOwn(TOPICS, topic)) {
					topics.add(topic);
				}
			}
		} else if (Object.hasOwn(LABELS, name)) {
			if (/^\s*yes\b/i.test(value)) {
				labels.push(name);
			}
		} else if (lines[0]?.trim() !== "") {
			break;
		}
		lines.shift();
	}
	return { tags: limitTags([...topics, ...labels]), rest: lines.join("\n") };
}
