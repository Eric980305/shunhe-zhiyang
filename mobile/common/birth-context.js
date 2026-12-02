const qiNames = ['厥阴风木', '少阴君火', '少阳相火', '太阴湿土', '阳明燥金', '太阳寒水']
const phases = ['初之气', '二之气', '三之气', '四之气', '五之气', '终之气']
const isoDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
const lunarMonths = ['正月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '冬月', '腊月']
const lunarDays = ['初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十', '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十', '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十']
export const birthMonthLabel = (calendar, month) => calendar === 'lunar' ? lunarMonths[month - 1] || '' : String(month)
export const birthDayLabel = (calendar, day) => calendar === 'lunar' ? lunarDays[day - 1] || '' : String(day)
export const genderSymbol = gender => gender === 'male' ? '♂' : gender === 'female' ? '♀' : ''
export function validYunqi(value) {
 return !!value && value.version === 'dahan-six-qi-v1' && value.timezone === 'Asia/Shanghai' && typeof value.boundaryDay === 'boolean' &&
  Array.isArray(value.candidates) && value.candidates.length === (value.boundaryDay ? 2 : 1) && value.candidates.every(item =>
   item && Number.isSafeInteger(item.year) && item.year >= 1900 && item.year <= 2100 && typeof item.ganzhi === 'string' && /^[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]$/.test(item.ganzhi) &&
   ['木运', '火运', '土运', '金运', '水运'].includes(item.annualMovement) && ['太过', '不及'].includes(item.movementStrength) && phases.includes(item.phase) &&
   ['governingQi', 'earthQi', 'mainQi', 'guestQi'].every(key => qiNames.includes(item[key])) && isoDate(item.startDate) && isoDate(item.endDate) && item.startDate < item.endDate)
}
export function birthDraft(calendar, year, month, day, leap) {
 if (!['solar', 'lunar'].includes(calendar) || !/^\d{4}$/.test(String(year)) || !/^\d{1,2}$/.test(String(month)) || !/^\d{1,2}$/.test(String(day))) return null
 const value = { calendar, year: Number(year), month: Number(month), day: Number(day), isLeapMonth: calendar === 'lunar' && leap === true }
 return value.year >= 1900 && value.year <= 2100 && value.month >= 1 && value.month <= 12 && value.day >= 1 && value.day <= (calendar === 'lunar' ? 30 : 31) ? value : null
}
/** Do not cache this envelope: it contains an owner's civil birth date. */
export function validBirthEnvelope(value, preview = false) {
 if (!value || !Object.prototype.hasOwnProperty.call(value, 'birthProfile') || (!preview && !validYunqi(value.currentYunqi))) return false
 if (value.gender !== undefined && !['male', 'female', 'unspecified'].includes(value.gender)) return false
 const birth = value.birthProfile
 if (birth === null) return !preview
 const input = birth && birth.input
 return !!input && typeof input.isLeapMonth === 'boolean' && [input.year, input.month, input.day].every(Number.isSafeInteger) &&
  (input.gender === undefined || ['male', 'female', 'unspecified'].includes(input.gender)) &&
  !!birthDraft(input.calendar, input.year, input.month, input.day, input.isLeapMonth) && !(input.calendar === 'solar' && input.isLeapMonth) &&
  isoDate(birth.solarDate) && typeof birth.lunarDate === 'string' && birth.lunarDate.length <= 30 && validYunqi(birth.yunqi)
}
