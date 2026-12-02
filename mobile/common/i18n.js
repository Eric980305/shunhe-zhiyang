import { reactive } from 'vue'

const STORAGE_KEY = 'qihe_zhiyang_locale'
const storedLocale = uni.getStorageSync(STORAGE_KEY)
const systemLocale = uni.getLocale().toLowerCase()

export const localeState = reactive({
	current: storedLocale === 'en-US' || storedLocale === 'zh-CN'
		? storedLocale
		: systemLocale.startsWith('en') ? 'en-US' : 'zh-CN'
})

const navigation = [
	{ zh: '问诊', en: 'Consult' },
	{ zh: '学习', en: 'Learn' },
	{ zh: '小馆', en: 'Clinic' },
	{ zh: '商城', en: 'Store' },
	{ zh: '我的', en: 'Profile' }
]

const pageTitles = {
	'pages/index/index': { zh: '专家问诊', en: 'Consultation' },
	'pages/learning/learning': { zh: '学习', en: 'Learning' },
	'pages/learning/stage': { zh: '学习路径', en: 'Learning path' },
	'pages/learning/player': { zh: '视频学习', en: 'Video learning' },
	'pages/learning/history': { zh: '我的学习记录', en: 'My learning history' },
	'pages/clinic/clinic': { zh: '知养小馆', en: 'Mini Clinic' },
	'pages/casebook/casebook': { zh: '医案簿', en: 'Casebook' },
	'pages/seasonal/seasonal': { zh: '四季食补', en: 'Seasonal food' },
	'pages/store/store': { zh: '健康商城', en: 'Health Store' },
	'pages/profile/profile': { zh: '我的', en: 'Profile' },
	'pages/profile/edit': { zh: '头像与昵称', en: 'Avatar & nickname' },
	'pages/support/support': { zh: '联系客服', en: 'Customer support' },
	'pages/birth/birth': { zh: '性别与出生信息', en: 'Gender & birth date' },
	'pages/yunqi/yunqi': { zh: '五运六气', en: 'Yunqi' },
	'pages/health/health': { zh: '我的健康画像', en: 'My health profile' },
	'pages/history/history': { zh: '我的咨询', en: 'My consultations' },
	'pages/library/library': { zh: '专家知识库', en: 'Expert libraries' }
}

export function tr(chinese, english) {
	return localeState.current === 'en-US' ? english : chinese
}

export function syncPlatformLanguage() {
	if (typeof getCurrentPages !== 'function') {
		return
	}

	const pages = getCurrentPages()
	const currentPage = pages[pages.length - 1]
	const tabPages = ['pages/index/index', 'pages/learning/learning', 'pages/clinic/clinic', 'pages/store/store', 'pages/profile/profile']
	if (currentPage && tabPages.includes(currentPage.route)) {
		navigation.forEach((item, index) => {
			uni.setTabBarItem({ index, text: tr(item.zh, item.en) })
		})
	}
	const title = currentPage ? pageTitles[currentPage.route] : null

	if (title) {
		uni.setNavigationBarTitle({ title: tr(title.zh, title.en) })
	}
}

export function toggleLocale() {
	localeState.current = localeState.current === 'zh-CN' ? 'en-US' : 'zh-CN'
	uni.setStorageSync(STORAGE_KEY, localeState.current)
	syncPlatformLanguage()
}
