import { AlertCircle, Search } from 'lucide-react';

interface WalletInputProps {
  value: string;
  onChange: (value: string) => void;
  error?: string;
  placeholder?: string;
  label?: string;
  disabled?: boolean;
  id?: string;
}

export function WalletInput({
  value,
  onChange,
  error,
  placeholder = 'Enter public wallet address (e.g. 0x7a3d...e28a)',
  label,
  disabled = false,
  id = 'wallet-address-input',
}: WalletInputProps) {
  return (
    <div className="w-full">
      {label && (
        <label
          htmlFor={id}
          className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
        >
          {label}
        </label>
      )}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
        <input
          id={id}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          placeholder={placeholder}
          spellCheck={false}
          autoComplete="off"
          className={`w-full rounded-xl border bg-white py-2.5 pl-10 pr-3.5 font-mono text-sm text-slate-900 placeholder-slate-400 transition focus:outline-none focus:ring-2 dark:bg-[#0D1526] dark:text-slate-100 dark:placeholder-slate-500 ${
            error
              ? 'border-red-500 focus:ring-red-500/20'
              : 'border-slate-300/90 focus:border-blue-500 focus:ring-blue-500/20 dark:border-[#263654] dark:focus:border-sky-400 dark:focus:ring-sky-400/20'
          }`}
        />
      </div>
      {error && (
        <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-red-500">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
