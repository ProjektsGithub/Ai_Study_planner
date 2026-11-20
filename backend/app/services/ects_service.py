"""
ECTS Service
============

Calculates ECTS progression (obtained, required, remaining, percentage)
for a student based on their validated grades and their cursus from the
Super Admin Platform.

All returned float values are rounded to 2 decimal places (Requirement 3.8).
"""
from __future__ import annotations

import logging
from datetime import datetime
from typing import Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.ects_progress import ECTSProgress
from app.models.grade import Grade
from app.models.student_profile import StudentProfile
from app.models.student_course_enrollment import StudentCourseEnrollment
from app.models.course import Course
from app.models.semester import Semester
from app.schemas.ects_progress import (
    ECTSProgressionResponse,
    ECTSSemesterBreakdown,
    ECTSProgressWithBreakdown,
)
from app.schemas.grade import ValidationStatus
import app.services.super_admin_client as client

logger = logging.getLogger(__name__)


class ECTSService:
    """Calculates and caches ECTS progression for students."""

    # ------------------------------------------------------------------
    # Internal helper: combine catalog courses, enrollments, and grades
    # ------------------------------------------------------------------

    def _build_semester_course_map(self, db: Session, user_id: int) -> Dict[int, List[dict]]:
        """
        Build a per-semester map of courses for the student's cursus,
        combining catalog courses, StudentCourseEnrollment statuses, and Grades.
        """
        profile = (
            db.query(StudentProfile)
            .filter(StudentProfile.user_id == user_id)
            .first()
        )
        current_sem = profile.current_semester if profile and profile.current_semester else 1
        retake_sems = set(profile.retake_semesters or []) if profile else set()

        # Load student's grades indexed by normalized subject name / semester
        all_grades = db.query(Grade).filter(Grade.user_id == user_id).all()
        grades_by_sem: Dict[int, List[Grade]] = {}
        for g in all_grades:
            if g.semester is not None:
                grades_by_sem.setdefault(g.semester, []).append(g)

        # Load student's enrollments indexed by course_id
        enrollments = (
            db.query(StudentCourseEnrollment)
            .filter(StudentCourseEnrollment.user_id == user_id)
            .all()
        )
        enrollment_by_course: Dict[int, StudentCourseEnrollment] = {
            e.course_id: e for e in enrollments
        }

        sem_map: Dict[int, List[dict]] = {}

        if profile and profile.cursus_id:
            semesters = (
                db.query(Semester)
                .filter(
                    Semester.academic_track_id == profile.cursus_id,
                    Semester.is_deleted == False,
                )
                .order_by(Semester.semester_number)
                .all()
            )
            for sem in semesters:
                sem_num = sem.semester_number
                courses = (
                    db.query(Course)
                    .filter(
                        Course.semester_id == sem.id,
                        Course.is_deleted == False,
                    )
                    .order_by(Course.name)
                    .all()
                )
                sem_grades = grades_by_sem.get(sem_num, [])
                sem_items: List[dict] = []
                for c in courses:
                    enr = enrollment_by_course.get(c.id)
                    # Try matching a grade by course/subject name if any
                    matched_grade = next(
                        (
                            g
                            for g in sem_grades
                            if getattr(g, "subject", None)
                            and g.subject
                            and g.subject.name
                            and g.subject.name.strip().lower() == c.name.strip().lower()
                        ),
                        None,
                    )

                    # Determine effective validation status
                    if matched_grade and matched_grade.validation_status == ValidationStatus.VALIDATED.value:
                        v_status = "validated"
                    elif enr and enr.status == "validated":
                        v_status = "validated"
                    elif enr and enr.status == "retake":
                        v_status = "failed"
                    elif matched_grade and matched_grade.validation_status == ValidationStatus.FAILED.value:
                        v_status = "failed"
                    elif enr and enr.status in ("in_progress", "optional"):
                        v_status = "in_progress"
                    elif sem_num < current_sem and sem_num not in retake_sems:
                        # Completed earlier semester not in retake
                        v_status = "validated"
                    elif sem_num == current_sem:
                        v_status = "in_progress"
                    else:
                        v_status = "not_started"

                    sem_items.append(
                        {
                            "id": f"course-{c.id}",
                            "course_id": c.id,
                            "name": c.name,
                            "code": c.code,
                            "semester_number": sem_num,
                            "ects_credits": float(c.ects_credits) if c.ects_credits is not None else 0.0,
                            "coefficient": float(c.coefficient) if c.coefficient is not None else 1.0,
                            "validation_status": v_status,
                            "grade": float(matched_grade.score) if matched_grade and matched_grade.score is not None else None,
                        }
                    )
                sem_map[sem_num] = sem_items

        return sem_map

    def get_semester_courses(self, db: Session, user_id: int) -> List[dict]:
        """Return flat list of cursus courses across all semesters with validation status."""
        sem_map = self._build_semester_course_map(db, user_id)
        result: List[dict] = []
        for sem_num in sorted(sem_map.keys()):
            result.extend(sem_map[sem_num])
        return result

    # ------------------------------------------------------------------
    # Core calculations
    # ------------------------------------------------------------------

    def calculate_ects_obtained(self, db: Session, user_id: int) -> float:
        """
        Sum ECTS credits from all validated courses for a student
        (combines validated Grades + validated cursus/enrollment courses without double-counting).

        Requirements: 3.1
        """
        sem_map = self._build_semester_course_map(db, user_id)
        if sem_map:
            total = sum(
                item["ects_credits"]
                for items in sem_map.values()
                for item in items
                if item["validation_status"] == "validated" and item["ects_credits"]
            )
            return round(total, 2)

        validated_grades = (
            db.query(Grade)
            .filter(
                Grade.user_id == user_id,
                Grade.validation_status == ValidationStatus.VALIDATED.value,
                Grade.ects_credits.isnot(None),
            )
            .all()
        )
        total = sum(g.ects_credits for g in validated_grades if g.ects_credits)
        return round(total, 2)

    def get_ects_required(self, db: Session, cursus_id: int) -> Optional[float]:
        """
        Fetch total ECTS required for graduation from Super Admin Platform.

        Requirements: 3.2
        """
        total = client.fetch_total_ects_for_cursus(db, cursus_id)
        return round(total, 2) if total is not None else None

    def calculate_progression(
        self, db: Session, user_id: int
    ) -> ECTSProgressionResponse:
        """
        Calculate full ECTS progression and persist result.

        Returns:
            ECTSProgressionResponse with 2-decimal precision on all floats.

        Requirements: 3.1, 3.2, 3.3, 3.4, 3.7, 3.8
        """
        from app.models.student_profile import StudentProfile

        # Fetch student cursus_id to get required ECTS
        profile = (
            db.query(StudentProfile)
            .filter(StudentProfile.user_id == user_id)
            .first()
        )
        cursus_id = profile.cursus_id if profile else None

        ects_obtained = self.calculate_ects_obtained(db, user_id)
        ects_required = 0.0
        if cursus_id:
            req = self.get_ects_required(db, cursus_id)
            ects_required = req if req is not None else 0.0

        ects_remaining = max(0.0, ects_required - ects_obtained)
        progression_percentage = (
            round((ects_obtained / ects_required) * 100, 2)
            if ects_required > 0
            else 0.0
        )

        # Persist / update the cached ECTSProgress record
        now = datetime.utcnow()
        record = (
            db.query(ECTSProgress)
            .filter(ECTSProgress.user_id == user_id)
            .first()
        )
        if record:
            record.ects_obtained = ects_obtained
            record.ects_required = ects_required
            record.ects_remaining = round(ects_remaining, 2)
            record.progression_percentage = progression_percentage
            record.last_calculated_at = now
        else:
            record = ECTSProgress(
                user_id=user_id,
                ects_obtained=ects_obtained,
                ects_required=ects_required,
                ects_remaining=round(ects_remaining, 2),
                progression_percentage=progression_percentage,
                last_calculated_at=now,
            )
            db.add(record)

        db.commit()
        db.refresh(record)

        logger.info(
            "[ECTSService] Progression for user=%d: %.2f/%.2f (%.2f%%)",
            user_id, ects_obtained, ects_required, progression_percentage,
        )
        return ECTSProgressionResponse(
            user_id=user_id,
            ects_obtained=ects_obtained,
            ects_required=ects_required,
            ects_remaining=round(ects_remaining, 2),
            progression_percentage=progression_percentage,
            last_calculated_at=now,
        )

    def get_progression(self, db: Session, user_id: int) -> ECTSProgressionResponse:
        """
        Return fresh ECTS progression so validated enrollments and semester changes
        are reflected immediately.

        Requirements: 3.1–3.4, 3.8
        """
        return self.calculate_progression(db, user_id)

    # ------------------------------------------------------------------
    # Semester breakdown
    # ------------------------------------------------------------------

    def calculate_ects_per_semester(
        self, db: Session, user_id: int
    ) -> List[ECTSSemesterBreakdown]:
        """
        Calculate ECTS obtained and remaining per semester.

        Uses cursus catalog courses enriched with enrollments & grades when available,
        falling back to Grade records otherwise.

        Requirements: 3.5, 3.6
        """
        sem_map = self._build_semester_course_map(db, user_id)
        if sem_map:
            breakdown: List[ECTSSemesterBreakdown] = []
            for sem_num in sorted(sem_map.keys()):
                items = sem_map[sem_num]
                ects_obtained = round(
                    sum(
                        item["ects_credits"]
                        for item in items
                        if item["validation_status"] == "validated" and item["ects_credits"]
                    ),
                    2,
                )
                ects_total = round(
                    sum(item["ects_credits"] for item in items if item["ects_credits"]),
                    2,
                ) or 30.0
                ects_remaining = round(max(0.0, ects_total - ects_obtained), 2)
                progression = (
                    round((ects_obtained / ects_total) * 100, 2)
                    if ects_total > 0
                    else 0.0
                )
                breakdown.append(
                    ECTSSemesterBreakdown(
                        semester=sem_num,
                        ects_obtained=ects_obtained,
                        ects_required=ects_total,
                        ects_remaining=ects_remaining,
                        progression_percentage=progression,
                    )
                )
            return breakdown

        all_grades = (
            db.query(Grade)
            .filter(Grade.user_id == user_id, Grade.semester.isnot(None))
            .all()
        )

        # Group grades by semester
        by_semester: Dict[int, List[Grade]] = {}
        for g in all_grades:
            if g.semester is not None:
                by_semester.setdefault(g.semester, []).append(g)

        breakdown: List[ECTSSemesterBreakdown] = []
        for sem_num in sorted(by_semester.keys()):
            grades = by_semester[sem_num]
            ects_obtained = round(
                sum(
                    g.ects_credits
                    for g in grades
                    if g.validation_status == ValidationStatus.VALIDATED.value
                    and g.ects_credits
                ),
                2,
            )
            ects_total = round(
                sum(g.ects_credits for g in grades if g.ects_credits), 2
            )
            ects_remaining = round(max(0.0, ects_total - ects_obtained), 2)
            progression = (
                round((ects_obtained / ects_total) * 100, 2)
                if ects_total > 0
                else 0.0
            )
            breakdown.append(
                ECTSSemesterBreakdown(
                    semester=sem_num,
                    ects_obtained=ects_obtained,
                    ects_required=ects_total,
                    ects_remaining=ects_remaining,
                    progression_percentage=progression,
                )
            )
        return breakdown

    def get_full_progression(self, db: Session, user_id: int) -> ECTSProgressWithBreakdown:
        """Return ECTS progression with per-semester breakdown."""
        base = self.get_progression(db, user_id)
        breakdown = self.calculate_ects_per_semester(db, user_id)
        return ECTSProgressWithBreakdown(
            **base.model_dump(),
            semester_breakdown=breakdown,
        )


# Module-level singleton
ects_service = ECTSService()
