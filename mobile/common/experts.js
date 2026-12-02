import { tr } from './i18n.js'

export const EXPERT_IDS = ['integrative', 'healing', 'frontier']

export function expertName(id) {
	const names = {
		integrative: ['中医专家', 'TCM Expert'],
		healing: ['心灵疗愈专家', 'Emotional Healing Expert'],
		frontier: ['前沿医学专家', 'Frontier Medicine Expert']
	}
	return names[id] ? tr(...names[id]) : tr('未知专家', 'Unknown expert')
}

export function libraryName(library) {
	const names = {
		nihaixia: ['倪海厦中医知识库', 'Nihaixia TCM Library'],
		healing: ['心灵疗愈知识库', 'Emotional Healing Library'],
		frontier: ['前沿医学知识库', 'Frontier Medicine Library']
	}
	return names[library.id] ? tr(...names[library.id]) : library.name
}
