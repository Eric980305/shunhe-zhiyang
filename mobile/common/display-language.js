/** Keep job admission and pending display consistent for supported Chinese/English text. */
export function needsDisplayTranslation(text = '', locale) {
	const hasChinese = /[\u3400-\u9fff]/.test(text)
	return locale === 'en-US' ? hasChinese : /[a-z]/i.test(text) && !hasChinese
}
