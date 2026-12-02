"""Civil calendar conversion and explicit, date-only traditional Yunqi context.

Only calendar APIs are used from lunar-python; no four-pillars/fortune APIs.
Term times use the library's UTC+8 convention. An unknown birth time on a
transition date must not be silently replaced with midnight or noon.
"""

from datetime import date, datetime, time, timedelta, timezone
from functools import lru_cache

from lunar_python import Lunar, LunarMonth, Solar

from .schemas import BirthDateInput

CHINA_TIME = timezone(timedelta(hours=8))
VERSION = "dahan-six-qi-v1"
TERMS = ("大寒", "春分", "小满", "大暑", "秋分", "小雪", "DA_HAN")
PHASES = ("初之气", "二之气", "三之气", "四之气", "五之气", "终之气")
MAIN_QI = ("厥阴风木", "少阴君火", "少阳相火", "太阴湿土", "阳明燥金", "太阳寒水")
GUEST_QI = ("厥阴风木", "少阴君火", "太阴湿土", "少阳相火", "阳明燥金", "太阳寒水")
GOVERNING_QI = ("少阴君火", "太阴湿土", "少阳相火", "阳明燥金", "太阳寒水", "厥阴风木")


@lru_cache(maxsize=256)
def term_boundaries(year: int) -> tuple[datetime, ...]:
    """Cache public astronomical year data only, never a person's date/context."""
    table = Solar.fromYmd(year, 7, 1).getLunar().getJieQiTable()
    return tuple(
        datetime.strptime(table[name].toYmdHms(), "%Y-%m-%d %H:%M:%S").replace(
            tzinfo=CHINA_TIME
        )
        for name in TERMS
    )


def _at(instant: datetime) -> dict:
    year = instant.year
    if instant < term_boundaries(year)[0]:
        year -= 1
    boundaries = term_boundaries(year)
    phase = next(index for index in range(6) if instant < boundaries[index + 1])
    stem, branch = (year - 4) % 10, (year - 4) % 12
    governing = GOVERNING_QI[branch % 6]
    guest_index = GUEST_QI.index(governing)
    return {
        "year": year,
        "ganzhi": "甲乙丙丁戊己庚辛壬癸"[stem] + "子丑寅卯辰巳午未申酉戌亥"[branch],
        "annualMovement": ("土", "金", "水", "木", "火")[stem % 5] + "运",
        "movementStrength": "太过" if stem % 2 == 0 else "不及",
        "governingQi": governing,
        "earthQi": GUEST_QI[(guest_index + 3) % 6],
        "phase": PHASES[phase],
        "mainQi": MAIN_QI[phase],
        "guestQi": GUEST_QI[(guest_index + phase - 2) % 6],
        "startDate": boundaries[phase].date().isoformat(),
        "endDate": boundaries[phase + 1].date().isoformat(),
    }


def yunqi_for_date(day: date) -> dict:
    before = _at(datetime.combine(day, time.min, CHINA_TIME))
    after = _at(datetime.combine(day, time.max, CHINA_TIME))
    boundary = before != after
    return {
        "version": VERSION,
        "timezone": "Asia/Shanghai",
        "boundaryDay": boundary,
        "candidates": [before, after] if boundary else [before],
    }


def current_yunqi() -> dict:
    return {
        "version": VERSION,
        "timezone": "Asia/Shanghai",
        "boundaryDay": False,
        "candidates": [_at(datetime.now(CHINA_TIME))],
    }


def birth_profile(payload: BirthDateInput, *, today: date | None = None) -> dict:
    """Reject invalid dates before conversion; never normalize an impossible day."""
    try:
        if payload.calendar == "solar":
            if payload.is_leap_month:
                raise ValueError("Gregorian dates cannot select a lunar leap month.")
            day = date(payload.year, payload.month, payload.day)
            lunar = Solar.fromYmd(day.year, day.month, day.day).getLunar()
        else:
            month = -payload.month if payload.is_leap_month else payload.month
            lunar_month = LunarMonth.fromYm(payload.year, month)
            if lunar_month is None or payload.day > lunar_month.getDayCount():
                raise ValueError("This lunar month or day does not exist.")
            lunar = Lunar.fromYmd(payload.year, month, payload.day)
            day = date.fromisoformat(lunar.getSolar().toYmd())
    except (ValueError, TypeError, IndexError) as error:
        raise ValueError("Invalid calendar date or lunar leap month.") from error
    if not date(1901, 1, 1) <= day <= (today or datetime.now(CHINA_TIME).date()):
        raise ValueError("Birth date must be from 1901 through today (UTC+8).")
    return {
        "input": payload.model_dump(by_alias=True),
        "solarDate": day.isoformat(),
        "lunarDate": (
            f"{lunar.getYear()}年{lunar.getMonthInChinese()}月{lunar.getDayInChinese()}"
        ),
        "yunqi": yunqi_for_date(day),
    }
