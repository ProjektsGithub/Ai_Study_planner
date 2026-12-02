import { useEffect, useState, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useAcademicData } from '../context/AcademicDataContext';
import { useStudyPlan } from '../context/StudyPlanContext';
import { useLanguage } from '../context/LanguageContext';
import apiClient from '../api/client';

// Widgets
import ECTSProgressWidget from '../components/dashboard/ECTSProgressWidget';
import RiskSubjectsWidget from '../components/dashboard/RiskSubjectsWidget';
import UpcomingExamsWidget from '../components/dashboard/UpcomingExamsWidget';
import WeekPlanWidget from '../components/dashboard/WeekPlanWidget';
import SetupProgressBanner from '../components/dashboard/SetupProgressBanner';

// UI Components
import Card from '../components/ui/Card';
import Skeleton from '../components/ui/Skeleton';

const DAY_ORDER = {
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
  Sunday: 7,
};

const getSessionHours = (session) => {
  if (typeof session?.duration_minutes === 'number' && session.duration_minutes > 0) {
    return session.duration_minutes / 60;
  }
  const parse = (str) => {
    if (!str) return null;
    const [h, m] = String(str).split(':').map(Number);
    return Number.isNaN(h) ? null : h * 60 + (Number.isNaN(m) ? 0 : m);
  };
  const s = parse(session?.start_time);
  const e = parse(session?.end_time);
  if (s !== null && e !== null && e > s) return (e - s) / 60;
  return 1;
};

// ─── Main Component ───────────────────────────────────────────────────────────
const DashboardPage = () => {
  const { user } = useAuth();
  const { academicProfile, ectsProgression, loading: academicLoading, fetchAllData } = useAcademicData();
  const { currentPlan, loading: planLoading, fetchCurrentPlan } = useStudyPlan();
  const { t } = useLanguage();

  const studentName = user?.name || (user?.email ? user.email.split('@')[0] : 'Student');

  const [setupStatus, setSetupStatus] = useState(null);
  const [setupLoading, setSetupLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const quickActions = [
    {
      id: 'my-courses',
      label: t('dashboard.action.my_courses'),
      description: t('dashboard.action.my_courses_desc'),
      href: '/subjects',
      gradient: 'from-violet-600 to-indigo-500',
      icon: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
        </svg>
      ),
    },
    {
      id: 'exam-schedule',
      label: t('dashboard.action.exam_schedule'),
      description: t('dashboard.action.exam_schedule_desc'),
      href: '/exams',
      gradient: 'from-blue-600 to-cyan-500',
      icon: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      ),
    },
    {
      id: 'ai-recommendations',
      label: t('dashboard.action.ai_recommendations'),
      description: t('dashboard.action.ai_recommendations_desc'),
      href: '/recommendations',
      gradient: 'from-amber-600 to-red-500',
      icon: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
        </svg>
      ),
    },
  ];

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([
        fetchAllData(),
        fetchCurrentPlan(),
        fetchSetupStatus()
      ]);
    } finally {
      setIsRefreshing(false);
    }
  };

  const fetchSetupStatus = useCallback(async () => {
    setSetupLoading(true);
    try {
      const res = await apiClient.get('/api/v1/setup/status');
      setSetupStatus(res.data);
    } catch {
      // Non-critical — don't block the dashboard
      setSetupStatus(null);
    } finally {
      setSetupLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAllData();
    fetchCurrentPlan();
    fetchSetupStatus();

    // Polling: Auto-refresh study plan every 30 seconds to catch updates from other tabs/pages
    const interval = setInterval(() => {
      fetchCurrentPlan();
    }, 30000); // 30 seconds

    return () => clearInterval(interval);
  }, [fetchAllData, fetchCurrentPlan, fetchSetupStatus]);

  const loading = academicLoading || planLoading;

  const sortedSessions = useMemo(() => {
    const list = currentPlan?.sessions || [];
    return [...list].sort((a, b) => {
      const dayDiff = (DAY_ORDER[a.day] || 99) - (DAY_ORDER[b.day] || 99);
      if (dayDiff !== 0) return dayDiff;
      return String(a.start_time || '').localeCompare(String(b.start_time || ''));
    });
  }, [currentPlan]);

  const hoursBySubject = useMemo(() => {
    const map = {};
    (currentPlan?.sessions || []).forEach((s) => {
      const name = s.subject_name || s.subject?.name || s.course_name || t('dashboard.session_planned', 'Planned');
      map[name] = (map[name] || 0) + getSessionHours(s);
    });
    return Object.entries(map)
      .map(([name, hours]) => ({ name, hours: Math.round(hours * 10) / 10 }))
      .sort((a, b) => b.hours - a.hours)
      .slice(0, 5);
  }, [currentPlan, t]);

  const totalSessionsCount = sortedSessions.length;
  const completedSessionsCount = sortedSessions.filter((s) => s.completed).length;
  const completionPct = totalSessionsCount > 0 ? Math.round((completedSessionsCount / totalSessionsCount) * 100) : 0;
  const maxSubjectHours = hoursBySubject.length > 0 ? hoursBySubject[0].hours : 1;

  const ectsObtained = ectsProgression?.ects_obtained ?? 0;
  const ectsRequired = ectsProgression?.ects_required ?? 180;
  const ectsPct = ectsRequired > 0 ? Math.min(Math.round((ectsObtained / ectsRequired) * 100), 100) : 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 animate-slide-up">

      {/* ── Header with Streak Counter ── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-3xl font-bold text-slate-800 dark:text-white mb-1.5">
            {t('dashboard.welcome')}, <span className="text-violet-600 dark:text-violet-400 capitalize">{studentName}</span> !
          </h1>
          <p className="text-slate-500 dark:text-white/40 text-sm flex items-center gap-2">
            {academicProfile?.filiere_name && (
              <span className="px-2.5 py-0.5 rounded-md text-xs font-semibold bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
                {academicProfile.filiere_name}
              </span>
            )}
            <span>{t('dashboard.subtitle')}</span>
          </p>
        </div>

        <div className="flex items-center gap-3">
          {/* Manual Refresh Button */}
          <button
            onClick={handleManualRefresh}
            disabled={isRefreshing}
            className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200/40 dark:bg-white/5 dark:border-white/10 hover:border-violet-500/30 transition-all disabled:opacity-50 disabled:cursor-not-allowed group"
            title={t('dashboard.refresh_tooltip')}
          >
            <svg
              className={`w-5 h-5 text-slate-500 dark:text-white/60 group-hover:text-violet-650 dark:group-hover:text-violet-400 transition-colors ${isRefreshing ? 'animate-spin' : ''}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
          </button>

          {/* Active Semester Pill */}
          {academicProfile?.current_semester && (
            <div className="flex items-center gap-3 bg-violet-50 border border-violet-100 dark:bg-violet-500/10 dark:border-violet-500/20 px-4 py-2.5 rounded-2xl shadow-sm">
              <span className="text-xl">🎓</span>
              <div>
                <p className="text-xs text-slate-500 dark:text-white/50 font-medium leading-none">{t('dashboard.current_semester_label')}</p>
                <p className="text-base font-bold text-violet-700 dark:text-white mt-1">
                  S{academicProfile.current_semester}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Onboarding Setup Banner ── */}
      {!setupLoading && setupStatus && !setupStatus.is_complete && (
        <SetupProgressBanner
          hasProfile={setupStatus.has_profile}
          hasCourses={setupStatus.has_courses}
          hasAvailabilities={setupStatus.has_availabilities}
          hasPlan={setupStatus.has_plan}
        />
      )}

      {/* ── Main Widgets Grid ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8 stagger-children">
        <ECTSProgressWidget />
        <RiskSubjectsWidget />
        <UpcomingExamsWidget />
        <WeekPlanWidget />
      </div>

      {/* ── Secondary Grid (Weekly Plan Details + Academic Overview) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8 items-start">
        {/* Weekly plan quick look + upcoming sessions */}
        <Card className="lg:col-span-2 flex flex-col justify-between">
          <div>
            <div className="flex justify-between items-center mb-5">
              <h2 className="text-lg font-bold text-slate-800 dark:text-white">{t('dashboard.weekly_plan_title')}</h2>
              <Link to="/ai-plan" className="text-xs text-violet-600 hover:text-violet-700 dark:text-violet-400 dark:hover:text-violet-300 font-semibold transition-colors">
                {t('dashboard.manage_plan')}
              </Link>
            </div>

            {loading ? (
              <div className="space-y-3">
                <Skeleton height="2rem" />
                <Skeleton height="2rem" />
                <Skeleton height="2rem" />
              </div>
            ) : currentPlan ? (
              <div className="space-y-5">
                <div className="flex justify-between items-center text-sm text-slate-600 dark:text-white/60">
                  <span>{t('dashboard.plan_status')}: <span className="text-emerald-600 dark:text-emerald-400 font-bold">{t('dashboard.plan_active')}</span></span>
                  <span>{totalSessionsCount} {t('dashboard.sessions_scheduled')}</span>
                </div>

                {/* KPI counters */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-slate-50 dark:bg-white/5 p-4 rounded-xl text-center border border-slate-100 dark:border-white/5">
                    <p className="text-2xl font-bold text-slate-800 dark:text-white">{currentPlan.total_hours}h</p>
                    <p className="text-xs text-slate-500 dark:text-white/40 mt-1">{t('dashboard.total_study_hours')}</p>
                  </div>
                  <div className="bg-slate-50 dark:bg-white/5 p-4 rounded-xl text-center border border-slate-100 dark:border-white/5">
                    <p className="text-2xl font-bold text-slate-800 dark:text-white">
                      {completedSessionsCount} / {totalSessionsCount}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-white/40 mt-1">{t('dashboard.completed_sessions')}</p>
                  </div>
                </div>

                {/* Weekly completion bar */}
                <div>
                  <div className="flex justify-between items-center text-xs mb-1.5">
                    <span className="font-semibold text-slate-600 dark:text-white/70">{t('dashboard.weekly_progress')}</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">{completionPct}%</span>
                  </div>
                  <div className="w-full h-2 bg-slate-100 dark:bg-white/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full transition-all duration-500"
                      style={{ width: `${completionPct}%` }}
                    />
                  </div>
                </div>

                {/* Scheduled sessions list */}
                {sortedSessions.length > 0 && (
                  <div className="pt-1">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-white/40 mb-3">
                      {t('dashboard.upcoming_sessions')}
                    </p>
                    <div className="space-y-2">
                      {sortedSessions.slice(0, 5).map((session, idx) => {
                        const subjName = session.subject_name || session.subject?.name || session.course_name || '—';
                        const taskLabel = t(`task.${session.task_type}`, session.task_type || '');
                        const dayLabel = t(`days.${session.day}`, session.day || '');
                        const startStr = String(session.start_time || '').slice(0, 5);
                        const endStr = String(session.end_time || '').slice(0, 5);
                        return (
                          <div
                            key={session.id || `${session.day}-${startStr}-${idx}`}
                            className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-50/80 dark:bg-white/[0.03] border border-slate-100 dark:border-white/5 hover:border-emerald-200 dark:hover:border-emerald-500/30 transition-colors"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${session.completed ? 'bg-emerald-500' : 'bg-emerald-400/70'}`} />
                              <div className="min-w-0">
                                <p className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-white truncate">{subjName}</p>
                                <p className="text-[11px] text-slate-500 dark:text-white/40">
                                  {dayLabel} · {startStr}–{endStr}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 flex-shrink-0">
                              {taskLabel && (
                                <span className="hidden sm:inline-block px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30">
                                  {taskLabel}
                                </span>
                              )}
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${session.completed
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                                  : 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-white/50'
                                }`}>
                                {session.completed ? t('dashboard.session_done') : t('dashboard.session_planned')}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-white/5 flex items-center justify-between gap-3">
                      <span className="text-xs text-slate-400 dark:text-white/40">
                        {sortedSessions.length > 5
                          ? t('dashboard.more_sessions', { count: sortedSessions.length - 5 })
                          : ''}
                      </span>
                      <Link
                        to="/ai-plan"
                        className="text-xs font-semibold text-violet-600 hover:text-violet-700 dark:text-violet-400 dark:hover:text-violet-300 transition-colors"
                      >
                        {t('dashboard.view_full_schedule')} →
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center py-8">
                <p className="text-sm text-slate-500 dark:text-white/50 mb-4">
                  {setupStatus?.has_courses
                    ? t('dashboard.no_plan_courses')
                    : t('dashboard.no_plan_setup')}
                </p>
                {setupStatus?.has_courses && setupStatus?.has_availabilities ? (
                  <Link
                    to="/ai-plan"
                    className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-500 text-white text-sm font-semibold shadow-glow-sm hover:shadow-glow-violet transition-all"
                  >
                    {t('dashboard.btn_generate_plan')}
                  </Link>
                ) : (
                  <Link
                    to={setupStatus?.has_courses ? '/availabilities' : '/subjects'}
                    className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-white text-sm font-semibold hover:bg-slate-100 dark:hover:bg-white/10 transition-all"
                  >
                    {setupStatus?.has_courses ? t('dashboard.btn_set_availabilities') : t('dashboard.btn_select_courses')} →
                  </Link>
                )}
              </div>
            )}
          </div>
        </Card>

        {/* Right column: Real academic insights (Hours by subject + Active semester) */}
        <div className="flex flex-col gap-6">
          {/* Card 1: Study Hours by Subject */}
          <Card>
            <h3 className="text-sm font-bold text-slate-800 dark:text-white mb-4 flex items-center gap-2">
              <span>📊</span>
              <span>{t('dashboard.hours_by_subject_title')}</span>
            </h3>
            {hoursBySubject.length > 0 ? (
              <div className="space-y-3">
                {hoursBySubject.map((item) => {
                  const pct = Math.max(10, Math.round((item.hours / maxSubjectHours) * 100));
                  return (
                    <div key={item.name}>
                      <div className="flex justify-between items-center text-xs mb-1 gap-2">
                        <span className="font-medium text-slate-700 dark:text-white/80 truncate">{item.name}</span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400 flex-shrink-0">{item.hours}h</span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 dark:bg-white/10 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-white/40 leading-relaxed">
                {t('dashboard.hours_by_subject_empty')}
              </p>
            )}
          </Card>

          {/* Card 2: Active Program & Semester Summary */}
          <Card>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-slate-800 dark:text-white flex items-center gap-2">
                <span>🎓</span>
                <span>{t('dashboard.active_semester_title')}</span>
              </h3>
              {academicProfile?.current_semester && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
                  S{academicProfile.current_semester}
                </span>
              )}
            </div>

            <div className="space-y-3 text-xs">
              {academicProfile?.university_name && (
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-100 dark:border-white/5">
                  <p className="font-bold text-slate-800 dark:text-white truncate">{academicProfile.university_name}</p>
                  <p className="text-slate-500 dark:text-white/50 truncate mt-0.5">
                    {academicProfile.filiere_name || academicProfile.cursus_name || '—'}
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between py-1">
                <span className="text-slate-500 dark:text-white/50">{t('dashboard.retake_label')}</span>
                <div className="flex gap-1.5 flex-wrap justify-end">
                  {academicProfile?.retake_semesters?.length > 0 ? (
                    academicProfile.retake_semesters.map((s) => (
                      <span
                        key={s}
                        className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
                      >
                        ⚠ S{s}
                      </span>
                    ))
                  ) : (
                    <span className="font-semibold text-slate-700 dark:text-white/70">{t('dashboard.no_retake')}</span>
                  )}
                </div>
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <span className="text-slate-500 dark:text-white/50">{t('dashboard.ects_summary_label')}</span>
                  <span className="font-bold text-violet-600 dark:text-violet-400">
                    {ectsObtained.toFixed(0)} / {ectsRequired.toFixed(0)} ECTS
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-100 dark:bg-white/10 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-violet-600 to-indigo-500 rounded-full"
                    style={{ width: `${ectsPct}%` }}
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-white/5 flex items-center justify-between">
                <Link
                  to="/preferences"
                  className="font-semibold text-slate-500 hover:text-slate-800 dark:text-white/50 dark:hover:text-white transition-colors"
                >
                  {t('dashboard.edit_profile')}
                </Link>
                <Link
                  to="/progression"
                  className="font-semibold text-violet-600 hover:text-violet-700 dark:text-violet-400 dark:hover:text-violet-300 transition-colors"
                >
                  {t('dashboard.view_progression')} →
                </Link>
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* ── Quick Actions ── */}
      <div>
        <h2 className="text-lg font-bold text-slate-800 dark:text-white mb-4">{t('dashboard.shortcuts_title')}</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {quickActions.map((action) => (
            <Link
              key={action.id}
              id={`quick-action-${action.id}`}
              to={action.href}
              className="flex items-center gap-4 p-5 rounded-2xl border border-slate-100 dark:border-white/10 bg-white dark:bg-white/[0.04] hover:bg-slate-50 dark:hover:bg-white/[0.07] hover:border-violet-500/20 dark:hover:border-violet-500/30 transition-all duration-300 hover:-translate-y-1 shadow-sm hover:shadow-md"
            >
              <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${action.gradient} flex items-center justify-center text-white flex-shrink-0 shadow-sm`}>
                {action.icon}
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-800 dark:text-white">{action.label}</p>
                <p className="text-xs text-slate-500 dark:text-white/40 mt-0.5">{action.description}</p>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
};

export default DashboardPage;
