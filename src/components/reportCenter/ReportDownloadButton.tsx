import { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { downloadReportFile } from '@/services/reportCenterService';

interface ReportDownloadButtonProps {
  reportId: string;
  fileName?: string;
  disabled?: boolean;
  label?: string;
  variant?: 'primary' | 'secondary' | 'compact';
  useDemoMode?: boolean;
}

export function ReportDownloadButton({
  reportId,
  fileName,
  disabled = false,
  label = 'Download PDF',
  variant = 'primary',
  useDemoMode = false,
}: ReportDownloadButtonProps) {
  const [downloading, setDownloading] = useState(false);

  const handleClick = async () => {
    if (disabled || downloading) return;
    setDownloading(true);
    try {
      const savedName = await downloadReportFile(reportId, fileName, { useDemoMode });
      toast.success(`Downloaded ${savedName}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to download PDF report.');
    } finally {
      setDownloading(false);
    }
  };

  const styles =
    variant === 'primary'
      ? 'bg-[#FFC400] text-slate-950 hover:bg-[#FFBF00] shadow-sm shadow-amber-400/30 font-semibold px-3.5 py-2 text-xs'
      : variant === 'compact'
        ? 'bg-[#FFC400] text-slate-950 hover:bg-[#FFBF00] font-semibold px-2.5 py-1.5 text-[11px]'
        : 'border border-slate-200 bg-white text-slate-700 hover:border-amber-400 hover:text-amber-700 dark:border-[#263654] dark:bg-[#0F172A] dark:text-slate-200 dark:hover:border-amber-400 dark:hover:text-amber-300 font-semibold px-3 py-1.5 text-xs';

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled || downloading}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${styles}`}
    >
      {downloading ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <Download className="h-3.5 w-3.5" />
      )}
      <span>{downloading ? 'Downloading...' : label}</span>
    </button>
  );
}
