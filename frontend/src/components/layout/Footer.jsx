import { useLanguage } from '../../context/LanguageContext';

const Footer = () => {
  const { t } = useLanguage();
  const links = [
    { key: 'footer.about', fallback: 'About' },
    { key: 'footer.docs', fallback: 'Documentation' },
    { key: 'footer.support', fallback: 'Support' },
  ];

  return (
    <footer className="mt-auto border-t border-slate-100 bg-white dark:border-white/[0.06] dark:bg-white/[0.02]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex flex-col md:flex-row justify-between items-center gap-4">
          {/* Brand */}
          <div className="flex items-center gap-2.5">
            <div className="w-6 h-6 rounded-lg bg-gradient-to-br from-violet-600 to-indigo-500 flex items-center justify-center text-white">
              <span className="text-xs">✦</span>
            </div>
            <span className="text-sm text-slate-450 dark:text-white/30 font-medium">
              © 2026 <span className="gradient-text font-semibold">AI Study Planner</span>
            </span>
          </div>

          {/* Links */}
          <div className="flex items-center gap-6">
            {links.map((item) => (
              <a
                key={item.key}
                href="#"
                className="text-xs text-slate-450 hover:text-slate-700 transition-colors duration-200 dark:text-white/30 dark:hover:text-white/70"
              >
                {t(item.key, item.fallback)}
              </a>
            ))}
          </div>

          {/* Status */}
          <div className="flex items-center gap-2 text-xs text-slate-450 dark:text-white/30">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            {t('footer.status', 'All services operational')}
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
