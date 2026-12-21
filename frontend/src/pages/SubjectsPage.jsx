import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import apiClient from '../api/client';
import { useLanguage } from '../context/LanguageContext';

// ─── Schedule conflict helpers ─────────────────────────────────────────────────
const normalizeSessionType = (raw) => {
  const val = String(raw || 'CM').toUpperCase().trim();
  if (['CM', 'VL', 'VORLESUNG', 'LECTURE', 'COURS', 'COURS MAGISTRAL', 'SEMINAR', 'V'].includes(val)) return 'CM';
  if (['TD', 'ÜB', 'UEB', 'ÜBUNG', 'UEBUNG', 'EXERCISE', 'EXERCICE', 'TUTORIAL', 'TUTORIUM', 'REPETITORIUM', 'U', 'Ü'].includes(val)) return 'TD';
  if (['TP', 'PR', 'PRAKTIKUM', 'PRACTICAL', 'LAB', 'LABOR', 'LABORATORY', 'TRAVAUX PRATIQUES', 'P'].includes(val)) return 'TP';
  if (['EXAM', 'EXAMEN', 'PRÜFUNG', 'PRUEFUNG', 'KLAUSUR'].includes(val)) return 'EXAM';
  return 'CM';
};
const parseTimeToMinutes = (timeStr) => {
  if (!timeStr) return null;
  const parts = String(timeStr).split(':');
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1] || '0', 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
};

const slotsOverlap = (slotA, slotB) => {
  if (!slotA || !slotB) return false;
  if (String(slotA.day_of_week).toLowerCase() !== String(slotB.day_of_week).toLowerCase()) {
    return false;
  }
  const aStart = parseTimeToMinutes(slotA.start_time);
  const aEnd = parseTimeToMinutes(slotA.end_time);
  const bStart = parseTimeToMinutes(slotB.start_time);
  const bEnd = parseTimeToMinutes(slotB.end_time);
  if (aStart === null || aEnd === null || bStart === null || bEnd === null) return false;
  return aStart < bEnd && bStart < aEnd;
};

// ─── Status style config ───────────────────────────────────────────────────────
const STATUS_STYLES = {
  in_progress: {
    color: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/20 dark:text-blue-300 dark:border-blue-500/30',
    textColor: 'text-blue-700 dark:text-blue-300',
    dot: 'bg-blue-500 dark:bg-blue-400',
    ring: 'ring-blue-500/20 dark:ring-blue-500/40',
    icon: '🔵',
  },
  validated: {
    color: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/30',
    textColor: 'text-emerald-700 dark:text-emerald-300',
    dot: 'bg-emerald-500 dark:bg-emerald-400',
    ring: 'ring-emerald-500/20 dark:ring-emerald-500/40',
    icon: '✅',
  },
  retake: {
    color: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/30',
    textColor: 'text-amber-700 dark:text-amber-300',
    dot: 'bg-amber-500 dark:bg-amber-400',
    ring: 'ring-amber-500/20 dark:ring-amber-500/40',
    icon: '⚠️',
  },
  optional: {
    color: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/20 dark:text-purple-300 dark:border-purple-500/30',
    textColor: 'text-purple-700 dark:text-purple-300',
    dot: 'bg-purple-500 dark:bg-purple-400',
    ring: 'ring-purple-500/20 dark:ring-purple-500/40',
    icon: '⚙️',
  },
};

// ─── Difficulty stars ─────────────────────────────────────────────────────────
const DifficultyStars = ({ level }) => (
  <span className="flex gap-0.5">
    {[1, 2, 3, 4, 5].map((i) => (
      <span
        key={i}
        className={`text-[10px] ${i <= level ? 'text-violet-500 dark:text-violet-400' : 'text-slate-200 dark:text-white/10'}`}
      >
        ★
      </span>
    ))}
  </span>
);

// ─── Status dropdown (Portal-based to escape overflow-hidden parents) ─────────
const StatusDropdown = ({ courseId, currentStatus, onStatusChange, saving }) => {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState({});
  const btnRef = useRef(null);
  const style = currentStatus ? STATUS_STYLES[currentStatus] : null;

  const handleToggle = () => {
    if (!open && btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      const viewportHeight = window.innerHeight;
      const menuHeight = 230;
      const spaceBelow = viewportHeight - rect.bottom;
      const showAbove = spaceBelow < menuHeight && rect.top > menuHeight;

      setMenuStyle({
        position: 'fixed',
        minWidth: Math.max(rect.width, 210) + 'px',
        right: (window.innerWidth - rect.right) + 'px',
        ...(showAbove
          ? { bottom: (window.innerHeight - rect.top + 4) + 'px' }
          : { top: (rect.bottom + 4) + 'px' }
        ),
        zIndex: 9999,
      });
    }
    setOpen((v) => !v);
  };

  const menu = open ? (
    <>
      {/* Backdrop to close on outside click */}
      <div className="fixed inset-0" style={{ zIndex: 9998 }} onClick={() => setOpen(false)} />
      <div
        style={menuStyle}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-xl shadow-2xl overflow-hidden"
      >
        {/* Not selected option */}
        <button
          onClick={() => { onStatusChange(courseId, null); setOpen(false); }}
          className="w-full flex items-center gap-3 px-4 py-2.5 text-xs text-slate-500 dark:text-white/40 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
        >
          <span className="w-2 h-2 rounded-full bg-slate-300 dark:bg-white/20" />
          {t('subjects.status.not_selected', 'Non sélectionné')}
          <span className="ml-auto text-slate-400 dark:text-white/20 text-[10px]">✕</span>
        </button>
        <div className="h-px bg-slate-100 dark:bg-white/5 mx-3" />
        {Object.entries(STATUS_STYLES).map(([key, st]) => {
          const label = t(`subjects.status.${key}`, key);
          const hint = t(`subjects.hint.${key}`, '');
          return (
            <button
              key={key}
              onClick={() => { onStatusChange(courseId, key); setOpen(false); }}
              className={`w-full flex items-center gap-3 px-4 py-2.5 text-xs hover:bg-slate-50 dark:hover:bg-white/5 transition-colors
                ${currentStatus === key ? 'bg-slate-50 dark:bg-white/5' : ''}
              `}
            >
              <span className={`w-2 h-2 rounded-full ${st.dot}`} />
              <span className={st.textColor}>{label}</span>
              <span className="ml-auto text-slate-400 dark:text-white/25 text-[10px]">{hint}</span>
            </button>
          );
        })}
      </div>
    </>
  ) : null;

  const currentLabel = currentStatus ? t(`subjects.status.${currentStatus}`, currentStatus) : t('subjects.status.not_selected', 'Non sélectionné');

  return (
    <div className="relative">
      <button
        ref={btnRef}
        id={`status-btn-${courseId}`}
        onClick={handleToggle}
        disabled={saving}
        className={`
          flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold
          transition-all duration-150 min-w-[140px] justify-between
          ${style
            ? `${style.color} ${style.ring} ring-1`
            : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100 hover:border-slate-300 dark:bg-white/5 dark:border-white/10 dark:text-white/40 dark:hover:border-white/20'
          }
          ${saving ? 'opacity-50 cursor-wait' : 'cursor-pointer hover:opacity-90'}
        `}
      >
        <span>{currentLabel}</span>
        <svg
          className={`w-3 h-3 transition-transform ${open ? 'rotate-180' : ''}`}
          fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {createPortal(menu, document.body)}
    </div>
  );
};

// ─── Course row ───────────────────────────────────────────────────────────────
const CourseRow = ({ course, onStatusChange, onGroupChange, savingId, findSlotConflict }) => {
  const { t } = useLanguage();
  const style = course.enrollment_status ? STATUS_STYLES[course.enrollment_status] : null;

  const slots = course.schedule_slots || [];
  const cmSlots = slots.filter((s) => normalizeSessionType(s.session_type) === 'CM');
  const tdSlots = slots.filter((s) => normalizeSessionType(s.session_type) === 'TD');
  const tpSlots = slots.filter((s) => normalizeSessionType(s.session_type) === 'TP');

  const isCourseActive = Boolean(course.enrollment_status && course.enrollment_status !== 'validated');
  const activeCmSlot = cmSlots.find((s) => s.id === course.selected_cm_slot_id) || cmSlots[0] || null;
  const activeTdSlot = tdSlots.find((s) => s.id === course.selected_td_slot_id) || tdSlots[0] || null;
  const activeTpSlot = tpSlots.find((s) => s.id === course.selected_tp_slot_id) || tpSlots[0] || null;

  const cmConflict = isCourseActive && cmSlots.length > 1 && activeCmSlot ? findSlotConflict?.(course.id, 'CM', activeCmSlot) : null;
  const tdConflict = isCourseActive && activeTdSlot ? findSlotConflict?.(course.id, 'TD', activeTdSlot) : null;
  const tpConflict = isCourseActive && activeTpSlot ? findSlotConflict?.(course.id, 'TP', activeTpSlot) : null;

  const freeCmSlot = cmConflict
    ? cmSlots.find((s) => s.id !== activeCmSlot?.id && !findSlotConflict?.(course.id, 'CM', s))
    : null;
  const freeTdSlot = tdConflict
    ? tdSlots.find((s) => s.id !== activeTdSlot?.id && !findSlotConflict?.(course.id, 'TD', s))
    : null;
  const freeTpSlot = tpConflict
    ? tpSlots.find((s) => s.id !== activeTpSlot?.id && !findSlotConflict?.(course.id, 'TP', s))
    : null;

  return (
    <div
      id={`course-row-${course.id}`}
      className={`
        flex items-start sm:items-center gap-4 px-5 py-3.5 rounded-xl transition-all duration-200
        border group flex-col sm:flex-row
        ${cmConflict || tdConflict || tpConflict
          ? 'bg-red-50/40 border-red-200 dark:bg-red-500/[0.06] dark:border-red-500/30'
          : style
            ? `bg-slate-50/50 border-slate-100 hover:bg-slate-50 dark:bg-white/[0.03] dark:border-white/8 dark:hover:bg-white/[0.05]`
            : 'bg-transparent border-transparent hover:bg-slate-50/30 hover:border-slate-100 dark:hover:bg-white/[0.02] dark:hover:border-white/5'
        }
      `}
    >
      {/* Status indicator line */}
      <div className={`hidden sm:block w-1 h-10 rounded-full flex-shrink-0 transition-colors
        ${style ? style.dot : 'bg-slate-200 dark:bg-white/10'}`}
      />

      {/* Course info */}
      <div className="flex-1 min-w-0 w-full">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">{course.name}</span>
          {course.code && (
            <span className="text-[10px] font-mono text-slate-600 bg-slate-100 dark:text-slate-400 dark:bg-slate-800 px-1.5 py-0.5 rounded">
              {course.code}
            </span>
          )}
          {/* Retake badge (German Wiederholung) */}
          {course.is_retake && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30">
              <span>⚠</span> {t('subjects.status.retake', 'Rattrapage')} S{course.retake_semester_number}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 mt-1 flex-wrap">
          <span className="text-[11px] text-violet-600 dark:text-violet-400 font-semibold">{course.ects_credits} {t('label.ects', 'ECTS')}</span>
          <span className="text-slate-400 dark:text-slate-500 text-[10px]">·</span>
          <span className="text-[11px] text-slate-600 dark:text-slate-400">{t('label.coefficient', 'coeff.')} {course.coefficient}</span>
          <span className="text-slate-400 dark:text-slate-500 text-[10px]">·</span>
          <DifficultyStars level={course.difficulty_level} />
        </div>

        {/* Schedule Slots (German Model: CM fixed Vorlesung, TD Übung, TP Praktikum) */}
        {slots.length > 0 && (
          <div className="flex items-center gap-2 mt-2.5 flex-wrap">
            {/* CM Slot (Vorlesung / Lecture — fixed badge if 1 slot, selectable dropdown if multiple slots) */}
            {cmSlots.length === 1 && (
              <span
                title={`${cmSlots[0].day_of_week} ${cmSlots[0].start_time}-${cmSlots[0].end_time} ${cmSlots[0].room_location || ''}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30"
              >
                <span>🏛️</span>
                <span>{t('subjects.cm_lecture', 'CM')}:</span>
                <span className="font-mono">{t(`days.${cmSlots[0].day_of_week}`, cmSlots[0].day_of_week.slice(0, 3))} {cmSlots[0].start_time}–{cmSlots[0].end_time}</span>
              </span>
            )}

            {cmSlots.length > 1 && (
              <div
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[10px] font-semibold border ${cmConflict
                    ? 'bg-red-50 text-red-700 border-red-300 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/40'
                    : 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30'
                  }`}
              >
                <span>{cmConflict ? '⚠️' : '🏛️'}</span>
                <span>{t('subjects.cm_lecture', 'CM')}:</span>
                <select
                  value={course.selected_cm_slot_id || cmSlots[0].id}
                  onChange={(e) => onGroupChange?.(course.id, 'CM', Number(e.target.value))}
                  className={`bg-transparent border-none text-[10px] font-semibold focus:ring-0 cursor-pointer p-0 underline ${cmConflict ? 'text-red-800 dark:text-red-200' : 'text-blue-900 dark:text-blue-200'
                    }`}
                >
                  {cmSlots.map((s, idx) => {
                    const optConflict = isCourseActive ? findSlotConflict?.(course.id, 'CM', s) : null;
                    const tag = isCourseActive
                      ? optConflict
                        ? ` · ⚠ ${t('subjects.slot_occupied', 'Occupé')}`
                        : ` · ✓ ${t('subjects.slot_free', 'Libre')}`
                      : '';
                    const grpLabel = s.group_name && s.group_name !== 'Promotion (Fixe)' ? `${s.group_name} ` : `#${idx + 1} `;
                    return (
                      <option key={s.id} value={s.id} className="text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-800">
                        {grpLabel}({t(`days.${s.day_of_week}`, s.day_of_week.slice(0, 3))} {s.start_time}–{s.end_time}){tag}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            {/* TD Slot (Übung / Tutorial - 2h) */}
            {tdSlots.length === 1 && (
              <span
                title={`${tdSlots[0].day_of_week} ${tdSlots[0].start_time}-${tdSlots[0].end_time} [${tdSlots[0].group_name || 'Groupe 1'}]`}
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[10px] font-semibold border ${tdConflict
                    ? 'bg-red-50 text-red-700 border-red-300 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/40'
                    : 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/15 dark:text-purple-300 dark:border-purple-500/30'
                  }`}
              >
                <span>{tdConflict ? '⚠️' : '📝'}</span>
                <span>{t('subjects.td_tutorial', 'TD')}:</span>
                <span className="font-mono">{t(`days.${tdSlots[0].day_of_week}`, tdSlots[0].day_of_week.slice(0, 3))} {tdSlots[0].start_time}–{tdSlots[0].end_time}</span>
                <span className="opacity-75 font-normal">({tdSlots[0].group_name || 'Groupe 1'})</span>
              </span>
            )}

            {tdSlots.length > 1 && (
              <div
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[10px] font-semibold border ${tdConflict
                    ? 'bg-red-50 text-red-700 border-red-300 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/40'
                    : 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/15 dark:text-purple-300 dark:border-purple-500/30'
                  }`}
              >
                <span>{tdConflict ? '⚠️' : '📝'}</span>
                <span>{t('subjects.td_tutorial', 'TD')}:</span>
                <select
                  value={course.selected_td_slot_id || tdSlots[0].id}
                  onChange={(e) => onGroupChange?.(course.id, 'TD', Number(e.target.value))}
                  className={`bg-transparent border-none text-[10px] font-semibold focus:ring-0 cursor-pointer p-0 underline ${tdConflict ? 'text-red-800 dark:text-red-200' : 'text-purple-900 dark:text-purple-200'
                    }`}
                >
                  {tdSlots.map((s) => {
                    const optConflict = isCourseActive ? findSlotConflict?.(course.id, 'TD', s) : null;
                    const tag = isCourseActive
                      ? optConflict
                        ? ` · ⚠ ${t('subjects.slot_occupied', 'Occupé')}`
                        : ` · ✓ ${t('subjects.slot_free', 'Libre')}`
                      : '';
                    return (
                      <option key={s.id} value={s.id} className="text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-800">
                        {s.group_name || `Groupe ${s.id}`} ({t(`days.${s.day_of_week}`, s.day_of_week.slice(0, 3))} {s.start_time}–{s.end_time}){tag}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            {/* TP Slot (Praktikum / Lab - 2h) */}
            {tpSlots.length === 1 && (
              <span
                title={`${tpSlots[0].day_of_week} ${tpSlots[0].start_time}-${tpSlots[0].end_time} [${tpSlots[0].group_name || 'Lab 1'}]`}
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[10px] font-semibold border ${tpConflict
                    ? 'bg-red-50 text-red-700 border-red-300 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/40'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                  }`}
              >
                <span>{tpConflict ? '⚠️' : '🧪'}</span>
                <span>{t('subjects.tp_lab', 'TP')}:</span>
                <span className="font-mono">{t(`days.${tpSlots[0].day_of_week}`, tpSlots[0].day_of_week.slice(0, 3))} {tpSlots[0].start_time}–{tpSlots[0].end_time}</span>
                <span className="opacity-75 font-normal">({tpSlots[0].group_name || 'Lab 1'})</span>
              </span>
            )}

            {tpSlots.length > 1 && (
              <div
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[10px] font-semibold border ${tpConflict
                    ? 'bg-red-50 text-red-700 border-red-300 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/40'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                  }`}
              >
                <span>{tpConflict ? '⚠️' : '🧪'}</span>
                <span>{t('subjects.tp_lab', 'TP')}:</span>
                <select
                  value={course.selected_tp_slot_id || tpSlots[0].id}
                  onChange={(e) => onGroupChange?.(course.id, 'TP', Number(e.target.value))}
                  className={`bg-transparent border-none text-[10px] font-semibold focus:ring-0 cursor-pointer p-0 underline ${tpConflict ? 'text-red-800 dark:text-red-200' : 'text-emerald-900 dark:text-emerald-200'
                    }`}
                >
                  {tpSlots.map((s) => {
                    const optConflict = isCourseActive ? findSlotConflict?.(course.id, 'TP', s) : null;
                    const tag = isCourseActive
                      ? optConflict
                        ? ` · ⚠ ${t('subjects.slot_occupied', 'Occupé')}`
                        : ` · ✓ ${t('subjects.slot_free', 'Libre')}`
                      : '';
                    return (
                      <option key={s.id} value={s.id} className="text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-800">
                        {s.group_name || `Lab ${s.id}`} ({t(`days.${s.day_of_week}`, s.day_of_week.slice(0, 3))} {s.start_time}–{s.end_time}){tag}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}
          </div>
        )}

        {/* Conflict alert & quick switch button */}
        {(cmConflict || tdConflict || tpConflict) && (
          <div className="flex items-center gap-2 mt-2 flex-wrap">
            {cmConflict && (
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/30 text-[11px] text-red-700 dark:text-red-300">
                <span>⚠ {t('subjects.cm_lecture', 'CM')}: {t('subjects.conflict_with', 'Conflit avec')} <strong>{cmConflict.courseName}</strong></span>
                {freeCmSlot && (
                  <button
                    type="button"
                    onClick={() => onGroupChange?.(course.id, 'CM', freeCmSlot.id)}
                    className="px-2 py-0.5 rounded-md bg-red-600 hover:bg-red-500 text-white font-semibold text-[10px] transition-colors"
                  >
                    ⇄ {t('subjects.switch_free_group', 'Passer à')} {freeCmSlot.group_name || `${t(`days.${freeCmSlot.day_of_week}`, freeCmSlot.day_of_week.slice(0, 3))} ${freeCmSlot.start_time}`}
                  </button>
                )}
              </div>
            )}
            {tdConflict && (
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/30 text-[11px] text-red-700 dark:text-red-300">
                <span>⚠ {t('subjects.td_tutorial', 'TD')}: {t('subjects.conflict_with', 'Conflit avec')} <strong>{tdConflict.courseName}</strong></span>
                {freeTdSlot && (
                  <button
                    type="button"
                    onClick={() => onGroupChange?.(course.id, 'TD', freeTdSlot.id)}
                    className="px-2 py-0.5 rounded-md bg-red-600 hover:bg-red-500 text-white font-semibold text-[10px] transition-colors"
                  >
                    ⇄ {t('subjects.switch_free_group', 'Passer à')} {freeTdSlot.group_name || `Groupe ${freeTdSlot.id}`}
                  </button>
                )}
              </div>
            )}
            {tpConflict && (
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/30 text-[11px] text-red-700 dark:text-red-300">
                <span>⚠ {t('subjects.tp_lab', 'TP')}: {t('subjects.conflict_with', 'Conflit avec')} <strong>{tpConflict.courseName}</strong></span>
                {freeTpSlot && (
                  <button
                    type="button"
                    onClick={() => onGroupChange?.(course.id, 'TP', freeTpSlot.id)}
                    className="px-2 py-0.5 rounded-md bg-red-600 hover:bg-red-500 text-white font-semibold text-[10px] transition-colors"
                  >
                    ⇄ {t('subjects.switch_free_group', 'Passer à')} {freeTpSlot.group_name || `Lab ${freeTpSlot.id}`}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Status dropdown */}
      <div className="self-end sm:self-center">
        <StatusDropdown
          courseId={course.id}
          currentStatus={course.enrollment_status}
          onStatusChange={onStatusChange}
          saving={savingId === course.id}
        />
      </div>
    </div>
  );
};

// ─── Teaching Unit group card ─────────────────────────────────────────────────
const TeachingUnitGroup = ({ tuName, tuCode, tuEcts, courses, onStatusChange, onGroupChange, savingId, findSlotConflict }) => {
  const { t } = useLanguage();
  const [collapsed, setCollapsed] = useState(false);
  const enrolled = courses.filter((c) => c.enrollment_status).length;

  return (
    <div className="border border-slate-200 dark:border-slate-700 rounded-2xl bg-white dark:bg-slate-900 shadow-sm">
      {/* Header */}
      <button
        onClick={() => setCollapsed((v) => !v)}
        className="w-full flex items-center gap-3 px-5 py-4 bg-slate-50/50 hover:bg-slate-50 dark:bg-slate-800/50 dark:hover:bg-slate-800 transition-colors text-left rounded-t-2xl"
      >
        <svg
          className={`w-4 h-4 text-slate-500 dark:text-slate-400 transition-transform flex-shrink-0 ${collapsed ? '-rotate-90' : ''}`}
          fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-slate-900 dark:text-white">{tuName}</span>
            {tuCode && (
              <span className="text-[10px] font-mono text-slate-600 bg-slate-100 dark:text-slate-400 dark:bg-slate-800 px-1.5 py-0.5 rounded">
                {tuCode}
              </span>
            )}
          </div>
          {tuEcts && (
            <span className="text-[11px] text-slate-600 dark:text-slate-400">{tuEcts} {t('subjects.credits_required', 'ECTS requis')}</span>
          )}
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold
            ${enrolled === courses.length
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300'
              : enrolled > 0
                ? 'bg-blue-50 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300'
                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            {enrolled}/{courses.length}
          </span>
        </div>
      </button>

      {/* Courses */}
      {!collapsed && (
        <div className="p-2 space-y-1 bg-white dark:bg-slate-900/50 rounded-b-2xl">
          {courses.map((c) => (
            <CourseRow
              key={c.id}
              course={c}
              onStatusChange={onStatusChange}
              onGroupChange={onGroupChange}
              savingId={savingId}
              findSlotConflict={findSlotConflict}
            />
          ))}
        </div>
      )}
    </div>
  );
};

// ─── Main Page ────────────────────────────────────────────────────────────────
const SubjectsPage = () => {
  const { t } = useLanguage();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [savingId, setSavingId] = useState(null);
  const [filter, setFilter] = useState('all');
  const navigate = useNavigate();
  const [refreshKey, setRefreshKey] = useState(0);

  const loadCourses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get('/api/v1/enrollments/my-courses');
      setData(res.data);
    } catch (err) {
      const detail = err.response?.data?.detail || 'Failed to load courses.';
      setError({ message: detail, status: err.response?.status });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCourses();
  }, [loadCourses, refreshKey]);

  // Listen for semester changes via custom event
  useEffect(() => {
    const handleSemesterChange = () => {
      setRefreshKey(prev => prev + 1);
    };

    window.addEventListener('semesterChanged', handleSemesterChange);
    return () => window.removeEventListener('semesterChanged', handleSemesterChange);
  }, []);

  // Auto-save when status changes
  const handleStatusChange = useCallback(async (courseId, newStatus) => {
    const course = data?.courses?.find(c => c.id === courseId);

    // Semester 5 elective rule: strictly require choosing 3 courses from Semester 5
    if (
      data?.semester_number === 5 &&
      course &&
      !course.is_retake &&
      newStatus !== null &&
      newStatus !== 'validated'
    ) {
      const s5Courses = (data?.courses || []).filter(c => !c.is_retake);
      const wasActive = Boolean(course.enrollment_status && course.enrollment_status !== 'validated');
      const currentActiveS5 = s5Courses.filter(c => c.enrollment_status && c.enrollment_status !== 'validated').length;
      if (s5Courses.length >= 3 && !wasActive && currentActiveS5 >= 3) {
        alert(t('subjects.s5_elective_too_many', { required: 3 }));
        return;
      }
    }

    setSavingId(courseId);
    try {
      if (newStatus === null) {
        if (course?.enrollment_id) {
          await apiClient.delete(`/api/v1/enrollments/${course.id}`);
        }
      } else {
        await apiClient.post('/api/v1/enrollments', {
          course_id: courseId,
          status: newStatus,
        });
      }
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          courses: prev.courses.map((c) =>
            c.id === courseId
              ? { ...c, enrollment_status: newStatus }
              : c
          ),
          enrolled_courses: prev.courses.filter(
            (c) => (c.id === courseId ? newStatus !== null : c.enrollment_status !== null)
          ).length,
        };
      });
    } catch (err) {
      console.error('Failed to save enrollment:', err);
      alert(`Failed to update course status: ${err.response?.data?.detail || err.message}`);
    } finally {
      setSavingId(null);
    }
  }, [data, t]);

  // Save selected CM, TD or TP group slot
  const handleGroupChange = useCallback(async (courseId, type, slotId) => {
    try {
      const course = data?.courses?.find(c => c.id === courseId);
      const payload = {
        course_id: courseId,
        status: course?.enrollment_status || 'in_progress',
        selected_cm_slot_id: type === 'CM' ? slotId : course?.selected_cm_slot_id,
        selected_td_slot_id: type === 'TD' ? slotId : course?.selected_td_slot_id,
        selected_tp_slot_id: type === 'TP' ? slotId : course?.selected_tp_slot_id,
      };
      await apiClient.post('/api/v1/enrollments', payload);
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          courses: prev.courses.map((c) =>
            c.id === courseId
              ? {
                ...c,
                enrollment_status: c.enrollment_status || 'in_progress',
                selected_cm_slot_id: type === 'CM' ? slotId : c.selected_cm_slot_id,
                selected_td_slot_id: type === 'TD' ? slotId : c.selected_td_slot_id,
                selected_tp_slot_id: type === 'TP' ? slotId : c.selected_tp_slot_id,
              }
              : c
          ),
          enrolled_courses: prev.courses.filter(
            (c) => (c.id === courseId ? true : c.enrollment_status !== null)
          ).length,
        };
      });
    } catch (err) {
      console.error('Failed to save group slot:', err);
    }
  }, [data]);

  // ── Occupied schedule slots & conflict detector ─────────────────────────────
  const occupiedSlots = useMemo(() => {
    const list = [];
    const activeCourses = (data?.courses || []).filter(
      (c) => c.enrollment_status && c.enrollment_status !== 'validated'
    );
    activeCourses.forEach((c) => {
      const slots = c.schedule_slots || [];
      const cmSlots = slots.filter((s) => normalizeSessionType(s.session_type) === 'CM');
      if (cmSlots.length === 1) {
        list.push({ courseId: c.id, courseName: c.name, type: 'CM', slot: cmSlots[0] });
      } else if (cmSlots.length > 1) {
        const chosenCm = cmSlots.find((s) => s.id === c.selected_cm_slot_id) || cmSlots[0];
        if (chosenCm) list.push({ courseId: c.id, courseName: c.name, type: 'CM', slot: chosenCm });
      }

      const tdSlots = slots.filter((s) => normalizeSessionType(s.session_type) === 'TD');
      if (tdSlots.length > 0) {
        const chosenTd = tdSlots.find((s) => s.id === c.selected_td_slot_id) || tdSlots[0];
        if (chosenTd) list.push({ courseId: c.id, courseName: c.name, type: 'TD', slot: chosenTd });
      }

      const tpSlots = slots.filter((s) => normalizeSessionType(s.session_type) === 'TP');
      if (tpSlots.length > 0) {
        const chosenTp = tpSlots.find((s) => s.id === c.selected_tp_slot_id) || tpSlots[0];
        if (chosenTp) list.push({ courseId: c.id, courseName: c.name, type: 'TP', slot: chosenTp });
      }
    });
    return list;
  }, [data]);

  const findSlotConflict = useCallback(
    (courseId, type, candidateSlot) => {
      if (!candidateSlot) return null;
      return (
        occupiedSlots.find(
          (entry) =>
            !(entry.courseId === courseId && entry.type === type) &&
            slotsOverlap(entry.slot, candidateSlot)
        ) || null
      );
    },
    [occupiedSlots]
  );

  const conflictCount = useMemo(() => {
    let count = 0;
    const activeCourses = (data?.courses || []).filter(
      (c) => c.enrollment_status && c.enrollment_status !== 'validated'
    );
    activeCourses.forEach((c) => {
      const slots = c.schedule_slots || [];
      const cmSlots = slots.filter((s) => normalizeSessionType(s.session_type) === 'CM');
      const tdSlots = slots.filter((s) => normalizeSessionType(s.session_type) === 'TD');
      const tpSlots = slots.filter((s) => normalizeSessionType(s.session_type) === 'TP');
      const activeCm = cmSlots.length > 1 ? (cmSlots.find((s) => s.id === c.selected_cm_slot_id) || cmSlots[0]) : null;
      const activeTd = tdSlots.find((s) => s.id === c.selected_td_slot_id) || tdSlots[0];
      const activeTp = tpSlots.find((s) => s.id === c.selected_tp_slot_id) || tpSlots[0];
      if (activeCm && findSlotConflict(c.id, 'CM', activeCm)) count += 1;
      if (activeTd && findSlotConflict(c.id, 'TD', activeTd)) count += 1;
      if (activeTp && findSlotConflict(c.id, 'TP', activeTp)) count += 1;
    });
    return count;
  }, [data, findSlotConflict]);

  // Semester 5 elective tracking (3 mandatory electives)
  const isSemester5 = data?.semester_number === 5;
  const s5CurrentCourses = useMemo(
    () => (data?.courses || []).filter((c) => !c.is_retake),
    [data]
  );
  const s5SelectedCount = useMemo(
    () => s5CurrentCourses.filter((c) => c.enrollment_status && c.enrollment_status !== 'validated').length,
    [s5CurrentCourses]
  );
  const s5BlocksNext = isSemester5 && s5CurrentCourses.length >= 3 && s5SelectedCount !== 3;

  // ── Filtered courses ────────────────────────────────────────────────────────
  const filteredCourses = data?.courses?.filter((c) => {
    if (filter === 'all') return true;
    if (filter === 'pending') return !c.enrollment_status;
    return c.enrollment_status === filter;
  }) ?? [];

  // Group by teaching unit — only NON-retake courses
  const groups = filteredCourses
    .filter(c => !c.is_retake)
    .reduce((acc, course) => {
      const key = course.teaching_unit_id ?? '__none__';
      if (!acc[key]) {
        acc[key] = { tu: course.teaching_unit, courses: [] };
      }
      acc[key].courses.push(course);
      return acc;
    }, {});

  // Group retake courses by retake_semester_number
  const retakeGroups = filteredCourses
    .filter(c => c.is_retake)
    .reduce((acc, course) => {
      const semKey = `retake_s${course.retake_semester_number}`;
      if (!acc[semKey]) {
        acc[semKey] = {
          semNumber: course.retake_semester_number,
          tuGroups: {},
        };
      }
      const tuKey = course.teaching_unit_id ?? '__none__';
      if (!acc[semKey].tuGroups[tuKey]) {
        acc[semKey].tuGroups[tuKey] = { tu: course.teaching_unit, courses: [] };
      }
      acc[semKey].tuGroups[tuKey].courses.push(course);
      return acc;
    }, {});

  const hasRetakeCourses = Object.keys(retakeGroups).length > 0;

  // ── Stats ───────────────────────────────────────────────────────────────────
  const total = data?.total_courses ?? 0;
  const enrolled = data?.courses?.filter((c) => c.enrollment_status).length ?? 0;
  const retakeCount = data?.courses?.filter((c) => c.enrollment_status === 'retake').length ?? 0;
  const validatedCount = data?.courses?.filter((c) => c.enrollment_status === 'validated').length ?? 0;
  const totalEcts = data?.courses?.reduce((s, c) => s + c.ects_credits, 0) ?? 0;
  const enrolledEcts = data?.courses
    ?.filter((c) => c.enrollment_status && c.enrollment_status !== 'validated')
    ?.reduce((s, c) => s + c.ects_credits, 0) ?? 0;

  // ── Loading ─────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="w-10 h-10 rounded-full border-2 border-violet-500/20 border-t-violet-500 animate-spin" />
      </div>
    );
  }

  // ── Error / Onboarding ──────────────────────────────────────────────────────
  if (error) {
    const isSetupRequired = error.status === 400 || error.status === 404;
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-16 text-center animate-slide-up">
        <div className="w-20 h-20 mx-auto mb-6 rounded-2xl bg-gradient-to-br from-violet-600/20 to-indigo-500/20 border border-violet-500/20 flex items-center justify-center text-4xl">
          {isSetupRequired ? '📚' : '⚠️'}
        </div>
        <h2 className="text-2xl font-bold text-white mb-3">
          {isSetupRequired ? t('subjects.setup_required', 'Profil académique requis') : t('error.404.title', 'Une erreur est survenue')}
        </h2>
        <p className="text-white/50 mb-8 leading-relaxed">{error.message}</p>
        {isSetupRequired ? (
          <Link
            to="/preferences"
            className="inline-flex items-center gap-2 px-6 py-3 bg-violet-600 hover:bg-violet-500 text-white font-semibold rounded-xl transition-colors shadow-glow-sm"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            {t('subjects.configure_profile_btn', 'Configurer mon profil')}
          </Link>
        ) : (
          <button
            onClick={loadCourses}
            className="inline-flex items-center gap-2 px-6 py-3 bg-white/5 hover:bg-white/10 text-white font-semibold rounded-xl transition-colors border border-white/10"
          >
            {t('action.reload', 'Recharger')}
          </button>
        )}
      </div>
    );
  }

  // ── Main render ─────────────────────────────────────────────────────────────
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-slide-up">

      {/* ── Header ── */}
      <div className="mb-8">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight mb-1">
              {t('subjects.title', 'Mes Cours & Inscriptions')}
            </h1>
            <p className="text-slate-500 dark:text-white/40 text-sm">
              <span className="text-violet-600 dark:text-violet-400 font-semibold">{data?.cursus_name}</span>
              {' · '}{t('subjects.semester_badge', 'Semestre')} <span className="text-slate-700 dark:text-white/60 font-semibold">{data?.semester_name}</span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            {enrolled > 0 && (
              <button
                onClick={() => !s5BlocksNext && navigate('/availabilities')}
                disabled={s5BlocksNext}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-sm font-semibold transition-colors shadow-sm ${s5BlocksNext
                    ? 'bg-slate-400 cursor-not-allowed opacity-70'
                    : 'bg-violet-600 hover:bg-violet-500'
                  }`}
              >
                {t('nav.availabilities', 'Disponibilités')} →
              </button>
            )}
          </div>
        </div>

        {/* Progress bar */}
        <div className="mt-5 p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              {enrolled}/{total} {t('subjects.total_enrolled', 'cours inscrits')}
            </span>
            <span className="text-xs text-slate-600 dark:text-slate-400">{enrolledEcts} / {totalEcts} {t('label.ects', 'ECTS')}</span>
          </div>
          <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-violet-600 to-indigo-500 rounded-full transition-all duration-500"
              style={{ width: total > 0 ? `${(enrolled / total) * 100}%` : '0%' }}
            />
          </div>
          {/* Quick stats */}
          <div className="flex gap-4 mt-3 flex-wrap">
            {retakeCount > 0 && (
              <span className="text-[11px] text-amber-700 dark:text-amber-400 flex items-center gap-1">
                <span className="w-1.5 h-1.5 bg-amber-500 dark:bg-amber-400 rounded-full" />
                {retakeCount} {t('subjects.stat_retake', 'Rattrapages')} — {t('subjects.hint.retake', 'Priorité haute')}
              </span>
            )}
            {validatedCount > 0 && (
              <span className="text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                <span className="w-1.5 h-1.5 bg-emerald-500 dark:bg-emerald-400 rounded-full" />
                {validatedCount} {t('subjects.stat_validated', 'Validés')} — {t('subjects.hint.validated', 'Exclu')}
              </span>
            )}
            {enrolled === 0 && (
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {t('subjects.subtitle', 'Sélectionnez et qualifiez vos cours du semestre pour le planning IA')}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ── Filter tabs ── */}
      <div className="flex gap-2 mb-6 flex-wrap">
        {[
          { key: 'all', label: t('subjects.status.all', 'Tous les cours'), count: total },
          { key: 'pending', label: t('subjects.status.not_selected', 'Non sélectionné'), count: total - enrolled },
          { key: 'in_progress', label: t('subjects.status.in_progress', 'En cours'), count: data?.courses?.filter((c) => c.enrollment_status === 'in_progress').length ?? 0 },
          { key: 'retake', label: t('subjects.status.retake', 'Rattrapage'), count: retakeCount },
          { key: 'validated', label: t('subjects.status.validated', 'Validé'), count: validatedCount },
        ].map(({ key, label, count }) => (
          <button
            key={key}
            id={`filter-${key}`}
            onClick={() => setFilter(key)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border
              ${filter === key
                ? 'bg-violet-600 text-white border-violet-600 shadow-sm'
                : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200 hover:border-slate-300 dark:bg-white/[0.03] dark:text-white/50 dark:border-white/8 dark:hover:border-white/15 dark:hover:text-white/70'
              }`}
          >
            {label}
            {count > 0 && (
              <span className={`ml-1.5 text-[10px] ${filter === key ? 'text-violet-200' : 'text-slate-400 dark:text-white/25'}`}>
                {count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ── Status legend ── */}
      <div className="flex gap-3 mb-6 flex-wrap">
        {Object.entries(STATUS_STYLES).map(([key, st]) => (
          <div key={key} className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-white/40">
            <span className={`w-2 h-2 rounded-full ${st.dot}`} />
            <span className="font-medium text-slate-700 dark:text-white/60">{t(`subjects.status.${key}`, key)}</span>
            <span className="text-slate-400 dark:text-white/20">→ {t(`subjects.hint.${key}`, '')}</span>
          </div>
        ))}
      </div>

      {/* ── Semester 5 Elective Rule Banner (3 mandatory subjects) ── */}
      {isSemester5 && (
        <div
          className={`mb-6 flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl border text-xs font-semibold ${s5CurrentCourses.length < 3
              ? 'bg-blue-50 dark:bg-blue-500/10 border-blue-200 dark:border-blue-500/30 text-blue-800 dark:text-blue-300'
              : s5SelectedCount === 3
                ? 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                : 'bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300'
            }`}
        >
          <div className="flex items-center gap-2.5">
            <span className="text-base leading-none">
              {s5CurrentCourses.length < 3 ? 'ℹ️' : s5SelectedCount === 3 ? '✅' : '🎯'}
            </span>
            <div>
              <p className="font-bold">{t('subjects.s5_elective_title')}</p>
              <p className="font-normal opacity-85 mt-0.5">
                {s5CurrentCourses.length < 3
                  ? t('subjects.s5_elective_missing_catalog', { total: s5CurrentCourses.length })
                  : s5SelectedCount === 3
                    ? t('subjects.s5_elective_done', { required: 3 })
                    : t('subjects.s5_elective_desc', { selected: s5SelectedCount, required: 3 })}
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full font-bold bg-white/70 dark:bg-black/20 flex-shrink-0">
            {s5SelectedCount} / 3
          </span>
        </div>
      )}

      {/* ── Schedule conflict alert banner ── */}
      {conflictCount > 0 && (
        <div className="mb-6 flex items-center gap-3 px-4 py-3 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300 text-xs font-semibold">
          <span className="text-base leading-none">⚠️</span>
          <span>
            {conflictCount} {t('subjects.conflict_banner', 'conflit(s) d\'horaire détecté(s) — changez le groupe TD/TP sur les cours signalés.')}
          </span>
        </div>
      )}

      {/* ── Course groups (current semester) ── */}
      {filteredCourses.filter(c => !c.is_retake).length === 0 && !hasRetakeCourses ? (
        <div className="text-center py-16 text-slate-500 dark:text-slate-400">
          <div className="text-4xl mb-3">🎯</div>
          <p className="font-semibold text-slate-700 dark:text-slate-300">{t('subjects.no_courses', 'Aucun cours trouvé pour ce semestre.')}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Current semester courses */}
          {Object.entries(groups).map(([key, group]) => (
            <TeachingUnitGroup
              key={key}
              tuName={group.tu?.name ?? t('subjects.teaching_unit', 'Unité d\'enseignement')}
              tuCode={group.tu?.code}
              tuEcts={group.tu?.ects_required}
              courses={group.courses}
              onStatusChange={handleStatusChange}
              onGroupChange={handleGroupChange}
              savingId={savingId}
              findSlotConflict={findSlotConflict}
            />
          ))}

          {/* Retake semester sections (German Wiederholung) */}
          {hasRetakeCourses && (
            <>
              <div className="flex items-center gap-3 pt-4 pb-1">
                <div className="h-px flex-1 bg-amber-500/20" />
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-500/10 border border-amber-500/20">
                  <span className="text-amber-400 text-xs">⚠</span>
                  <span className="text-xs font-semibold text-amber-300">{t('preferences.retake_semesters', 'Semestres en Rattrapage (Wiederholung)')}</span>
                </div>
                <div className="h-px flex-1 bg-amber-500/20" />
              </div>
              {Object.entries(retakeGroups)
                .sort((a, b) => a[1].semNumber - b[1].semNumber)
                .map(([semKey, { semNumber, tuGroups }]) => (
                  <div key={semKey} className="space-y-2">
                    <div className="flex items-center gap-2 px-1">
                      <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">S{semNumber} — {t('subjects.status.retake', 'Rattrapage')}</span>
                      <div className="h-px flex-1 bg-amber-500/10" />
                    </div>
                    {Object.entries(tuGroups).map(([tuKey, group]) => (
                      <div key={tuKey} className="border border-amber-500/20 rounded-2xl overflow-visible bg-amber-500/[0.02]">
                        <TeachingUnitGroup
                          tuName={group.tu?.name ?? t('subjects.teaching_unit', 'Unité d\'enseignement')}
                          tuCode={group.tu?.code}
                          tuEcts={group.tu?.ects_required}
                          courses={group.courses}
                          onStatusChange={handleStatusChange}
                          onGroupChange={handleGroupChange}
                          savingId={savingId}
                          findSlotConflict={findSlotConflict}
                        />
                      </div>
                    ))}
                  </div>
                ))
              }
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default SubjectsPage;
