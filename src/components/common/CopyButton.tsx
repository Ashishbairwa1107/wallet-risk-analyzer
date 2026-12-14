import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyToClipboard } from '@/utils/formatters';
import { toast } from 'sonner';

interface CopyButtonProps {
  value: string;
  label?: string;
  toastMessage?: string;
  className?: string;
  showText?: boolean;
}

export function CopyButton({
  value,
  label = 'Copy to clipboard',
  toastMessage = 'Copied to clipboard',
  className = '',
  showText = false,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopied(true);
      toast.success(toastMessage);
      setTimeout(() => setCopied(false), 1600);
    } else {
      toast.error('Unable to copy to clipboard');
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={label}
      title={label}
      className={`inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-400 dark:hover:border-sky-500/40 dark:hover:text-sky-300 ${className}`}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-emerald-500" />
      ) : (
        <Copy className="h-3.5 w-3.5" />
      )}
      {showText && <span className="text-[11px] font-medium">{copied ? 'Copied' : 'Copy'}</span>}
    </button>
  );
}
