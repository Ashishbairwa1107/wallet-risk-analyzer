import { AlertTriangle, KeyRound } from 'lucide-react';
import { ContractOwnershipDetails, ContractPermissionEntry } from '@/types/wallet';
import { CopyButton } from '@/components/common/CopyButton';

interface ContractPermissionsSectionProps {
  ownership: ContractOwnershipDetails;
  permissions: ContractPermissionEntry[];
}

export function ContractPermissionsSection({
  ownership,
  permissions,
}: ContractPermissionsSectionProps) {
  const capabilityFlags = [
    { label: 'Ownership Transfer', active: ownership.hasOwnershipTransfer },
    { label: 'Renounce Ownership', active: ownership.hasRenounceOwnership },
    { label: 'Role-Based Access', active: ownership.hasRoleBasedAccess },
    { label: 'Upgradeable', active: ownership.isUpgradeable },
    { label: 'Pausable', active: ownership.isPausable },
    { label: 'Minting', active: ownership.hasMinting },
    { label: 'Burning', active: ownership.hasBurning },
    { label: 'Blacklisting', active: ownership.hasBlacklisting },
    { label: 'Emergency Withdraw', active: ownership.hasEmergencyWithdraw },
  ];

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#263449] dark:bg-[#172033]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-[#263449]">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-[#14B8A6]" />
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
              4. Contract Permissions & Ownership
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
              Administrative control posture, privileged functions, and upgradeability inspection
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(ownership.controlClassifications || ['Unknown / Insufficient Data']).map((cls) => (
            <span
              key={cls}
              className="rounded-full border border-[#38BDF8]/30 bg-[#38BDF8]/10 px-2.5 py-0.5 text-xs font-semibold text-[#0284C7] dark:text-[#38BDF8]"
            >
              {cls}
            </span>
          ))}
        </div>
      </div>

      {/* Owner & Admin Addresses */}
      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-[#263449] dark:bg-[#111827]">
          <span className="text-slate-500 dark:text-[#94A3B8]">Detected Owner Address</span>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="truncate font-mono font-semibold text-slate-900 dark:text-[#F8FAFC]">
              {ownership.ownerAddress || 'Not detected / Unavailable'}
            </span>
            {ownership.ownerAddress && (
              <CopyButton value={ownership.ownerAddress} label="Copy owner address" />
            )}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-[#263449] dark:bg-[#111827]">
          <span className="text-slate-500 dark:text-[#94A3B8]">Proxy Admin Address</span>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="truncate font-mono font-semibold text-slate-900 dark:text-[#F8FAFC]">
              {ownership.proxyAdminAddress || 'None / Not Applicable'}
            </span>
            {ownership.proxyAdminAddress && (
              <CopyButton value={ownership.proxyAdminAddress} label="Copy proxy admin address" />
            )}
          </div>
        </div>
      </div>

      {/* Capability Chips */}
      <div className="mt-4 flex flex-wrap gap-2">
        {capabilityFlags.map((flag) => (
          <span
            key={flag.label}
            className={`rounded-md border px-2.5 py-1 text-[11px] font-medium ${
              flag.active
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                : 'border-slate-200 bg-slate-50 text-slate-400 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-500'
            }`}
          >
            {flag.label}: {flag.active ? 'Detected' : 'Not Detected'}
          </span>
        ))}
      </div>

      {/* Privileged Functions Table */}
      <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200 dark:border-[#263449]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
            <tr>
              <th className="px-4 py-2.5">Function Name</th>
              <th className="px-4 py-2.5">Access Modifier / Role</th>
              <th className="px-4 py-2.5">Permission Holder</th>
              <th className="px-4 py-2.5">Description & Risk</th>
              <th className="px-4 py-2.5">Severity</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-[#263449]">
            {permissions.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-4 text-center text-slate-500 dark:text-[#94A3B8]">
                  No privileged administrative functions identified from available ABI or source code.
                </td>
              </tr>
            ) : (
              permissions.map((perm) => (
                <tr key={perm.functionName} className="hover:bg-slate-50/70 dark:hover:bg-[#111827]/50">
                  <td className="px-4 py-3 font-mono font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    {perm.functionName}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-300">
                    {perm.accessModifierOrRole}
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-600 dark:text-[#94A3B8]">
                    {perm.permissionHolder}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-[#94A3B8]">
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      {perm.functionDescription}
                    </p>
                    <p className="mt-0.5 text-[11px]">{perm.potentialRisk}</p>
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-[#263449] dark:bg-[#111827] dark:text-slate-200">
                      {perm.severity}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Ownership Renouncement Caveat */}
      <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-[#263449] dark:bg-[#111827] dark:text-[#94A3B8]">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
        <span>
          {ownership.safetyCaveat ||
            'Ownership renouncement does not automatically guarantee contract safety; proxy admins, role permissions, or immutable code flaws may still exist.'}
        </span>
      </div>
    </section>
  );
}
