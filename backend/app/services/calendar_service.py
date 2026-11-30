"""
Calendar Service — iCal (.ics) export for study plans
Compatible with Google Calendar, Apple Calendar, and Outlook
"""
from datetime import datetime, timedelta, timezone, date
from typing import Optional
import logging

from sqlalchemy.orm import Session
from app.models.study_plan import StudyPlan
from app.models.study_session import StudySession
from app.models.user import User

logger = logging.getLogger(__name__)

# Multilingual day-of-week mapping (Monday = 0)
DAY_MAP = {
    "monday": 0, "mon": 0, "lundi": 0, "lun": 0, "montag": 0, "mo": 0,
    "tuesday": 1, "tue": 1, "mardi": 1, "mar": 1, "dienstag": 1, "di": 1,
    "wednesday": 2, "wed": 2, "mercredi": 2, "mer": 2, "mittwoch": 2, "mi": 2,
    "thursday": 3, "thu": 3, "jeudi": 3, "jeu": 3, "donnerstag": 3, "do": 3,
    "friday": 4, "fri": 4, "vendredi": 4, "ven": 4, "freitag": 4, "fr": 4,
    "saturday": 5, "sat": 5, "samedi": 5, "sam": 5, "samstag": 5, "sa": 5,
    "sunday": 6, "sun": 6, "dimanche": 6, "dim": 6, "sonntag": 6, "so": 6,
}


def _fold_ical_line(line: str, limit: int = 75) -> str:
    """
    Fold a single iCalendar content line per RFC 5545 Section 3.1.
    Lines longer than 75 octets (UTF-8 bytes) are split using CRLF + single space,
    never splitting in the middle of a multi-byte UTF-8 character.
    """
    raw = line.replace("\r\n", "").replace("\r", "").replace("\n", "")
    if len(raw.encode("utf-8")) <= limit:
        return raw

    parts: list[str] = []
    current = ""
    max_bytes = limit
    for ch in raw:
        ch_bytes = len(ch.encode("utf-8"))
        if len(current.encode("utf-8")) + ch_bytes > max_bytes:
            parts.append(current)
            current = ch
            # Subsequent folded lines start with a 1-byte leading space
            max_bytes = limit - 1
        else:
            current += ch
    if current:
        parts.append(current)
    return "\r\n ".join(parts)


def _escape_ical_text(text: str) -> str:
    """Escape special characters for RFC 5545 TEXT values."""
    cleaned = str(text or "").replace("\r\n", "\n").replace("\r", "\n")
    return (
        cleaned.replace("\\", "\\\\")
        .replace(",", "\\,")
        .replace(";", "\\;")
        .replace("\n", "\\n")
    )


class CalendarService:
    """Service for generating iCalendar (.ics) files"""

    def __init__(self, db: Session):
        self.db = db

    def generate_ics(self, plan_id: str, user: User) -> str:
        """
        Generate an .ics file for a given study plan.

        Args:
            plan_id: Study plan UUID (plan_id field)
            user: Authenticated user

        Returns:
            iCalendar (.ics) content as a string

        Raises:
            ValueError: If the plan is not found
        """
        plan = self.db.query(StudyPlan).filter(
            StudyPlan.plan_id == plan_id,
            StudyPlan.user_id == user.id
        ).first()

        if not plan:
            raise ValueError(f"Plan d'étude {plan_id} introuvable")

        sessions = self.db.query(StudySession).filter(
            StudySession.study_plan_id == plan.id
        ).all()

        # Determine week start date and normalize to Monday
        raw_start: date = plan.week_start if hasattr(plan, "week_start") and plan.week_start else date.today()
        if isinstance(raw_start, datetime):
            raw_start = raw_start.date()
        week_start: date = raw_start - timedelta(days=raw_start.weekday())

        cal_name = _escape_ical_text(f"Study Plan - Week of {week_start.strftime('%Y-%m-%d')}")
        lines = [
            "BEGIN:VCALENDAR",
            "VERSION:2.0",
            "PRODID:-//AI Study Planner//EN",
            "CALSCALE:GREGORIAN",
            "METHOD:PUBLISH",
            f"X-WR-CALNAME:{cal_name}",
            "X-WR-TIMEZONE:Europe/Paris",
            "BEGIN:VTIMEZONE",
            "TZID:Europe/Paris",
            "BEGIN:DAYLIGHT",
            "TZOFFSETFROM:+0100",
            "TZOFFSETTO:+0200",
            "TZNAME:CEST",
            "DTSTART:19700329T020000",
            "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU",
            "END:DAYLIGHT",
            "BEGIN:STANDARD",
            "TZOFFSETFROM:+0200",
            "TZOFFSETTO:+0100",
            "TZNAME:CET",
            "DTSTART:19701025T030000",
            "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
            "END:STANDARD",
            "END:VTIMEZONE",
        ]

        for session in sessions:
            event_lines = self._session_to_vevent(session, week_start, user)
            lines.extend(event_lines)

        lines.append("END:VCALENDAR")
        folded = [_fold_ical_line(line) for line in lines]
        return "\r\n".join(folded) + "\r\n"

    def _session_to_vevent(
        self,
        session: StudySession,
        week_start: date,
        user: User,
    ) -> list[str]:
        """Convert a study session into an iCal VEVENT block."""
        try:
            # Resolve exact date from day of the week (case-insensitive, multilingual)
            day_key = str(session.day or "monday").strip().lower()
            day_offset = DAY_MAP.get(day_key, 0)
            session_date = week_start + timedelta(days=day_offset)

            # Parse times — start_time/end_time are Python time objects
            st = session.start_time
            et = session.end_time
            if hasattr(st, 'hour'):
                sh, sm = st.hour, st.minute
                eh, em = et.hour, et.minute
            else:
                # Fallback if string "HH:MM" or "HH:MM:SS"
                st_parts = str(st).split(":")
                et_parts = str(et).split(":")
                sh, sm = int(st_parts[0]), int(st_parts[1])
                eh, em = int(et_parts[0]), int(et_parts[1])

            # Subject name and task type
            subject_name = session.subject.name if session.subject else "Study Session"
            task_type = getattr(session, "task_type", None) or "Study"

            summary = _escape_ical_text(f"{subject_name} - {task_type}")
            notes = getattr(session, "notes", None)
            desc_lines = [
                f"Subject: {subject_name}",
                f"Type: {task_type}",
            ]
            if notes:
                desc_lines.append(f"Notes: {notes}")
            desc_lines.append("Plan: AI Study Planner")
            description = _escape_ical_text("\n".join(desc_lines))

            uid = f"session-{session.id}-plan-{session.study_plan_id}@aiplanner.local"
            now_stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")

            # Use local datetime matching VTIMEZONE Europe/Paris
            dt_start_local = datetime(
                session_date.year, session_date.month, session_date.day,
                sh, sm, 0
            )
            dt_end_local = datetime(
                session_date.year, session_date.month, session_date.day,
                eh, em, 0
            )
            # Ensure DTEND is strictly after DTSTART (required by Google Calendar)
            if dt_end_local <= dt_start_local:
                if eh == 0 and em == 0:
                    dt_end_local = dt_end_local + timedelta(days=1)
                else:
                    dt_end_local = dt_start_local + timedelta(hours=1)

            dt_start_str = dt_start_local.strftime("%Y%m%dT%H%M%S")
            dt_end_str = dt_end_local.strftime("%Y%m%dT%H%M%S")

            return [
                "BEGIN:VEVENT",
                f"UID:{uid}",
                f"DTSTAMP:{now_stamp}",
                f"DTSTART;TZID=Europe/Paris:{dt_start_str}",
                f"DTEND;TZID=Europe/Paris:{dt_end_str}",
                f"SUMMARY:{summary}",
                f"DESCRIPTION:{description}",
                "STATUS:CONFIRMED",
                "SEQUENCE:0",
                "TRANSP:OPAQUE",
                "END:VEVENT",
            ]
        except Exception as exc:
            logger.warning(f"Impossible de convertir la session {session.id}: {exc}")
            return []

    @staticmethod
    def build_google_calendar_url(
        title: str,
        start_dt: datetime,
        end_dt: datetime,
        description: str = "",
        location: str = "",
    ) -> str:
        """
        Generate a Google Calendar deep-link to pre-fill event creation.
        Format: https://calendar.google.com/calendar/render?action=TEMPLATE&...
        """
        fmt = "%Y%m%dT%H%M%S"
        dates = f"{start_dt.strftime(fmt)}/{end_dt.strftime(fmt)}"
        import urllib.parse
        params = {
            "action": "TEMPLATE",
            "text": title,
            "dates": dates,
            "details": description,
            "location": location,
        }
        query = urllib.parse.urlencode({k: v for k, v in params.items() if v})
        return f"https://calendar.google.com/calendar/render?{query}"
