"""
Deterministic Planning Engine

This service constructs valid time slots, calculates subject priorities,
and eliminates conflicts before AI generation.

Task 28.1: Extended to enrich planning_data with academic context
(failed courses, ECTS progression, priority scores, upcoming exams)
from AIContextService before passing to AIService.
"""
import logging
from typing import List, Dict, Any, Optional
from datetime import datetime, date, time, timedelta
from sqlalchemy.orm import Session
from app.models.subject import Subject
from app.models.availability import Availability
from app.models.constraint import Constraint
from app.models.student_profile import StudentProfile
from app.models.class_schedule import ClassSchedule
from app.models.study_program import StudyProgram
from app.models.semester import Semester
from app.models.course import Course
from app.models.student_course_enrollment import StudentCourseEnrollment

logger = logging.getLogger(__name__)


class TimeSlot:
    """Represents a time slot for study sessions"""
    
    def __init__(self, day: str, start_time: time, end_time: time):
        self.day = day
        self.start_time = start_time
        self.end_time = end_time
        self.duration_minutes = self._calculate_duration()
    
    def _calculate_duration(self) -> int:
        """Calculate duration in minutes"""
        start_dt = datetime.combine(date.today(), self.start_time)
        end_dt = datetime.combine(date.today(), self.end_time)
        return int((end_dt - start_dt).total_seconds() / 60)
    
    def overlaps_with(self, other: 'TimeSlot') -> bool:
        """Check if this slot overlaps with another slot on the same day"""
        if self.day != other.day:
            return False
        
        # Check if time ranges overlap
        return (self.start_time < other.end_time and 
                self.end_time > other.start_time)
    
    def to_dict(self) -> Dict[str, Any]:
        """Convert to dictionary"""
        return {
            "day": self.day,
            "start_time": self.start_time.strftime("%H:%M:%S"),
            "end_time": self.end_time.strftime("%H:%M:%S"),
            "duration_minutes": self.duration_minutes
        }
    
    def __repr__(self):
        return f"<TimeSlot({self.day} {self.start_time}-{self.end_time})>"


class SubjectPriority:
    """Represents a subject with calculated priority score"""
    
    def __init__(self, subject: Subject, priority_score: float):
        self.subject = subject
        self.priority_score = priority_score
    
    def to_dict(self) -> Dict[str, Any]:
        """Convert to dictionary"""
        return {
            "subject_id": self.subject.id,
            "subject_name": self.subject.name,
            "priority_score": round(self.priority_score, 2),
            "base_priority": self.subject.priority,
            "difficulty": self.subject.difficulty,
            "target_weekly_hours": self.subject.target_weekly_hours,
            "exam_date": self.subject.exam_date.isoformat() if self.subject.exam_date else None,
            "exam_type": self.subject.exam_type,
            "ects_credits": self.subject.ects_credits,
            "coefficient": self.subject.coefficient,
            "is_mandatory": self.subject.is_mandatory,
            "validation_status": self.subject.validation_status,
            "weekly_class_hours": self.subject.weekly_class_hours,
            "current_progress": self.subject.current_progress,
            "weak_topics": self.subject.weak_topics
        }
    
    def __repr__(self):
        return f"<SubjectPriority({self.subject.name}: {self.priority_score:.2f})>"


class PlanningEngine:
    """
    Deterministic planning engine that prepares data for AI generation.
    
    Responsibilities:
    1. Construct valid time slots from availabilities and constraints
    2. Calculate subject priorities with weighted scoring
    3. Validate and eliminate conflicts
    """
    
    def __init__(self, user_id: int, db: Session):
        self.user_id = user_id
        self.db = db
        self.subjects: List[Subject] = []
        self.availabilities: List[Availability] = []
        self.constraints: List[Constraint] = []
        self.academic_schedules: List[ClassSchedule] = []
        self.valid_slots: List[TimeSlot] = []
        self.subject_priorities: List[SubjectPriority] = []
    
    def load_user_data(self):
        """Load active (in_progress and failed/retake) user subjects and planning data from database"""
        # Only revise subjects that are currently in progress or failed/retake (never validated)
        self.subjects = self.db.query(Subject).filter(
            Subject.user_id == self.user_id,
            Subject.validation_status.in_(["in_progress", "failed"]),
        ).all()
        
        self.availabilities = self.db.query(Availability).filter(
            Availability.user_id == self.user_id
        ).all()
        
        self.constraints = self.db.query(Constraint).filter(
            Constraint.user_id == self.user_id,
            Constraint.active == True
        ).all()

        profile = self.db.query(StudentProfile).filter(StudentProfile.user_id == self.user_id).first()

        # If student has an academic track, ensure subjects match active track only
        if profile and profile.cursus_id:
            sem_numbers = [profile.current_semester] + (profile.retake_semesters or []) if profile.current_semester else []
            valid_sem_ids = [
                s.id for s in self.db.query(Semester.id).filter(
                    Semester.academic_track_id == profile.cursus_id,
                    Semester.semester_number.in_(sem_numbers),
                    Semester.is_deleted == False
                ).all()
            ] if sem_numbers else []

            valid_course_ids = {
                c.id for c in self.db.query(Course.id).filter(
                    Course.semester_id.in_(valid_sem_ids),
                    Course.is_deleted == False
                ).all()
            } if valid_sem_ids else set()

            filtered = [
                s for s in self.subjects
                if s.catalog_course_id is None or s.catalog_course_id in valid_course_ids
            ]

            if not filtered and valid_course_ids:
                from app.services.academic_profile_service import academic_profile_service
                academic_profile_service._sync_courses_on_track_change(self.db, profile)
                self.subjects = self.db.query(Subject).filter(
                    Subject.user_id == self.user_id,
                    Subject.validation_status.in_(["in_progress", "failed"]),
                    (Subject.catalog_course_id.in_(valid_course_ids)) | (Subject.catalog_course_id == None)
                ).all()
            else:
                self.subjects = filtered

        self.academic_schedules = []
        if profile and profile.filiere_id:
            prog = self.db.query(StudyProgram).filter(StudyProgram.id == profile.filiere_id).first()
            matching_prog_ids = [
                p.id for p in self.db.query(StudyProgram.id).filter(
                    StudyProgram.name == prog.name,
                    StudyProgram.is_deleted == False
                ).all()
            ] if prog else [profile.filiere_id]

            base_query = self.db.query(ClassSchedule).filter(
                ClassSchedule.study_program_id.in_(matching_prog_ids),
                ClassSchedule.is_deleted == False
            )
            query = base_query
            if profile.cursus_id:
                query = query.filter((ClassSchedule.academic_track_id == profile.cursus_id) | (ClassSchedule.academic_track_id == None))
            sem_numbers = [profile.current_semester] + (profile.retake_semesters or []) if profile.current_semester else []
            if sem_numbers:
                sem_ids = [
                    s.id for s in self.db.query(Semester.id).filter(
                        Semester.academic_track_id == profile.cursus_id if profile.cursus_id else True,
                        Semester.semester_number.in_(sem_numbers),
                        Semester.is_deleted == False
                    ).all()
                ]
                if sem_ids:
                    query = query.filter((ClassSchedule.semester_id.in_(sem_ids)) | (ClassSchedule.semester_id == None))
            
            schedules_list = query.all()
            if not schedules_list and not profile.cursus_id:
                schedules_list = base_query.all()

            # Exclude classes belonging to courses the student has already validated
            validated_enrollments = (
                self.db.query(StudentCourseEnrollment)
                .filter(
                    StudentCourseEnrollment.user_id == self.user_id,
                    StudentCourseEnrollment.status == "validated",
                )
                .all()
            )
            if validated_enrollments:
                validated_course_names = set()
                for ve in validated_enrollments:
                    vc = self.db.query(Course).filter(Course.id == ve.course_id).first()
                    if vc:
                        validated_course_names.add(vc.name)
                if validated_course_names:
                    schedules_list = [
                        cs for cs in schedules_list
                        if not any(cs.course_name.startswith(vname) or vname in cs.course_name for vname in validated_course_names)
                    ]

            # Resolve dynamic TD and TP slots according to student's selection or defaults
            all_enrollments = (
                self.db.query(StudentCourseEnrollment)
                .filter(StudentCourseEnrollment.user_id == self.user_id)
                .all()
            )
            enrollment_by_course = {e.course_id: e for e in all_enrollments}

            resolved_schedules = []
            seen_course_session = {}

            for item in schedules_list:
                cid = item.course_id
                raw_st = (item.session_type or "CM").upper().strip()
                if raw_st in ("CM", "VL", "VORLESUNG", "LECTURE", "COURS", "COURS MAGISTRAL", "SEMINAR", "V"):
                    stype = "CM"
                elif raw_st in ("TD", "ÜB", "UEB", "ÜBUNG", "UEBUNG", "EXERCISE", "EXERCICE", "TUTORIAL", "TUTORIUM", "REPETITORIUM", "U", "Ü"):
                    stype = "TD"
                elif raw_st in ("TP", "PR", "PRAKTIKUM", "PRACTICAL", "LAB", "LABOR", "LABORATORY", "TRAVAUX PRATIQUES", "P"):
                    stype = "TP"
                elif raw_st in ("EXAM", "EXAMEN", "PRÜFUNG", "PRUEFUNG", "KLAUSUR"):
                    stype = "EXAM"
                else:
                    stype = "CM"
                item.session_type = stype

                if stype in ["CM", "TD", "TP"] and cid:
                    enrollment = enrollment_by_course.get(cid)
                    selected_slot_id = (
                        enrollment.selected_cm_slot_id if stype == "CM"
                        else enrollment.selected_td_slot_id if stype == "TD"
                        else enrollment.selected_tp_slot_id
                    ) if enrollment else None

                    if selected_slot_id:
                        # Student explicitly selected a group slot: keep ONLY this slot
                        if item.id == selected_slot_id:
                            resolved_schedules.append(item)
                    else:
                        # No specific group selected: keep the first group slot for this course & session_type
                        key = (cid, stype)
                        if key not in seen_course_session:
                            seen_course_session[key] = True
                            resolved_schedules.append(item)
                else:
                    # CM (Vorlesung) or unlinked: always keep
                    resolved_schedules.append(item)

            self.academic_schedules = resolved_schedules
    
    def construct_valid_slots(self) -> List[TimeSlot]:
        """
        Construct valid time slots from availabilities and constraints.
        
        Process:
        1. Start with all availability windows
        2. Remove forbidden slot overlaps
        3. Remove fixed university class schedule overlaps (ClassSchedule)
        4. Apply fixed slot reservations
        5. Ensure minimum 15-minute slot duration
        
        Returns:
            List of valid TimeSlot objects
        """
        if not self.availabilities:
            raise ValueError("No availabilities defined. Please add availability time slots.")
        
        # Step 1: Convert availabilities to time slots
        slots = []
        for avail in self.availabilities:
            slot = TimeSlot(avail.day_of_week, avail.start_time, avail.end_time)
            if slot.duration_minutes >= 15:  # Minimum 15 minutes
                slots.append(slot)
        
        if not slots:
            raise ValueError("No valid availability slots (minimum 15 minutes required).")
        
        # Step 2: Remove forbidden slots
        forbidden_constraints = [
            c for c in self.constraints 
            if c.constraint_type == "forbidden_slot"
        ]
        
        for constraint in forbidden_constraints:
            params = constraint.parameters
            forbidden_slot = TimeSlot(
                params["day_of_week"],
                datetime.strptime(params["start_time"], "%H:%M:%S").time(),
                datetime.strptime(params["end_time"], "%H:%M:%S").time()
            )
            
            # Remove overlapping portions
            slots = self._remove_forbidden_overlap(slots, forbidden_slot)

        # Step 3: Remove university class schedules so personal study NEVER overlaps with university classes
        for cs in self.academic_schedules:
            class_slot = TimeSlot(
                cs.day_of_week,
                cs.start_time,
                cs.end_time
            )
            slots = self._remove_forbidden_overlap(slots, class_slot)
        
        # Step 4: Filter slots with minimum duration
        valid_slots = [s for s in slots if s.duration_minutes >= 15]
        
        if not valid_slots:
            raise ValueError("No valid time slots after applying constraints.")
        
        self.valid_slots = valid_slots
        return valid_slots
    
    def _remove_forbidden_overlap(
        self, 
        slots: List[TimeSlot], 
        forbidden: TimeSlot
    ) -> List[TimeSlot]:
        """
        Remove forbidden slot overlaps from available slots.
        
        If a slot overlaps with a forbidden slot:
        - If completely overlapped: remove the slot
        - If partially overlapped: split into non-overlapping parts
        """
        result = []
        
        for slot in slots:
            if not slot.overlaps_with(forbidden):
                # No overlap, keep the slot
                result.append(slot)
            else:
                # Overlap detected, split the slot
                # Keep the part before forbidden slot
                if slot.start_time < forbidden.start_time:
                    before_slot = TimeSlot(slot.day, slot.start_time, forbidden.start_time)
                    if before_slot.duration_minutes >= 15:
                        result.append(before_slot)
                
                # Keep the part after forbidden slot
                if slot.end_time > forbidden.end_time:
                    after_slot = TimeSlot(slot.day, forbidden.end_time, slot.end_time)
                    if after_slot.duration_minutes >= 15:
                        result.append(after_slot)
        
        return result
    
    def calculate_priorities(self) -> List[SubjectPriority]:
        """
        Calculate subject priorities with enhanced weighted scoring.
        
        Formula (0.0-100.0 scale):
        - Validation status: 40% weight (failed=40, mandatory=35, in_progress=25)
        - ECTS × Coefficient: 30% weight
        - Exam proximity: 20% weight (days until exam)
        - Base priority + Difficulty: 10% weight
        
        Returns:
            List of SubjectPriority objects sorted by score (descending)
        """
        if not self.subjects:
            raise ValueError("No subjects defined. Please add subjects first.")
        
        priorities = []
        
        max_ects_coef = max((s.ects_credits or 1) * (s.coefficient or 1) for s in self.subjects)
        
        for subject in self.subjects:
            score = 0.0
            
            if subject.validation_status == "failed":
                score += 40.0
            elif subject.validation_status == "in_progress" and subject.is_mandatory:
                score += 35.0
            elif subject.validation_status == "in_progress":
                score += 25.0
            elif subject.validation_status == "not_started":
                score += 15.0
            
            ects = subject.ects_credits or 1
            coef = subject.coefficient or 1
            ects_coef_score = ((ects * coef) / max_ects_coef) * 30.0
            score += ects_coef_score
            
            exam_score = self._calculate_exam_proximity_score(subject.exam_date) * 0.20
            score += exam_score
            
            base_score = ((subject.priority - 1) / 4) * 100 * 0.05
            difficulty_score = ((subject.difficulty - 1) / 4) * 100 * 0.05
            score += base_score + difficulty_score
            
            priorities.append(SubjectPriority(subject, score))
        
        priorities.sort(key=lambda x: x.priority_score, reverse=True)
        
        self.subject_priorities = priorities
        return priorities
    
    def _calculate_exam_proximity_score(self, exam_date: date | None) -> float:
        """
        Calculate exam proximity score (0-100).
        
        Logic:
        - No exam date: 50 (neutral)
        - Exam in 0-7 days: 100 (urgent)
        - Exam in 8-30 days: 80-100 (high priority)
        - Exam in 31-60 days: 50-80 (medium priority)
        - Exam in 61+ days: 0-50 (low priority)
        """
        if exam_date is None:
            return 50.0  # Neutral score
        
        days_until_exam = (exam_date - date.today()).days
        
        if days_until_exam < 0:
            # Exam already passed
            return 0.0
        elif days_until_exam <= 7:
            # Very urgent
            return 100.0
        elif days_until_exam <= 30:
            # High priority (linear decay from 100 to 80)
            return 100 - ((days_until_exam - 7) / 23) * 20
        elif days_until_exam <= 60:
            # Medium priority (linear decay from 80 to 50)
            return 80 - ((days_until_exam - 30) / 30) * 30
        else:
            # Low priority (linear decay from 50 to 0)
            return max(0, 50 - ((days_until_exam - 60) / 60) * 50)
    
    def validate_constraints(self) -> Dict[str, Any]:
        """
        Validate constraints and return constraint information.
        
        Returns:
            Dictionary with constraint details for AI generation
        """
        constraint_info = {
            "max_daily_hours": None,
            "required_breaks": [],
            "fixed_slots": [],
            "forbidden_slots_count": 0
        }
        
        for constraint in self.constraints:
            if constraint.constraint_type == "max_daily_hours":
                constraint_info["max_daily_hours"] = constraint.parameters.get("max_hours")
            
            elif constraint.constraint_type == "required_break":
                constraint_info["required_breaks"].append({
                    "duration_minutes": constraint.parameters.get("duration_minutes"),
                    "after_minutes": constraint.parameters.get("after_minutes")
                })
            
            elif constraint.constraint_type == "fixed_slot":
                params = constraint.parameters
                constraint_info["fixed_slots"].append({
                    "day": params.get("day_of_week"),
                    "start_time": params.get("start_time"),
                    "end_time": params.get("end_time"),
                    "subject_id": params.get("subject_id")
                })
            
            elif constraint.constraint_type == "forbidden_slot":
                constraint_info["forbidden_slots_count"] += 1
        
        return constraint_info
    
    def generate_planning_data(self, db: Optional[Session] = None) -> Dict[str, Any]:
        """
        Generate complete planning data for AI generation.

        This is the main method that orchestrates all steps:
        1. Load user data
        2. Construct valid slots
        3. Calculate priorities
        4. Validate constraints
        5. [NEW Task 28.1] Enrich with academic context from AIContextService

        Args:
            db: Optional SQLAlchemy session. When provided, the planning data is
                enriched with academic context (failed courses, ECTS progression,
                priority scores, upcoming exams) for richer AI generation.
                When None, runs in legacy mode (backward compatible).

        Returns:
            Dictionary with all planning data ready for AI
        """
        # Load data
        self.load_user_data()

        # Validate we have subjects
        if not self.subjects:
            raise ValueError("No subjects defined. Please add subjects first.")

        # Construct valid slots
        valid_slots = self.construct_valid_slots()

        # Calculate priorities
        priorities = self.calculate_priorities()

        # Validate constraints
        constraint_info = self.validate_constraints()

        # Prepare base output (backward-compatible)
        planning_data = {
            "valid_slots": [slot.to_dict() for slot in valid_slots],
            "subject_priorities": [p.to_dict() for p in priorities],
            "constraints": constraint_info,
            "academic_schedule": [
                {
                    "id": cs.id,
                    "course_name": cs.course_name,
                    "course_code": cs.course_code,
                    "day_of_week": cs.day_of_week,
                    "start_time": cs.start_time.strftime("%H:%M:%S"),
                    "end_time": cs.end_time.strftime("%H:%M:%S"),
                    "session_type": cs.session_type,
                    "room_location": cs.room_location,
                    "is_mandatory": cs.is_mandatory
                } for cs in self.academic_schedules
            ],
            "total_subjects": len(self.subjects),
            "total_slots": len(valid_slots),
            "total_slot_hours": sum(s.duration_minutes for s in valid_slots) / 60,
        }

        # Task 28.1: Enrich with academic context when a DB session is provided
        if db is not None:
            academic_ctx = self._fetch_academic_context(db)
            if academic_ctx is not None:
                planning_data["academic_context"] = academic_ctx
                logger.info(
                    "[PlanningEngine] Enriched planning_data with academic context "
                    "for user_id=%d",
                    self.user_id,
                )

        return planning_data

    def _fetch_academic_context(self, db: Session) -> Optional[Dict[str, Any]]:
        """
        Fetch the academic context from AIContextService for this user.

        Returns a serializable dict, or None if the context cannot be built
        (e.g. no student profile, missing data).

        Requirements: 13.1, 14.1, 18.3, 18.4
        """
        try:
            from app.services.ai_context_service import ai_context_service
            ctx = ai_context_service.build_context(db, self.user_id)
            # Convert Pydantic model to plain dict for JSON serialisation
            return ctx.model_dump()
        except Exception as exc:
            logger.warning(
                "[PlanningEngine] Could not fetch academic context for user_id=%d: %s",
                self.user_id,
                exc,
            )
            # ⚠️ CRITICAL: if a sub-query inside build_context failed, the session
            # is now in InFailedSqlTransaction state. We MUST rollback so that
            # subsequent queries (student_profiles, etc.) don't cascade-fail.
            try:
                db.rollback()
            except Exception:
                pass
            return None
