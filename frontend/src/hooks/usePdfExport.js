/**
 * usePdfExport — Reusable hook for exporting a study plan as PDF
 * Calls /api/v1/exports/plans/{planId}/pdf and triggers an automatic download
 */
import { useState, useCallback } from 'react';
import { App } from 'antd';
import apiClient from '../api/client';
import { useLanguage } from '../context/LanguageContext';

/**
 * @returns {{ exportPdf: Function, exporting: boolean, exportError: string|null }}
 */
const usePdfExport = () => {
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(null);
  const { lang, t } = useLanguage();
  const { message } = App.useApp();

  const exportPdf = useCallback(async (planId, filename, documentLabel) => {
    if (!planId) return;
    setExporting(true);
    setExportError(null);

    const activeLang = lang || 'fr';
    const resolvedFilename = filename || `study_plan_${planId}_${activeLang}.pdf`;
    const resolvedLabel = documentLabel || t('export.study_plan_default', 'Study Plan');

    try {
      const response = await apiClient.post(
        `/api/v1/exports/plans/${planId}/pdf`,
        {},
        {
          params: { lang: activeLang },
          headers: { 'Accept-Language': activeLang },
          responseType: 'blob',
        }
      );

      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = resolvedFilename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      message.success(t('export.notify_pdf_success', { label: resolvedLabel }));
    } catch (err) {
      const detail = err.response?.data?.detail;
      const errMsg =
        typeof detail === 'string'
          ? detail
          : t('export.notify_pdf_error', { label: resolvedLabel });
      setExportError(errMsg);
      message.error(errMsg);
    } finally {
      setExporting(false);
    }
  }, [lang, t, message]);

  return { exportPdf, exporting, exportError };
};

export default usePdfExport;
