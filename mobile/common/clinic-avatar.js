const AGE_BANDS = ['child', 'youth', 'middle', 'older']
const GENDERS = ['male', 'female']

/** Use completed civil years in UTC+8, independently of the device timezone. */
export function clinicAge(solarDate, now = new Date()) {
 if (typeof solarDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(solarDate) || !(now instanceof Date) || !Number.isFinite(now.getTime())) return null
 const [year, month, day] = solarDate.split('-').map(Number)
 const birth = new Date(Date.UTC(year, month - 1, day))
 if (year < 1901 || birth.getUTCFullYear() !== year || birth.getUTCMonth() !== month - 1 || birth.getUTCDate() !== day) return null
 const today = new Date(now.getTime() + 8 * 60 * 60 * 1000)
 const currentYear = today.getUTCFullYear(), currentMonth = today.getUTCMonth() + 1, currentDay = today.getUTCDate()
 const beforeBirthday = currentMonth < month || (currentMonth === month && currentDay < day)
 const age = currentYear - year - Number(beforeBirthday)
 return age < 0 ? null : age
}

/** Reduce the private envelope immediately; never put it in a game save. */
export function clinicAppearance(birth, now = new Date()) {
 const age = clinicAge(birth?.solarDate, now), gender = birth?.input?.gender
 if (age === null || !GENDERS.includes(gender)) return null
 return { ageBand: age < 15 ? 'child' : age < 30 ? 'youth' : age <= 55 ? 'middle' : 'older', gender }
}

/** Nine profile rows share five rank columns in one local, uploadable atlas. */
export function clinicAvatar(appearance, level) {
 const band = AGE_BANDS.indexOf(appearance?.ageBand), gender = GENDERS.indexOf(appearance?.gender)
 const row = band < 0 || gender < 0 ? 0 : 1 + band * 2 + gender
 const column = Number.isInteger(level) ? Math.min(4, Math.max(0, level - 1)) : 0
 return { src: '/static/clinic/avatars.jpg', row, column, style: { left: `${-100 * column}%`, top: `${-100 * row}%` } }
}
