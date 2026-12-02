import { createSupportUpdates } from './support-updates.js'

/** Private, disposable view state. History and send cursors deliberately differ. */
export function supportViewState() {
	return { messages: [], draft: '', loading: false, sending: false, hasOlder: false, error: '', sent: false }
}

export function createSupportConversation({ state, owner, request, newId, changed = () => {}, canRead = () => true, schedule = setTimeout, cancel = clearTimeout, now = Date.now }) {
	let visible = false, epoch = 0, activeOwner = '', loading = null, sending = null
	let cursor = 0, historyLoaded = false, hasNewer = false, pending = null, connectionError = ''
	let receiptCursor = null, clockOffset = 0, expiryTimer = null, reading = null
	const readPending = new Set()
	const valid = (stamp, id) => visible && stamp === epoch && id === activeOwner && id === owner()
	const emit = event => changed(event)
	function clear() {
		Object.assign(state, supportViewState()); cursor = 0; historyLoaded = false; hasNewer = false; pending = null; connectionError = ''; receiptCursor = null; clockOffset = 0
	}
	function merge(items) {
		const messages = new Map(state.messages.map(item => [item.sequence, item]))
		items.forEach(item => {
			const previous = messages.get(item.sequence)
			messages.set(item.sequence, Number.isFinite(previous?.readAt) && !Number.isFinite(item.readAt) ? {...item,readAt:previous.readAt,userVisibleUntil:previous.userVisibleUntil} : item)
		})
		state.messages = [...messages.values()].sort((a, b) => a.sequence - b.sequence)
	}
	function alignClock(result) { if (Number.isFinite(result?.serverTime)) clockOffset = result.serverTime * 1000 - now() }
	function expire() {
		if (expiryTimer !== null) cancel(expiryTimer)
		expiryTimer = null
		const before = state.messages.length, current = now() + clockOffset
		state.messages = state.messages.filter(item => !Number.isFinite(item.userVisibleUntil) || item.userVisibleUntil * 1000 > current)
		if (before !== state.messages.length) emit({type:'expired'})
		if (!visible) return
		const deadlines = state.messages.filter(item => Number.isFinite(item.userVisibleUntil)).map(item => item.userVisibleUntil * 1000)
		if (deadlines.length) expiryTimer = schedule(() => { expiryTimer = null; expire() }, Math.max(1, Math.min(...deadlines) - current))
	}
	function receipts(result) {
		alignClock(result)
		let changed = false
		for (const update of result.receiptUpdates || []) {
			const item = state.messages.find(message => message.sequence === update.sequence)
			if (item && Number.isFinite(update.readAt) && item.readAt !== update.readAt) {
				Object.assign(item, {readAt:update.readAt, userVisibleUntil:update.userVisibleUntil}); changed = true
			}
		}
		expire()
		return changed
	}
	async function markVisible(sequences) {
		const stamp = epoch, id = activeOwner
		if (!valid(stamp,id) || reading) return false
		const wanted = new Set(sequences)
		const ids = state.messages.filter(item => wanted.has(item.sequence) && item.sender === 'support' && item.readAt === null && !readPending.has(item.sequence)).map(item => item.sequence)
		if (!ids.length) return true
		const operation = {}; reading = operation; ids.forEach(sequence => readPending.add(sequence))
		try {
			for (let at = 0; at < ids.length && valid(stamp,id); at += 50) {
				const result = await request('/support/read', {method:'POST',data:{sequences:ids.slice(at,at+50)}})
				if (!valid(stamp,id)) return false
				if (receipts(result)) emit({type:'receipts'})
			}
			return true
		} catch (error) { if (valid(stamp,id)) { state.error = error.message || 'Could not mark messages read.'; emit() }; return false }
		finally { ids.forEach(sequence => readPending.delete(sequence)); if (reading === operation) reading = null }
	}
	const updates = createSupportUpdates({
		request: (query, options) => request(`/support/changes${query}`, options),
		active: () => visible && Boolean(activeOwner) && activeOwner === owner(),
		changed: async event => {
			if (event.reset) { receiptCursor = null; cursor = 0; historyLoaded = false; state.messages = [] }
			do { if (!await load()) throw Error(state.error || 'Could not refresh messages.') } while (hasNewer && visible && activeOwner === owner())
		},
		failed: error => { state.loading = false; connectionError = error.message || 'Connection failed.'; state.error = connectionError; emit() },
		connected: () => { emit({type:'connected'}); if (connectionError && state.error === connectionError) { state.error = ''; emit() }; connectionError = '' },
		schedule, cancel
	})
	async function load(older = false) {
		const stamp = epoch, id = activeOwner
		if (!valid(stamp, id) || !id) return false
		if (loading) { await loading.done; return valid(stamp,id) ? load(older) : false }
		let finish
		const operation = {done:new Promise(resolve => { finish = resolve })}; loading = operation; state.loading = true
		try {
			let query = older && state.messages.length ? `?before=${state.messages[0].sequence}` : historyLoaded ? `?after=${cursor}` : ''
			if (receiptCursor !== null) query += `${query ? '&' : '?'}receiptsAfter=${receiptCursor}`
			const result = await request(`/support/messages${query}`)
			if (!valid(stamp, id)) return false
			if (!older && result.hasNewer && (!result.messages.length || result.messages[result.messages.length - 1].sequence <= cursor)) throw Error('Message cursor did not advance.')
			const initial = !historyLoaded, previousReceipt = receiptCursor
			if (result.hasMoreReceipts && (!Number.isSafeInteger(result.receiptCursor) || result.receiptCursor <= (previousReceipt || 0))) throw Error('Receipt cursor did not advance.')
			const added = result.messages.some(item => !state.messages.some(old => old.sequence === item.sequence))
			merge(result.messages)
			const receiptChanged = receipts(result)
			if (Number.isSafeInteger(result.receiptCursor)) receiptCursor = result.receiptCursor
			if (older || !historyLoaded) state.hasOlder = result.hasOlder
			if (!older) {
				historyLoaded = true; hasNewer = Boolean(result.hasNewer || result.hasMoreReceipts)
				if (result.messages.length) cursor = Math.max(cursor, result.messages[result.messages.length - 1].sequence)
				if (!result.hasNewer && Number.isSafeInteger(result.latestSequence)) cursor = Math.max(cursor,result.latestSequence)
			}
			state.error = ''; if (initial || added || receiptChanged) emit({ type: 'messages', older, initial })
			// Never mark unseen messages above the fetched cursor as read.
			if (receiptCursor === null && cursor && valid(stamp, id) && canRead()) await request('/support/read', { method: 'POST', data: { sequence: cursor } })
			return true
		} catch (error) { if (valid(stamp, id)) { state.error = error.message || 'Connection failed.'; emit() }; return false }
		finally { if (loading === operation) { loading = null; state.loading = false }; finish() }
	}
	return {
		async show() {
			visible = true; epoch++; updates.stop(); loading = null; state.loading = false
			const id = owner()
			if (id !== activeOwner) { clear(); sending = null }; expire()
			activeOwner = id
			state.loading = Boolean(id)
			await updates.start()
		},
		hide() { visible = false; epoch++; updates.stop(); loading = null; state.loading = false; reading = null; readPending.clear(); if (expiryTimer !== null) cancel(expiryTimer); expiryTimer = null },
		reset() { this.hide(); activeOwner = ''; sending = null; clear(); emit() },
		load, markVisible,
		async send() {
			const id = activeOwner, stamp = epoch, text = state.draft.trim()
			if (!valid(stamp, id) || !id || sending || !text) return
			if (text.length > 2000) { state.error = 'Message is too long.'; return }
			if (!pending || pending.text !== text) pending = { clientMessageId: newId(), text }
			const item = pending, operation = {}; sending = operation
			state.sending = true; state.error = ''; state.sent = false
			try {
				const result = await request('/support/messages', { method: 'POST', data: item })
				if (id !== activeOwner || id !== owner()) return
				if (pending === item) pending = null
				if (state.draft.trim() === text) state.draft = ''
				// Keep the GET cursor unchanged: intervening incoming messages still need fetching.
				merge([result]); expire(); state.sent = true
				if (valid(stamp, id)) emit({ type: 'sent' })
			} catch (error) { if (valid(stamp, id)) { state.error = error.message || 'Connection failed.'; emit() } }
			finally { if (sending === operation) { sending = null; state.sending = false } }
		}
	}
}
