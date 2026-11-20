import { Link, useLocation } from 'react-router-dom';
import { useAcademicData } from '../../context/AcademicDataContext';
import { useLanguage } from '../../context/LanguageContext';

const STEPPER_ROUTES = ['/preferences', '/subjects', '/constraints', '/availabilities', '/ai-plan', '/planner'];

const PlanningStepper = () => {
  const { pathname } = useLocation();
  const { academicProfile, subjects } = useAcademicData();
  const { t } = useLanguage();

  // Show stepper only on the planning workflow pages
  const isWorkflowPage = STEPPER_ROUTES.some((r) => pathname === r || pathname.startsWith(`${r}/`));
  if (!isWorkflowPage) return null;

  const steps = [
    {
      id: 1,
      path: '/preferences',
      matchPaths: ['/preferences'],
      label: t('stepper.profile', 'Profil & Semestre'),
    },
    {
      id: 2,
      path: '/subjects',
      matchPaths: ['/subjects'],
      label: t('stepper.courses', 'Cours & Groupes'),
    },
    {
      id: 3,
      path: '/constraints',
      matchPaths: ['/constraints'],
      label: t('stepper.constraints', 'Contraintes'),
    },
    {
      id: 4,
      path: '/availabilities',
      matchPaths: ['/availabilities'],
      label: t('stepper.availabilities', 'Disponibilités & Horaires'),
    },
    {
      id: 5,
      path: '/ai-plan',
      matchPaths: ['/ai-plan', '/planner'],
      label: t('stepper.ai_plan', 'KI-Emploi du temps'),
    },
  ];

  const activeIndex = steps.findIndex((step) =>
    step.matchPaths.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  );

  const hasProfile = Boolean(academicProfile?.cursus_id && academicProfile?.current_semester);
  const hasCourses = Array.isArray(subjects) && subjects.length > 0;

  const isStepCompleted = (index) => {
    if (index === activeIndex) return false;
    if (index === 0) return hasProfile;
    if (index === 1) return hasCourses;
    return index < activeIndex;
  };

  return (
    <div className="mb-6 w-full overflow-x-auto">
      <div className="min-w-[620px] bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-white/10 rounded-2xl px-5 py-3.5 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          {steps.map((step, index) => {
            const active = index === activeIndex;
            const completed = isStepCompleted(index);
            const isLast = index === steps.length - 1;

            return (
              <div key={step.id} className={`flex items-center ${isLast ? '' : 'flex-1'}`}>
                <Link
                  to={step.path}
                  className="flex items-center gap-2.5 group focus:outline-none flex-shrink-0"
                >
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all duration-200 ${
                      active
                        ? 'bg-blue-600 text-white shadow-md shadow-blue-500/30 ring-4 ring-blue-500/15'
                        : completed
                        ? 'bg-emerald-500 text-white'
                        : 'bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-white/40 group-hover:bg-slate-200 dark:group-hover:bg-white/20'
                    }`}
                  >
                    {completed ? (
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    ) : (
                      step.id
                    )}
                  </div>
                  <span
                    className={`text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
                      active
                        ? 'text-blue-700 dark:text-blue-400'
                        : completed
                        ? 'text-emerald-700 dark:text-emerald-400 group-hover:text-emerald-800'
                        : 'text-slate-400 dark:text-white/40 group-hover:text-slate-700 dark:group-hover:text-white/70'
                    }`}
                  >
                    {step.label}
                  </span>
                </Link>

                {!isLast && (
                  <div
                    className={`h-[2px] flex-1 mx-3 rounded-full transition-colors ${
                      completed
                        ? 'bg-emerald-400 dark:bg-emerald-500/60'
                        : 'bg-slate-200 dark:bg-white/10'
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default PlanningStepper;
