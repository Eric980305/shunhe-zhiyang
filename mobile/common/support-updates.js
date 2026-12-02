/** A held HTTP request returns as soon as the durable message cursor changes. */
export function createSupportUpdates({ request, active = () => true, changed, failed = () => {}, connected = () => {}, schedule = setTimeout, cancel = clearTimeout }) {
	let epoch = 0, running = false, cursor = null, timer = null, task = null, failures = 0, legacy = 0
	const valid = stamp => running && stamp === epoch && active()
	function stop() {
		running = false; epoch++
		if (timer !== null) cancel(timer)
		timer = null; task?.abort(); task = null
	}
	async function poll(stamp) {
		if (!valid(stamp)) return
		let delay = 0
		try {
			if (legacy > 0) {
				legacy--; await changed({legacy:true}); if (valid(stamp)) { failures = 0; connected(); timer = schedule(() => { timer = null; return poll(stamp) },3000) }; return
			}
			const query = cursor === null ? '?wait=0' : `?after=${cursor}&wait=25`
			let result
			try {
				result = await request(query, { timeout: 30000, onTask(value) { if (valid(stamp)) task = value; else value?.abort() } })
			} catch (error) {
				if (!valid(stamp)) return
				if (error.status !== 404 && error.status !== 405) throw error
				// Keep old servers usable during rollout; probe for notifications again in 30s.
				legacy = 9; await changed({legacy:true}); if (valid(stamp)) { failures = 0; connected(); timer = schedule(() => { timer = null; return poll(stamp) },3000) }; return
			}
			if (!valid(stamp)) return
			if (!Number.isSafeInteger(result?.cursor) || result.cursor < 0 || typeof result.changed !== 'boolean') throw Error('Invalid message notification.')
			if (result.changed || cursor === null) await changed({ initial: cursor === null, reset: cursor !== null && result.cursor < cursor })
			if (!valid(stamp)) return
			// Failed data refreshes leave this cursor unchanged for replay.
			cursor = result.cursor; failures = 0; connected()
		} catch (error) {
			if (!valid(stamp)) return
			failed(error)
			if (error.status === 401 || error.status === 403) { stop(); return }
			delay = Math.min(15000, 1000 * 2 ** Math.min(failures++, 4))
		} finally { if (stamp === epoch) task = null }
		if (valid(stamp)) timer = schedule(() => { timer = null; return poll(stamp) }, delay)
	}
	return {
		start() { stop(); running = true; cursor = null; failures = 0; legacy = 0; return poll(epoch) },
		stop,
		refresh() { if (!active()) { stop(); return Promise.resolve() } return this.start() }
	}
}
