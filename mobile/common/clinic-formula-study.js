import { FORMULA_LESSONS, formulaById } from './clinic-formulas.js'
export const FORMULA_STUDY_KEY = 'shunhe_clinic_formula_learning_v1'
export const freshFormulaStudy = () => ({ version: 1, lastId: '', lessons: {} })
const validChoice = (lesson, answer) => typeof answer === 'string' && lesson.question.choices.some(item => item.id === answer)
export function restoreFormulaStudy(value) {
 const next = freshFormulaStudy()
 if (!value || value.version !== 1 || !value.lessons || typeof value.lessons !== 'object' || Array.isArray(value.lessons)) return next
 for (const lesson of FORMULA_LESSONS) {
  const saved = Object.prototype.hasOwnProperty.call(value.lessons, lesson.id) && value.lessons[lesson.id]
  if (!saved || !['read', 'practice'].includes(saved.page)) continue
  const answer = validChoice(lesson, saved.answer) ? saved.answer : ''
  next.lessons[lesson.id] = { page: saved.page, answer, learned: saved.learned === true || answer === lesson.question.answer }
 }
 if (typeof value.lastId === 'string' && Object.prototype.hasOwnProperty.call(next.lessons, value.lastId)) next.lastId = value.lastId
 return next
}
export function openFormulaLesson(state, id) {
 if (!formulaById(id)) return state
 const existing = state.lessons[id]
 if (state.lastId === id && existing) return state
 return { ...state, lastId: id, lessons: { ...state.lessons, [id]: existing || { page: 'read', answer: '', learned: false } } }
}
export function turnFormulaPage(state, id, page) {
 if (!formulaById(id) || !['read', 'practice'].includes(page)) return state
 const next = openFormulaLesson(state, id), saved = next.lessons[id]
 if (saved.page === page) return next
 return { ...next, lessons: { ...next.lessons, [id]: { ...saved, page } } }
}
export function answerFormulaLesson(state, id, answer) {
 const lesson = formulaById(id), saved = state.lessons[id]
 if (!lesson || state.lastId !== id || !saved || saved.page !== 'practice' || saved.answer || !validChoice(lesson, answer)) return state
 return { ...state, lessons: { ...state.lessons, [id]: { ...saved, answer, learned: saved.learned || answer === lesson.question.answer } } }
}
export function retryFormulaLesson(state, id) {
 if (!formulaById(id) || state.lastId !== id || !state.lessons[id]?.answer) return state
 return { ...state, lessons: { ...state.lessons, [id]: { ...state.lessons[id], answer: '' } } }
}
export const formulaLearnedCount = state => FORMULA_LESSONS.filter(item => state.lessons[item.id]?.learned).length
export const nextFormulaLesson = state => FORMULA_LESSONS.find(item => !state.lessons[item.id]?.learned) || null
