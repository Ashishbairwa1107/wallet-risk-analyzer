import { BlockchainNetworkId } from '@/types/wallet';
import { SUPPORTED_NETWORKS } from '@/utils/validators';
import { Globe } from 'lucide-react';

interface BlockchainSelectorProps {
  value: BlockchainNetworkId;
  onChange: (value: BlockchainNetworkId) => void;
  label?: string;
  disabled?: boolean;
  id?: string;
}

export function BlockchainSelector({
  value,
  onChange,
  label,
  disabled = false,
  id = 'blockchain-selector',
}: BlockchainSelectorProps) {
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
        <Globe className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-500 dark:text-sky-400" />
        <select
          id={id}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value as BlockchainNetworkId)}
          className="w-full appearance-none rounded-xl border border-slate-300/90 bg-white py-2.5 pl-9 pr-8 text-sm font-medium text-slate-900 transition focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:border-[#263654] dark:bg-[#0D1526] dark:text-slate-100 dark:focus:border-sky-400 dark:focus:ring-sky-400/20"
        >
          {SUPPORTED_NETWORKS.map((net) => (
            <option key={net.id} value={net.id} disabled={!net.active}>
              {net.name} ({net.symbol}) — {net.statusLabel}
            </option>
          ))}
        </select>
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
          ▾
        </span>
      </div>
    </div>
  );
}
