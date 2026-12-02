/** Build directory disclosure nodes; preserve original objects and paths for authenticated actions. */
export function groupDocuments(files) {
	const paths = files.map(file => file.name.split('/'))
	const wrapper = paths.length && paths.every(parts => parts.length > 1 && parts[0] === paths[0][0]) ? paths[0][0] : ''
	const folders = new Map()
	const roots = []
	for (const file of files) {
		const parts = file.name.split('/')
		parts.pop()
		const relative = wrapper ? parts.slice(1) : parts
		let siblings = roots
		let folder
		for (let depth = 0; depth < Math.max(1, relative.length); depth++) {
			const path = [wrapper, ...relative.slice(0, depth + 1)].filter(Boolean).join('/')
			if (!folders.has(path)) {
				folders.set(path, { path, label: relative[depth] || '', depth, count: 0, children: [], files: [] })
				siblings.push(folders.get(path))
			}
			folder = folders.get(path)
			folder.count++
			siblings = folder.children
		}
		folder.files.push(file)
	}
	function sort(nodes) {
		nodes.sort((left, right) => {
			if (Boolean(left.label) !== Boolean(right.label)) return left.label ? -1 : 1
			return left.label.localeCompare(right.label, 'zh-CN')
		})
		for (const node of nodes) sort(node.children)
	}
	sort(roots)
	return roots
}

/** Only expose opened branches, placing child directories ahead of individual documents. */
export function visibleDocumentRows(groups, isExpanded) {
	const rows = []
	function visit(nodes) {
		for (const node of nodes) {
			rows.push({ ...node, type: 'folder', key: `folder:${node.path}` })
			if (!isExpanded(node.path)) continue
			visit(node.children)
			for (const file of node.files) rows.push({ type: 'file', key: `file:${file.name}`, file, depth: node.depth + 1 })
		}
	}
	visit(groups)
	return rows
}
