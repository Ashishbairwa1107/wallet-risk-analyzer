import { apiClient, ApiError, isApiConfigured } from './api';
import {
  BlockchainNetworkId,
  ContractAnalysisResult,
  ContractAnalysisType,
  ContractComparisonResult,
  ContractHistoryItem,
} from '@/types/wallet';
import { generateSmartContractPdf } from '@/utils/pdfReport';

export interface ContractServiceOptions {
  useDemoMode?: boolean;
}

export interface AnalyzeContractPayload {
  contractAddress: string;
  blockchain: BlockchainNetworkId;
  contractName?: string;
  analysisType: ContractAnalysisType;
}

export const DEMO_SAMPLE_CONTRACTS = [
  {
    address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
    name: 'Tether USD (Sample Verified Token)',
    scenario: 'verified-admin',
  },
  {
    address: '0x7a250d5630b4cf539739df2c5dacb4c659f2488d',
    name: 'Sample Vulnerable Vault Fixture',
    scenario: 'high-risk-vault',
  },
  {
    address: '0x9999999999999999999999999999999999999999',
    name: 'Unverified Bytecode Contract (Sample)',
    scenario: 'unverified',
  },
];

let demoContractHistoryStore: ContractAnalysisResult[] = [];

function buildDemoContractResult(payload: AnalyzeContractPayload): ContractAnalysisResult {
  const addr = payload.contractAddress.trim().toLowerCase();
  const now = new Date().toISOString();
  const isUnverified = addr.endsWith('999999');
  const isHighRiskVault = addr === '0x7a250d5630b4cf539739df2c5dacb4c659f2488d';

  if (isUnverified) {
    return {
      analysisId: `demo-sc-${Date.now()}`,
      contractAddress: addr,
      normalizedAddress: addr,
      blockchain: payload.blockchain,
      analysisType: payload.analysisType,
      dataSource: 'demo',
      contractMetadata: {
        contractAddress: addr,
        normalizedAddress: addr,
        contractName: payload.contractName || null,
        blockchain: payload.blockchain,
        contractCreator: '0x4b92c810e7d1a5532c90f61238a4b7c9d01e345f',
        deploymentTxHash: '0x8f1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8',
        deploymentBlock: 19842110,
        deploymentTimestamp: '2026-06-14T08:15:00.000Z',
        contractBalanceEth: 4.25,
        contractBalanceWei: '4250000000000000000',
        contractType: 'Unverified Bytecode Contract',
        verificationStatus: 'Unverified Source Code',
        compilerVersion: null,
        optimizationUsed: null,
        runs: null,
        evmVersion: null,
        licenseType: null,
        abiAvailable: false,
        abiFunctionCount: 0,
        bytecodeSizeBytes: 3420,
        isProxy: false,
        proxyType: null,
        implementationAddress: null,
        proxyAdminAddress: null,
        isMultiFile: false,
        sourceFileCount: 0,
        sourceFilePaths: [],
        sourceBytes: 0,
        sourceTruncated: false,
        sourceLimitations: {
          sourceAvailable: false,
          canRunSourceChecks: false,
          canRunAbiChecks: false,
          canRunBytecodeChecks: true,
          canRunOnChainChecks: true,
          performedChecks: [
            'Deployed bytecode presence & size inspection',
            'Opcode-level risk indicators (DELEGATECALL, SELFDESTRUCT, ORIGIN)',
            'EIP-1967 / EIP-1167 proxy storage-slot inspection',
            'On-chain interaction & value flow screening',
          ],
          unavailableChecks: [
            'Solidity line-level reentrancy and state-ordering checks',
            'Modifier-level access control verification',
            'Compiler arithmetic & signature replay checks',
          ],
          note: 'Verified source code is unavailable. Automated screening is restricted to EVM bytecode and on-chain behavior.',
        },
      },
      verificationStatus: 'Unverified Source Code',
      compilerVersion: null,
      contractType: 'Unverified Bytecode Contract',
      ownershipDetails: {
        ownerAddress: null,
        proxyAdminAddress: null,
        ownershipRenouncedOnChain: false,
        hasOwnershipTransfer: false,
        hasRenounceOwnership: false,
        hasRoleBasedAccess: false,
        isUpgradeable: false,
        isPausable: false,
        hasMinting: false,
        hasBurning: false,
        hasBlacklisting: false,
        hasEmergencyWithdraw: false,
        controlClassifications: ['Unknown / Insufficient Data'],
        primaryControlModel: 'Unknown / Insufficient Data',
        safetyCaveat:
          'Unverified bytecode prevents static confirmation of ownership or administrative guards.',
      },
      permissionDetails: [],
      vulnerabilityFindings: [
        {
          id: 'demo-fnd-bytecode-sd',
          vulnerabilityName: 'SELFDESTRUCT Opcode Present in Unverified Bytecode',
          category: 'Self-Destruct Risk',
          severity: 'High',
          confidence: 'Confirmed Pattern',
          findingOrigin: 'Bytecode Analysis Finding',
          affectedFunction: 'Unverified Bytecode',
          sourceLocation: null,
          explanation:
            'Bytecode disassembly detected a SELFDESTRUCT (0xff) instruction without verified Solidity source.',
          potentialImpact:
            'Depending on access guards inside unverified bytecode, ETH balances could be forcibly swept.',
          evidence: 'Opcode SELFDESTRUCT (0xff) count: 1 across 3420 bytes (Demo Sample).',
          recommendedMitigation:
            'Require verified source code on Etherscan before interacting or depositing funds.',
        },
      ],
      activityFindings: [
        {
          id: 'demo-act-fail',
          activityName: 'Elevated Failed Transaction Ratio',
          findingOrigin: 'On-Chain Behavioral Observation',
          transactionHash: '0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
          timestamp: '2026-12-01T14:10:00.000Z',
          involvedWalletAddress: '0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a',
          transactionValue: 0.5,
          asset: 'ETH',
          explanation: '6 of 20 recent calls reverted (30.0%). Unusual activity does not prove malicious intent.',
          severity: 'Low',
        },
      ],
      activitySummary: {
        activityAvailable: true,
        provider: 'demo',
        totalObservedTx: 20,
        failedTxCount: 6,
        uniqueInteractors: 9,
        tokenTransferCount: 0,
        timeline: [
          { date: '2026-11-29', txCount: 6, failedCount: 1, volumeEth: 1.4 },
          { date: '2026-11-30', txCount: 8, failedCount: 3, volumeEth: 2.1 },
          { date: '2026-12-01', txCount: 6, failedCount: 2, volumeEth: 0.75 },
        ],
        statusNote: 'DEMO DATA — Illustrative unverified contract behavioral timeline.',
      },
      riskScore: 35,
      riskLevel: 'MODERATE',
      riskCategory: 'Moderate Risk',
      severityCounts: { Critical: 0, High: 1, Medium: 0, Low: 0, Informational: 0 },
      riskBreakdown: [
        { category: 'Reentrancy', findings: 0, riskContribution: 0 },
        { category: 'Access Control', findings: 0, riskContribution: 0 },
        { category: 'Arithmetic', findings: 0, riskContribution: 0 },
        { category: 'External Calls', findings: 0, riskContribution: 0 },
        { category: 'Ownership', findings: 0, riskContribution: 0 },
        { category: 'Other Risks', findings: 2, riskContribution: 35 },
      ],
      majorFactors: [
        '1 High-severity bytecode finding detected.',
        'Verified source code is unavailable; uncertainty floor applied.',
      ],
      recommendedActions: [
        {
          priority: 'Immediate',
          relatedFinding: 'Source Code Unavailable',
          category: 'Transparency & Verification',
          action: 'Verify and publish Solidity source code before trusting funds to this contract.',
        },
      ],
      analysisCoverage: {
        coveragePercentage: 38,
        insufficientData: true,
        verificationStatus: 'Unverified Source Code',
        sourceAnalyzed: false,
        bytecodeAnalyzed: true,
        onChainBehaviorAnalyzed: true,
        summary: 'Limited coverage: verified source code unavailable; only bytecode & on-chain screening ran.',
      },
      analysisEngine: 'WRA Solidity & Bytecode Static Analyzer (Demo Mode)',
      analyzerVersion: 'wra-static-analyzer-v1.0.0',
      slitherStatus: 'disabled',
      slitherMessage: 'Demo Mode sample output.',
      modelVersion: 'unavailable',
      mlAnalysis: {
        modelStatus: 'unavailable',
        predictions: null,
        explanation: 'No contract vulnerability ML artifact loaded (Demo Mode).',
      },
      analysisStatus: 'partial',
      disclaimer:
        'DEMO DATA — Illustrative sample screening output only. Not a replacement for a manual security audit.',
      generatedAt: now,
      updatedAt: now,
    };
  }

  if (isHighRiskVault) {
    return {
      analysisId: `demo-sc-${Date.now()}`,
      contractAddress: addr,
      normalizedAddress: addr,
      blockchain: payload.blockchain,
      analysisType: payload.analysisType,
      dataSource: 'demo',
      contractMetadata: {
        contractAddress: addr,
        normalizedAddress: addr,
        contractName: payload.contractName || 'SampleVulnerableVault',
        blockchain: payload.blockchain,
        contractCreator: '0x4b92c810e7d1a5532c90f61238a4b7c9d01e345f',
        deploymentTxHash: '0xaaaa1111bbbb2222cccc3333dddd4444eeee5555ffff66667777888899990000',
        deploymentBlock: 20104500,
        deploymentTimestamp: '2026-08-21T11:30:00.000Z',
        contractBalanceEth: 18.4,
        contractBalanceWei: '18400000000000000000',
        contractType: 'DeFi Protocol / Pool / Vault',
        verificationStatus: 'Verified Source Code',
        compilerVersion: 'v0.7.6+commit.7338295f',
        optimizationUsed: true,
        runs: 200,
        evmVersion: 'istanbul',
        licenseType: 'MIT',
        abiAvailable: true,
        abiFunctionCount: 9,
        bytecodeSizeBytes: 6140,
        isProxy: false,
        proxyType: null,
        implementationAddress: null,
        proxyAdminAddress: null,
        isMultiFile: false,
        sourceFileCount: 1,
        sourceFilePaths: ['SampleVulnerableVault.sol'],
        sourceBytes: 4280,
        sourceTruncated: false,
        sourceLimitations: {
          sourceAvailable: true,
          canRunSourceChecks: true,
          canRunAbiChecks: true,
          canRunBytecodeChecks: true,
          canRunOnChainChecks: true,
          performedChecks: [
            'Solidity source-code static vulnerability patterns (Categories A–L)',
            'Compiler version & arithmetic checks',
            'ABI & permission mapping',
            'On-chain interaction & value flow screening',
          ],
          unavailableChecks: [],
          note: 'Demo verified contract fixture analyzed.',
        },
      },
      verificationStatus: 'Verified Source Code',
      compilerVersion: 'v0.7.6+commit.7338295f',
      contractType: 'DeFi Protocol / Pool / Vault',
      ownershipDetails: {
        ownerAddress: '0x4b92c810e7d1a5532c90f61238a4b7c9d01e345f',
        proxyAdminAddress: null,
        ownershipRenouncedOnChain: false,
        hasOwnershipTransfer: true,
        hasRenounceOwnership: false,
        hasRoleBasedAccess: false,
        isUpgradeable: false,
        isPausable: true,
        hasMinting: false,
        hasBurning: false,
        hasBlacklisting: false,
        hasEmergencyWithdraw: true,
        controlClassifications: ['Owner Controlled', 'Pausable'],
        primaryControlModel: 'Owner Controlled',
        safetyCaveat:
          'Ownership renouncement does not automatically guarantee safety if unguarded external calls or logic flaws exist.',
      },
      permissionDetails: [
        {
          functionName: 'emergencyWithdraw()',
          accessModifierOrRole: 'onlyOwner',
          permissionHolder: '0x4b92c810e7d1a5532c90f61238a4b7c9d01e345f',
          functionDescription: 'Withdraws native currency reserves from the vault.',
          potentialRisk: 'Privileged withdrawal could sweep contract funds unilaterally.',
          severity: 'High',
        },
        {
          functionName: 'setFee(uint256)',
          accessModifierOrRole: 'Unverified / Public',
          permissionHolder: 'Unknown',
          functionDescription: 'Updates protocol fee parameter.',
          potentialRisk: 'Missing access control allows arbitrary callers to alter fees.',
          severity: 'High',
        },
      ],
      vulnerabilityFindings: [
        {
          id: 'demo-fnd-reentrancy',
          vulnerabilityName: 'Potential Reentrancy (Checks-Effects-Interactions Violation)',
          category: 'Reentrancy Risk',
          severity: 'High',
          confidence: 'Confirmed Pattern',
          findingOrigin: 'Static Analysis Finding',
          affectedFunction: 'withdraw(uint256 amount)',
          sourceLocation: { file: 'SampleVulnerableVault.sol', startLine: 42, endLine: 55 },
          explanation:
            'Function "withdraw" invokes msg.sender.call{value: amount}("") before zeroing balances[msg.sender].',
          potentialImpact: 'A malicious contract fallback can recursively drain vault ETH.',
          evidence: 'External call at line 47 followed by state update "balances[msg.sender] -= amount" at line 49.',
          recommendedMitigation:
            'Apply Checks-Effects-Interactions and add OpenZeppelin ReentrancyGuard (nonReentrant).',
        },
        {
          id: 'demo-fnd-access',
          vulnerabilityName: 'Sensitive Function Missing Access Control',
          category: 'Access Control',
          severity: 'Critical',
          confidence: 'Potential Concern',
          findingOrigin: 'Static Analysis Finding',
          affectedFunction: 'sweep(address token)',
          sourceLocation: { file: 'SampleVulnerableVault.sol', startLine: 68, endLine: 74 },
          explanation: 'External function "sweep" has no authorization modifier or msg.sender check.',
          potentialImpact: 'Any external address can sweep ERC-20 balances held by the vault.',
          evidence: 'Modifiers: [none] on sweep(address token).',
          recommendedMitigation: 'Protect sweep() with onlyOwner or role-based access control.',
        },
        {
          id: 'demo-fnd-arith',
          vulnerabilityName: 'Solidity Pre-0.8 Arithmetic Without SafeMath',
          category: 'Integer Arithmetic',
          severity: 'Medium',
          confidence: 'Confirmed Pattern',
          findingOrigin: 'Static Analysis Finding',
          affectedFunction: 'File-wide arithmetic',
          sourceLocation: { file: 'SampleVulnerableVault.sol', startLine: 1, endLine: 4 },
          explanation: 'Pragma ^0.7.6 lacks checked arithmetic and SafeMath is not bound.',
          potentialImpact: 'Integer underflow/overflow wraps silently.',
          evidence: 'pragma solidity ^0.7.6;',
          recommendedMitigation: 'Upgrade to Solidity >=0.8.0 or use OpenZeppelin SafeMath.',
        },
      ],
      activityFindings: [
        {
          id: 'demo-act-outflow',
          activityName: 'Net Outgoing Balance Drain / Outflow Concentration',
          findingOrigin: 'On-Chain Behavioral Observation',
          transactionHash: '0xfeedface0000111122223333444455556666777788889999aaaabbbbccccdddd',
          timestamp: '2026-12-03T18:22:00.000Z',
          involvedWalletAddress: '0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a',
          transactionValue: 42.5,
          asset: 'ETH',
          explanation: 'Outgoing ETH exceeded incoming ETH by >3x during observed window (Demo Sample).',
          severity: 'Medium',
        },
      ],
      activitySummary: {
        activityAvailable: true,
        provider: 'demo',
        totalObservedTx: 38,
        failedTxCount: 4,
        uniqueInteractors: 14,
        tokenTransferCount: 12,
        timeline: [
          { date: '2026-12-01', txCount: 10, failedCount: 1, volumeEth: 6.2 },
          { date: '2026-12-02', txCount: 16, failedCount: 2, volumeEth: 14.8 },
          { date: '2026-12-03', txCount: 12, failedCount: 1, volumeEth: 42.5 },
        ],
        statusNote: 'DEMO DATA — Illustrative high-risk vault activity.',
      },
      riskScore: 68,
      riskLevel: 'HIGH',
      riskCategory: 'High Risk',
      severityCounts: { Critical: 1, High: 1, Medium: 1, Low: 0, Informational: 0 },
      riskBreakdown: [
        { category: 'Reentrancy', findings: 1, riskContribution: 15 },
        { category: 'Access Control', findings: 1, riskContribution: 25 },
        { category: 'Arithmetic', findings: 1, riskContribution: 8 },
        { category: 'External Calls', findings: 0, riskContribution: 0 },
        { category: 'Ownership', findings: 0, riskContribution: 0 },
        { category: 'Other Risks', findings: 1, riskContribution: 20 },
      ],
      majorFactors: [
        '1 Critical-severity finding(s) contributed heavily to the score.',
        '1 High-severity finding(s) detected.',
        'On-chain contract behavior contributed 3 heuristic point(s).',
      ],
      recommendedActions: [
        {
          priority: 'Immediate',
          relatedFinding: 'Sensitive Function Missing Access Control',
          category: 'Access Control',
          action: 'Protect sweep() with onlyOwner or role-based access control.',
        },
        {
          priority: 'Immediate',
          relatedFinding: 'Potential Reentrancy',
          category: 'Reentrancy Risk',
          action: 'Update balances before external calls and add ReentrancyGuard.',
        },
      ],
      analysisCoverage: {
        coveragePercentage: 100,
        insufficientData: false,
        verificationStatus: 'Verified Source Code',
        sourceAnalyzed: true,
        bytecodeAnalyzed: true,
        onChainBehaviorAnalyzed: true,
        summary: 'Full automated screening coverage across demo verified source, ABI, bytecode, and activity.',
      },
      analysisEngine: 'WRA Solidity & Bytecode Static Analyzer (Demo Mode)',
      analyzerVersion: 'wra-static-analyzer-v1.0.0',
      slitherStatus: 'disabled',
      slitherMessage: 'Demo Mode sample output.',
      modelVersion: 'unavailable',
      mlAnalysis: {
        modelStatus: 'unavailable',
        predictions: null,
        explanation: 'No contract vulnerability ML artifact loaded (Demo Mode).',
      },
      analysisStatus: 'completed',
      disclaimer:
        'DEMO DATA — Illustrative sample screening output only. Not a replacement for a manual security audit.',
      generatedAt: now,
      updatedAt: now,
    };
  }

  return {
    analysisId: `demo-sc-${Date.now()}`,
    contractAddress: addr,
    normalizedAddress: addr,
    blockchain: payload.blockchain,
    analysisType: payload.analysisType,
    dataSource: 'demo',
    contractMetadata: {
      contractAddress: addr,
      normalizedAddress: addr,
      contractName: payload.contractName || 'VerifiedTokenSample',
      blockchain: payload.blockchain,
      contractCreator: '0x36928500bc1dcd7af6a2b4008875cc336b927d57',
      deploymentTxHash: '0x2f1c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c3d4e5f6a7b8c9d0e1f2a3b4c',
      deploymentBlock: 4634748,
      deploymentTimestamp: '2017-11-28T00:41:21.000Z',
      contractBalanceEth: 0,
      contractBalanceWei: '0',
      contractType: 'ERC-20 Token Contract',
      verificationStatus: 'Verified Source Code',
      compilerVersion: 'v0.8.20+commit.a1b79de6',
      optimizationUsed: true,
      runs: 200,
      evmVersion: 'paris',
      licenseType: 'MIT',
      abiAvailable: true,
      abiFunctionCount: 16,
      bytecodeSizeBytes: 8420,
      isProxy: true,
      proxyType: 'EIP-1967 Proxy',
      implementationAddress: '0x1111111111111111111111111111111111111111',
      proxyAdminAddress: '0x2222222222222222222222222222222222222222',
      isMultiFile: true,
      sourceFileCount: 3,
      sourceFilePaths: ['Token.sol', 'AccessControl.sol', 'ERC1967Proxy.sol'],
      sourceBytes: 12400,
      sourceTruncated: false,
      sourceLimitations: {
        sourceAvailable: true,
        canRunSourceChecks: true,
        canRunAbiChecks: true,
        canRunBytecodeChecks: true,
        canRunOnChainChecks: true,
        performedChecks: [
          'Solidity source-code static vulnerability patterns (Categories A–L)',
          'ABI & permission mapping',
          'Proxy & implementation slot checks',
          'On-chain interaction screening',
        ],
        unavailableChecks: [],
        note: 'Verified multi-file source code inspected in Demo Mode.',
      },
    },
    verificationStatus: 'Verified Source Code',
    compilerVersion: 'v0.8.20+commit.a1b79de6',
    contractType: 'ERC-20 Token Contract',
    ownershipDetails: {
      ownerAddress: '0x2222222222222222222222222222222222222222',
      proxyAdminAddress: '0x2222222222222222222222222222222222222222',
      ownershipRenouncedOnChain: false,
      hasOwnershipTransfer: true,
      hasRenounceOwnership: true,
      hasRoleBasedAccess: true,
      isUpgradeable: true,
      isPausable: true,
      hasMinting: true,
      hasBurning: false,
      hasBlacklisting: true,
      hasEmergencyWithdraw: false,
      controlClassifications: ['Owner Controlled', 'Role Controlled', 'Upgradeable', 'Pausable'],
      primaryControlModel: 'Owner Controlled',
      safetyCaveat:
        'Ownership renouncement does not automatically make a contract safe if proxy admins or role holders remain.',
    },
    permissionDetails: [
      {
        functionName: 'pause()',
        accessModifierOrRole: 'onlyOwner',
        permissionHolder: '0x2222222222222222222222222222222222222222',
        functionDescription: 'Pauses or unpauses token transfers.',
        potentialRisk: 'Centralized freeze capability over user transfers.',
        severity: 'Medium',
      },
      {
        functionName: 'blacklist(address)',
        accessModifierOrRole: 'onlyOwner',
        permissionHolder: '0x2222222222222222222222222222222222222222',
        functionDescription: 'Blocks specific addresses from transferring tokens.',
        potentialRisk: 'Administrative censorship control over token balances.',
        severity: 'Medium',
      },
    ],
    vulnerabilityFindings: [
      {
        id: 'demo-fnd-central-pause',
        vulnerabilityName: 'Privileged Contract Pause Control',
        category: 'Centralization & Administrative Risk',
        severity: 'Low',
        confidence: 'Confirmed Pattern',
        findingOrigin: 'Rule-Based Finding',
        affectedFunction: 'pause()',
        sourceLocation: { file: 'Token.sol', startLine: 88, endLine: 93 },
        explanation: 'Owner can halt token transfers globally.',
        potentialImpact: 'Unilateral key misuse could freeze transfers.',
        evidence: 'function pause() external onlyOwner',
        recommendedMitigation: 'Require a hardware multisig + timelock for pause/unpause.',
      },
      {
        id: 'demo-fnd-central-blacklist',
        vulnerabilityName: 'Privileged Address Blacklisting / Freezing',
        category: 'Centralization & Administrative Risk',
        severity: 'Medium',
        confidence: 'Confirmed Pattern',
        findingOrigin: 'Rule-Based Finding',
        affectedFunction: 'blacklist(address user)',
        sourceLocation: { file: 'Token.sol', startLine: 112, endLine: 118 },
        explanation: 'Privileged owner can restrict specific addresses from transacting.',
        potentialImpact: 'Addresses flagged by admin cannot transfer balances.',
        evidence: 'function blacklist(address user) external onlyOwner',
        recommendedMitigation: 'Document governance policy and require multisig quorum.',
      },
      {
        id: 'demo-fnd-proxy-info',
        vulnerabilityName: 'EIP-1967 Proxy Pattern Detected',
        category: 'Proxy & Upgradeability',
        severity: 'Informational',
        confidence: 'Confirmed Pattern',
        findingOrigin: 'Rule-Based Finding',
        affectedFunction: 'Proxy Architecture',
        sourceLocation: null,
        explanation: 'Contract delegates calls to implementation 0x1111...1111.',
        potentialImpact: 'Implementation logic can change if proxy admin upgrades.',
        evidence: 'EIP-1967 slot populated with implementation 0x1111...1111.',
        recommendedMitigation: 'Monitor proxy admin upgrades and enforce timelock governance.',
      },
    ],
    activityFindings: [
      {
        id: 'demo-act-tok-burst',
        activityName: 'High ERC-20 Token Transfer Activity',
        findingOrigin: 'On-Chain Behavioral Observation',
        transactionHash: '0xabc123abc123abc123abc123abc123abc123abc123abc123abc123abc123abc1',
        timestamp: '2026-12-08T10:00:00.000Z',
        involvedWalletAddress: '0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a',
        transactionValue: 25000,
        asset: 'USDT',
        explanation: 'High regular token transfer volume observed (Demo Sample).',
        severity: 'Informational',
      },
    ],
    activitySummary: {
      activityAvailable: true,
      provider: 'demo',
      totalObservedTx: 120,
      failedTxCount: 2,
      uniqueInteractors: 84,
      tokenTransferCount: 95,
      timeline: [
        { date: '2026-12-06', txCount: 34, failedCount: 0, volumeEth: 0 },
        { date: '2026-12-07', txCount: 41, failedCount: 1, volumeEth: 0 },
        { date: '2026-12-08', txCount: 45, failedCount: 1, volumeEth: 0 },
      ],
      statusNote: 'DEMO DATA — Illustrative token contract activity.',
    },
    riskScore: 11,
    riskLevel: 'LOW',
    riskCategory: 'Low Risk',
    severityCounts: { Critical: 0, High: 0, Medium: 1, Low: 1, Informational: 1 },
    riskBreakdown: [
      { category: 'Reentrancy', findings: 0, riskContribution: 0 },
      { category: 'Access Control', findings: 0, riskContribution: 0 },
      { category: 'Arithmetic', findings: 0, riskContribution: 0 },
      { category: 'External Calls', findings: 0, riskContribution: 0 },
      { category: 'Ownership', findings: 3, riskContribution: 11 },
      { category: 'Other Risks', findings: 0, riskContribution: 0 },
    ],
    majorFactors: ['1 Medium-severity centralization control flagged.'],
    recommendedActions: [
      {
        priority: 'Recommended',
        relatedFinding: 'Privileged Address Blacklisting / Freezing',
        category: 'Centralization & Administrative Risk',
        action: 'Enforce hardware multisig + public timelock for administrative freeze/upgrade actions.',
      },
    ],
    analysisCoverage: {
      coveragePercentage: 100,
      insufficientData: false,
      verificationStatus: 'Verified Source Code',
      sourceAnalyzed: true,
      bytecodeAnalyzed: true,
      onChainBehaviorAnalyzed: true,
      summary: 'Full automated screening coverage in Demo Mode.',
    },
    analysisEngine: 'WRA Solidity & Bytecode Static Analyzer (Demo Mode)',
    analyzerVersion: 'wra-static-analyzer-v1.0.0',
    slitherStatus: 'disabled',
    slitherMessage: 'Demo Mode sample output.',
    modelVersion: 'unavailable',
    mlAnalysis: {
      modelStatus: 'unavailable',
      predictions: null,
      explanation: 'No contract vulnerability ML artifact loaded (Demo Mode).',
    },
    analysisStatus: 'completed',
    disclaimer:
      'DEMO DATA — Illustrative sample screening output only. Not a replacement for a manual security audit.',
    generatedAt: now,
    updatedAt: now,
  };
}

function requireApiOrDemo(options: ContractServiceOptions): boolean {
  if (!options.useDemoMode && isApiConfigured()) return true;
  if (!options.useDemoMode && !isApiConfigured()) {
    throw new ApiError(
      'Backend API URL (VITE_API_BASE_URL) is not configured. Enable Demo Mode or connect the backend server.',
      { isNotConfigured: true }
    );
  }
  return false;
}

export async function analyzeSmartContract(
  payload: AnalyzeContractPayload,
  options: ContractServiceOptions = {}
): Promise<ContractAnalysisResult> {
  if (requireApiOrDemo(options)) {
    const { data } = await apiClient.post<ContractAnalysisResult>('/api/contracts/analyze', payload, {
      timeout: 35000,
    });
    return { ...data, dataSource: 'backend' };
  }

  const demo = buildDemoContractResult(payload);
  demoContractHistoryStore = [demo, ...demoContractHistoryStore.slice(0, 19)];
  return demo;
}

export async function getSmartContractHistory(
  params: { search?: string; blockchain?: string; riskCategory?: string; limit?: number } = {},
  options: ContractServiceOptions = {}
): Promise<ContractHistoryItem[]> {
  if (requireApiOrDemo(options)) {
    const { data } = await apiClient.get<{ success: boolean; items: ContractHistoryItem[] }>(
      '/api/contracts/history',
      { params }
    );
    return data.items || [];
  }

  return demoContractHistoryStore.map((d) => ({
    analysisId: d.analysisId,
    contractAddress: d.contractAddress,
    normalizedAddress: d.normalizedAddress,
    contractName: d.contractMetadata.contractName,
    blockchain: d.blockchain,
    analysisType: d.analysisType,
    contractType: d.contractType,
    verificationStatus: d.verificationStatus,
    compilerVersion: d.compilerVersion,
    riskScore: d.riskScore,
    riskLevel: d.riskLevel,
    riskCategory: d.riskCategory,
    severityCounts: d.severityCounts,
    coveragePercentage: d.analysisCoverage.coveragePercentage,
    analysisEngine: d.analysisEngine,
    analyzerVersion: d.analyzerVersion,
    generatedAt: d.generatedAt,
    dataSource: 'demo',
  }));
}

export async function getSmartContractById(
  id: string,
  options: ContractServiceOptions = {}
): Promise<ContractAnalysisResult> {
  if (requireApiOrDemo(options)) {
    const { data } = await apiClient.get<ContractAnalysisResult>(`/api/contracts/${id}`);
    return { ...data, dataSource: 'backend' };
  }

  const found = demoContractHistoryStore.find((item) => item.analysisId === id);
  if (found) return found;

  return buildDemoContractResult({
    contractAddress: DEMO_SAMPLE_CONTRACTS[1].address,
    blockchain: 'ethereum',
    contractName: DEMO_SAMPLE_CONTRACTS[1].name,
    analysisType: 'comprehensive',
  });
}

export async function compareSmartContracts(
  payload: {
    analysisIdA?: string;
    analysisIdB?: string;
    contractAddressA?: string;
    contractAddressB?: string;
    blockchain?: BlockchainNetworkId;
    analysisType?: ContractAnalysisType;
  },
  options: ContractServiceOptions = {}
): Promise<ContractComparisonResult> {
  if (requireApiOrDemo(options)) {
    const { data } = await apiClient.post<ContractComparisonResult>('/api/contracts/compare', payload, {
      timeout: 45000,
    });
    return data;
  }

  const a =
    (payload.analysisIdA &&
      demoContractHistoryStore.find((x) => x.analysisId === payload.analysisIdA)) ||
    buildDemoContractResult({
      contractAddress: payload.contractAddressA || DEMO_SAMPLE_CONTRACTS[1].address,
      blockchain: payload.blockchain || 'ethereum',
      analysisType: payload.analysisType || 'comprehensive',
    });

  const b =
    (payload.analysisIdB &&
      demoContractHistoryStore.find((x) => x.analysisId === payload.analysisIdB)) ||
    buildDemoContractResult({
      contractAddress: payload.contractAddressB || DEMO_SAMPLE_CONTRACTS[0].address,
      blockchain: payload.blockchain || 'ethereum',
      analysisType: payload.analysisType || 'comprehensive',
    });

  const keyFor = (f: { category: string; vulnerabilityName: string }) =>
    `${f.category}::${f.vulnerabilityName}`;
  const mapA = new Map(a.vulnerabilityFindings.map((f) => [keyFor(f), f]));
  const mapB = new Map(b.vulnerabilityFindings.map((f) => [keyFor(f), f]));

  const commonFindings = [];
  const uniqueToA = [];
  const uniqueToB = [];
  for (const [k, f] of mapA.entries()) {
    if (mapB.has(k)) {
      commonFindings.push({
        vulnerabilityName: f.vulnerabilityName,
        category: f.category,
        severityA: f.severity,
        severityB: mapB.get(k)!.severity,
      });
    } else {
      uniqueToA.push(f);
    }
  }
  for (const [k, f] of mapB.entries()) {
    if (!mapA.has(k)) uniqueToB.push(f);
  }

  const compatibilityWarnings: string[] = [];
  if (a.blockchain !== b.blockchain) {
    compatibilityWarnings.push(`Different networks (${a.blockchain} vs ${b.blockchain}).`);
  }
  if (a.verificationStatus !== b.verificationStatus) {
    compatibilityWarnings.push(
      `Verification status differs (${a.verificationStatus} vs ${b.verificationStatus}).`
    );
  }

  return {
    success: true,
    directlyComparable: compatibilityWarnings.length === 0,
    compatibilityWarnings,
    contractA: a,
    contractB: b,
    scoreComparison: {
      riskScoreA: a.riskScore,
      riskScoreB: b.riskScore,
      scoreDifference: Math.abs(a.riskScore - b.riskScore),
      riskCategoryA: a.riskCategory,
      riskCategoryB: b.riskCategory,
    },
    vulnerabilityComparison: {
      countA: a.vulnerabilityFindings.length,
      countB: b.vulnerabilityFindings.length,
      severityA: a.severityCounts,
      severityB: b.severityCounts,
      commonFindings,
      uniqueToA,
      uniqueToB,
    },
    permissionComparison: {
      controlA: a.ownershipDetails.controlClassifications,
      controlB: b.ownershipDetails.controlClassifications,
      ownerA: a.ownershipDetails.ownerAddress,
      ownerB: b.ownershipDetails.ownerAddress,
      upgradeableA: a.ownershipDetails.isUpgradeable,
      upgradeableB: b.ownershipDetails.isUpgradeable,
      pausableA: a.ownershipDetails.isPausable,
      pausableB: b.ownershipDetails.isPausable,
      onlyInA: a.permissionDetails.map((p) => p.functionName),
      onlyInB: b.permissionDetails.map((p) => p.functionName),
    },
    verificationComparison: {
      statusA: a.verificationStatus,
      statusB: b.verificationStatus,
      coverageA: a.analysisCoverage.coveragePercentage,
      coverageB: b.analysisCoverage.coveragePercentage,
    },
  };
}

export async function deleteSmartContractAnalysis(
  id: string,
  options: ContractServiceOptions = {}
): Promise<void> {
  if (requireApiOrDemo(options)) {
    await apiClient.delete(`/api/contracts/${id}`);
    return;
  }
  demoContractHistoryStore = demoContractHistoryStore.filter((x) => x.analysisId !== id);
}

export async function downloadSmartContractReportPdf(
  result: ContractAnalysisResult,
  options: ContractServiceOptions = {}
): Promise<void> {
  if (result.dataSource !== 'demo' && requireApiOrDemo(options)) {
    const response = await apiClient.get(`/api/contracts/${result.analysisId}/report`, {
      responseType: 'blob',
    });
    const blob = new Blob([response.data], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `contract-security-report-${result.analysisId}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    return;
  }

  generateSmartContractPdf(result);
}
