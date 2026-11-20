import PropTypes from 'prop-types';

const ECTSBreakdown = ({ breakdown = [] }) => {
  const maxSem = Math.max(
    6,
    ...breakdown.map((b) => parseInt(String(b.semester).replace('S', ''), 10) || 0)
  );
  const semesters = Array.from({ length: maxSem }, (_, i) => `S${i + 1}`);

  return (
    <div className="space-y-4">
      {semesters.map((sem) => {
        const semNum = sem.replace('S', '');
        const data = breakdown.find((b) => String(b.semester) === sem || String(b.semester) === semNum) || { obtained: 0, total: 30 };
        const obtained = data.obtained ?? data.ects_obtained ?? 0;
        const total = data.total ?? data.ects_required ?? 30;
        const percentage = total > 0 ? Math.min(Math.round((obtained / total) * 100), 100) : 0;

        return (
          <div key={sem} className="p-4 rounded-xl border border-slate-100 dark:border-white/5 bg-slate-50 dark:bg-white/[0.01] hover:bg-slate-100 dark:hover:bg-white/[0.03] transition-colors">
            <div className="flex justify-between items-center mb-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-800 dark:text-white">{sem}</span>
                {percentage === 100 && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                    ✓ 100%
                  </span>
                )}
              </div>
              <span className="text-xs text-slate-500 dark:text-white/50">
                <span className="text-violet-600 dark:text-violet-400 font-bold">{obtained.toFixed(1)}</span> / {total.toFixed(1)} ECTS
              </span>
            </div>

            {/* Horizontal progress bar */}
            <div className="w-full h-2 bg-slate-200 dark:bg-white/5 rounded-full overflow-hidden border border-slate-200 dark:border-white/5">
              <div
                className={`h-full rounded-full transition-all duration-1000 ease-out ${
                  percentage === 100
                    ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                    : 'bg-gradient-to-r from-violet-600 to-indigo-500'
                }`}
                style={{ width: `${percentage}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

ECTSBreakdown.propTypes = {
  breakdown: PropTypes.arrayOf(
    PropTypes.shape({
      semester: PropTypes.string.isRequired,
      obtained: PropTypes.number.isRequired,
      total: PropTypes.number.isRequired,
    })
  ),
};

export default ECTSBreakdown;
