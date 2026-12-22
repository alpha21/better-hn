/**
 * Unlike AbortSignal.timeout(), the timer is cleared when the work finishes, so
 * it doesn't keep the Durable Object running (and billed) afterwards.
 */
export async function withTimeout<T>(
	ms: number,
	work: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
	const controller = new AbortController();
	let timer: ReturnType<typeof setTimeout> | null = null;
	const timeout = new Promise<never>((_resolve, reject) => {
		timer = setTimeout(() => {
			const error = new Error(`Timed out after ${ms} ms`);
			reject(error);
			controller.abort(error);
		}, ms);
	});
	try {
		return await Promise.race([work(controller.signal), timeout]);
	} finally {
		clearTimeout(timer);
	}
}
