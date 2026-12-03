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
      className={`inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:border-slate-300 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8] dark:hover:border-slate-600 dark:hover:text-[#F8FAFC] ${className}`}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-[#22C55E]" />
      ) : (
        <Copy className="h-3.5 w-3.5" />
      )}
      {showText && <span className="text-[11px] font-medium">{copied ? 'Copied' : 'Copy'}</span>}
    </button>
  );
}
