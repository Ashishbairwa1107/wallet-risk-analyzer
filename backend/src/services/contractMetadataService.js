const axios = require('axios');
const env = require('../config/environment');
const { AppError } = require('../middleware/errorMiddleware');
const { parseWeiToEth } = require('./blockchainService');
const {
  ZERO_ADDRESS,
  isLiveChainSupported,
  sanitizeContractName,
  sanitizeUntrustedText,
  validateContractInput,
} = require('../utils/contractValidation');

// EIP-1967 standard proxy storage slots
const EIP1967_IMPLEMENTATION_SLOT =
  '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const EIP1967_ADMIN_SLOT =
  '0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103';
const EIP1967_BEACON_SLOT =
  '0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50';

const REQUEST_TIMEOUT_MS = 12000;

function extractAddressFromStorageWord(word) {
  if (typeof word !== 'string' || !/^0x[a-fA-F0-9]{64}$/.test(word)) {
    return null;
  }
  const addr = `0x${word.slice(-40)}`.toLowerCase();
  return addr === ZERO_ADDRESS ? null : addr;
}

function detectEip1167MinimalProxy(bytecode) {
  if (typeof bytecode !== 'string') return null;
  const clean = bytecode.toLowerCase().replace(/^0x/, '');
  // Standard EIP-1167 runtime bytecode: 363d3d373d3d3d363d73<20-byte-impl>5af43d82803e903d91602b57fd5bf3
  const match = clean.match(/363d3d373d3d3d363d73([a-f0-9]{40})5af43d82803e903d91602b57fd5bf3/);
  if (match && match[1]) {
    const impl = `0x${match[1]}`.toLowerCase();
    return impl === ZERO_ADDRESS ? null : impl;
  }
  return null;
}

async function callEtherscanProxy(params) {
  const response = await axios.get('https://api.etherscan.io/v2/api', {
    params: {
      chainid: 1,
      ...params,
      apikey: env.ETHERSCAN_API_KEY,
    },
    timeout: REQUEST_TIMEOUT_MS,
  });

  const data = response.data;
  if (!data || typeof data !== 'object') {
    throw new AppError('Received invalid response from Etherscan API.', 502);
  }
  if (data.error) {
    throw new AppError(`Etherscan RPC error: ${data.error.message || 'Unknown error'}`, 502);
  }
  return data;
}

async function callAlchemyRpc(method, params) {
  const url = `https://eth-mainnet.g.alchemy.com/v2/${env.ALCHEMY_API_KEY}`;
  const response = await axios.post(
    url,
    { id: 1, jsonrpc: '2.0', method, params },
    { timeout: REQUEST_TIMEOUT_MS }
  );

  const data = response.data;
  if (!data || typeof data !== 'object') {
    throw new AppError('Received invalid response from Alchemy RPC.', 502);
  }
  if (data.error) {
    throw new AppError(`Alchemy RPC error: ${data.error.message || 'Unknown RPC error'}`, 502);
  }
  return data.result;
}

async function rpcCall(method, params) {
  try {
    if (env.ALCHEMY_API_KEY) {
      return await callAlchemyRpc(method, params);
    }
    if (env.ETHERSCAN_API_KEY) {
      // Etherscan proxy module mapping
      const proxyParams = { module: 'proxy', action: method };
      if (method === 'eth_getCode') {
        proxyParams.address = params[0];
        proxyParams.tag = params[1] || 'latest';
      } else if (method === 'eth_getBalance') {
        proxyParams.address = params[0];
        proxyParams.tag = params[1] || 'latest';
      } else if (method === 'eth_getStorageAt') {
        proxyParams.address = params[0];
        proxyParams.position = params[1];
        proxyParams.tag = params[2] || 'latest';
      } else if (method === 'eth_call') {
        proxyParams.to = params[0].to;
        proxyParams.data = params[0].data;
        proxyParams.tag = params[1] || 'latest';
      } else if (method === 'eth_getTransactionReceipt') {
        proxyParams.txhash = params[0];
      } else if (method === 'eth_getBlockByNumber') {
        proxyParams.tag = params[0];
        proxyParams.boolean = String(Boolean(params[1]));
      }
      const res = await callEtherscanProxy(proxyParams);
      return res.result;
    }
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err.response?.status === 429) {
      throw new AppError('Blockchain provider rate limit reached. Please retry shortly.', 429);
    }
    throw new AppError(`Blockchain provider request failed (${method}): ${err.message}`, 502);
  }

  throw new AppError(
    'No live blockchain data provider is configured. Set ETHERSCAN_API_KEY or ALCHEMY_API_KEY in backend/.env.',
    503
  );
}

/**
 * Parse single-file, multi-file JSON, or Solidity Standard-JSON source bundles safely.
 */
function parseSoliditySourcePayload(rawSourceCode, contractName = '') {
  if (typeof rawSourceCode !== 'string' || !rawSourceCode.trim()) {
    return {
      files: [],
      isMultiFile: false,
      totalBytes: 0,
      truncated: false,
    };
  }

  const trimmed = rawSourceCode.trim();
  const maxBytes = env.CONTRACT_MAX_SOURCE_BYTES;
  let files = [];
  let isMultiFile = false;

  try {
    let jsonCandidate = trimmed;
    if (trimmed.startsWith('{{{') && trimmed.endsWith('}}}')) {
      jsonCandidate = trimmed.slice(2, -2);
    } else if (trimmed.startsWith('{{') && trimmed.endsWith('}}')) {
      jsonCandidate = trimmed.slice(1, -1);
    }

    if (jsonCandidate.startsWith('{')) {
      const parsed = JSON.parse(jsonCandidate);
      if (parsed && typeof parsed === 'object') {
        const sourcesObj =
          parsed.sources && typeof parsed.sources === 'object' ? parsed.sources : parsed;

        const entries = Object.entries(sourcesObj).filter(
          ([, val]) => val && typeof val === 'object' && typeof val.content === 'string'
        );

        if (entries.length > 0) {
          isMultiFile = entries.length > 1;
          files = entries.map(([filePath, val]) => ({
            path: sanitizeUntrustedText(filePath, 240) || 'Contract.sol',
            content: val.content,
          }));
        }
      }
    }
  } catch {
    // Not JSON; treat as single Solidity file below
  }

  if (files.length === 0) {
    const safeName = sanitizeContractName(contractName).replace(/\s+/g, '_') || 'Contract';
    files = [{ path: `${safeName}.sol`, content: trimmed }];
  }

  let runningBytes = 0;
  let truncated = false;
  const boundedFiles = [];

  for (const file of files) {
    const fileBytes = Buffer.byteLength(file.content, 'utf8');
    if (runningBytes + fileBytes <= maxBytes) {
      boundedFiles.push(file);
      runningBytes += fileBytes;
    } else {
      const remaining = Math.max(0, maxBytes - runningBytes);
      if (remaining > 512) {
        boundedFiles.push({
          path: file.path,
          content: file.content.slice(0, remaining),
        });
        runningBytes += remaining;
      }
      truncated = true;
      break;
    }
  }

  return {
    files: boundedFiles,
    isMultiFile: isMultiFile || boundedFiles.length > 1,
    totalBytes: runningBytes,
    truncated,
  };
}

function parseAbiSafely(rawAbi) {
  if (Array.isArray(rawAbi)) {
    return { abiAvailable: rawAbi.length > 0, abi: rawAbi };
  }
  if (typeof rawAbi !== 'string' || !rawAbi.trim()) {
    return { abiAvailable: false, abi: [] };
  }
  const lower = rawAbi.trim().toLowerCase();
  if (lower.includes('contract source code not verified') || lower === '[]') {
    return { abiAvailable: false, abi: [] };
  }
  try {
    const parsed = JSON.parse(rawAbi);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return { abiAvailable: true, abi: parsed };
    }
  } catch {
    // ignore malformed ABI
  }
  return { abiAvailable: false, abi: [] };
}

function inferContractType({ abi, sourceFiles, isProxy, minimalProxyImpl, bytecode }) {
  const fnNames = new Set(
    (abi || [])
      .filter((item) => item && item.type === 'function' && item.name)
      .map((item) => String(item.name))
  );

  const combinedSource = (sourceFiles || []).map((f) => f.content).join('\n');

  if (minimalProxyImpl) {
    return 'Minimal Proxy (EIP-1167)';
  }
  if (isProxy) {
    if (/\bUUPSUpgradeable\b|proxiableUUID/.test(combinedSource) || fnNames.has('proxiableUUID')) {
      return 'UUPS Upgradeable Proxy';
    }
    return 'Upgradeable Proxy Contract';
  }

  const isErc20 =
    fnNames.has('totalSupply') &&
    fnNames.has('balanceOf') &&
    fnNames.has('transfer') &&
    (fnNames.has('approve') || fnNames.has('allowance'));
  if (isErc20) return 'ERC-20 Token Contract';

  const isErc721 =
    fnNames.has('ownerOf') &&
    fnNames.has('balanceOf') &&
    (fnNames.has('safeTransferFrom') || fnNames.has('transferFrom'));
  if (isErc721) return 'ERC-721 NFT Contract';

  const isErc1155 = fnNames.has('balanceOfBatch') && fnNames.has('safeBatchTransferFrom');
  if (isErc1155) return 'ERC-1155 Multi-Token Contract';

  if (
    fnNames.has('getReserves') ||
    fnNames.has('swapExactTokensForTokens') ||
    fnNames.has('swap') ||
    fnNames.has('deposit') && fnNames.has('withdraw')
  ) {
    return 'DeFi Protocol / Pool / Vault';
  }

  if (fnNames.has('getThreshold') && fnNames.has('execTransaction')) {
    return 'Multi-Signature Wallet Contract';
  }

  if (abi && abi.length > 0) {
    return 'Verified Smart Contract';
  }

  if (bytecode && bytecode !== '0x') {
    return 'Unverified Bytecode Contract';
  }

  return 'Unknown Contract';
}

function buildSourceLimitations(verificationStatus) {
  if (verificationStatus === 'Verified Source Code') {
    return {
      sourceAvailable: true,
      canRunSourceChecks: true,
      canRunAbiChecks: true,
      canRunBytecodeChecks: true,
      canRunOnChainChecks: true,
      performedChecks: [
        'Solidity source-code static vulnerability patterns (Categories A–L)',
        'Compiler version & arithmetic overflow/underflow checks',
        'ABI & modifier permission/ownership mapping',
        'EVM bytecode opcode & proxy slot inspection',
        'On-chain contract interaction & behavioral screening',
      ],
      unavailableChecks: [],
      note: 'Verified Solidity source code was retrieved and inspected alongside ABI, bytecode, and on-chain activity.',
    };
  }

  if (verificationStatus === 'Partially Available Source Code') {
    return {
      sourceAvailable: true,
      canRunSourceChecks: true,
      canRunAbiChecks: true,
      canRunBytecodeChecks: true,
      canRunOnChainChecks: true,
      performedChecks: [
        'Partial Solidity source inspection on retrieved files',
        'ABI function & administrative surface analysis (if ABI available)',
        'EVM bytecode opcode & proxy pattern inspection',
        'On-chain interaction & balance anomaly screening',
      ],
      unavailableChecks: [
        'Complete cross-file call-graph verification for truncated or missing files',
      ],
      note: 'Only partial source code or metadata was available; findings may miss logic residing in truncated or unretrieved files.',
    };
  }

  return {
    sourceAvailable: false,
    canRunSourceChecks: false,
    canRunAbiChecks: false,
    canRunBytecodeChecks: true,
    canRunOnChainChecks: true,
    performedChecks: [
      'Deployed bytecode presence & size inspection',
      'Opcode-level risk indicators (DELEGATECALL, SELFDESTRUCT, CALL, TIMESTAMP, BLOCKHASH)',
      'EIP-1967 / EIP-1167 proxy & implementation storage-slot detection',
      'Live owner()/admin() selector probing (when supported)',
      'On-chain contract interaction, failed tx ratio, and value flow screening',
    ],
    unavailableChecks: [
      'Solidity line-level reentrancy and state-ordering checks',
      'Modifier-level access control and business logic inspection',
      'Compiler version arithmetic & signature replay verification',
      'Flash-loan / oracle manipulation logic analysis',
    ],
    note: 'Verified source code is unavailable. Analysis is restricted to deployed EVM bytecode, proxy storage slots, and on-chain activity; absence of source-level findings does NOT indicate the contract is safe.',
  };
}

async function fetchEtherscanSourceAndAbi(address) {
  if (!env.ETHERSCAN_API_KEY) {
    return { status: 'provider_unavailable', raw: null };
  }

  try {
    const res = await callEtherscanProxy({
      module: 'contract',
      action: 'getsourcecode',
      address,
    });

    if (res.status === '1' && Array.isArray(res.result) && res.result[0]) {
      return { status: 'ok', raw: res.result[0] };
    }
    const msg = String(res.result || res.message || '').toLowerCase();
    if (msg.includes('rate limit')) {
      throw new AppError('Etherscan API rate limit reached. Please retry shortly.', 429);
    }
    return { status: 'not_found', raw: null };
  } catch (err) {
    if (err instanceof AppError && err.statusCode === 429) throw err;
    return { status: 'error', raw: null, error: err.message };
  }
}

async function fetchContractCreationInfo(address) {
  if (!env.ETHERSCAN_API_KEY) {
    return { contractCreator: null, deploymentTxHash: null, deploymentBlock: null, deploymentTimestamp: null };
  }

  try {
    const res = await callEtherscanProxy({
      module: 'contract',
      action: 'getcontractcreation',
      contractaddresses: address,
    });

    if (res.status === '1' && Array.isArray(res.result) && res.result[0]) {
      const info = res.result[0];
      const contractCreator = info.contractCreator ? String(info.contractCreator).toLowerCase() : null;
      const deploymentTxHash = info.txHash ? String(info.txHash).toLowerCase() : null;

      let deploymentBlock = null;
      let deploymentTimestamp = null;

      if (deploymentTxHash) {
        try {
          const receipt = await rpcCall('eth_getTransactionReceipt', [deploymentTxHash]);
          if (receipt && receipt.blockNumber) {
            deploymentBlock = Number.parseInt(receipt.blockNumber, 16) || null;
            const block = await rpcCall('eth_getBlockByNumber', [receipt.blockNumber, false]);
            if (block && block.timestamp) {
              const tsSec = Number.parseInt(block.timestamp, 16);
              if (!Number.isNaN(tsSec) && tsSec > 0) {
                deploymentTimestamp = new Date(tsSec * 1000).toISOString();
              }
            }
          }
        } catch {
          // Optional enrichment failure leaves block/timestamp null rather than fabricating
        }
      }

      return { contractCreator, deploymentTxHash, deploymentBlock, deploymentTimestamp };
    }
  } catch {
    // Graceful fallback: return nulls rather than failing the whole analysis
  }

  return { contractCreator: null, deploymentTxHash: null, deploymentBlock: null, deploymentTimestamp: null };
}

async function probeStorageAndSelectors(address) {
  let slotImpl = null;
  let slotAdmin = null;
  let slotBeacon = null;
  let ownerFromCall = null;
  let adminFromCall = null;
  let implFromCall = null;

  try {
    const [implWord, adminWord, beaconWord] = await Promise.all([
      rpcCall('eth_getStorageAt', [address, EIP1967_IMPLEMENTATION_SLOT, 'latest']).catch(() => null),
      rpcCall('eth_getStorageAt', [address, EIP1967_ADMIN_SLOT, 'latest']).catch(() => null),
      rpcCall('eth_getStorageAt', [address, EIP1967_BEACON_SLOT, 'latest']).catch(() => null),
    ]);

    slotImpl = extractAddressFromStorageWord(implWord);
    slotAdmin = extractAddressFromStorageWord(adminWord);
    slotBeacon = extractAddressFromStorageWord(beaconWord);

    // Probe standard view selectors: owner() 0x8da5cb5b, admin() 0xf851a440, implementation() 0x5c60da1b
    const [ownerRes, adminRes, implCallRes] = await Promise.all([
      rpcCall('eth_call', [{ to: address, data: '0x8da5cb5b' }, 'latest']).catch(() => null),
      rpcCall('eth_call', [{ to: address, data: '0xf851a440' }, 'latest']).catch(() => null),
      rpcCall('eth_call', [{ to: address, data: '0x5c60da1b' }, 'latest']).catch(() => null),
    ]);

    ownerFromCall = extractAddressFromStorageWord(ownerRes);
    adminFromCall = extractAddressFromStorageWord(adminRes);
    implFromCall = extractAddressFromStorageWord(implCallRes);
  } catch {
    // Non-fatal probe
  }

  return {
    slotImpl,
    slotAdmin,
    slotBeacon,
    ownerFromCall,
    adminFromCall,
    implFromCall,
  };
}

/**
 * Retrieve and verify deployed smart contract metadata, source code, ABI, bytecode, and proxy info.
 */
async function fetchContractMetadata({
  contractAddress,
  blockchain = 'ethereum',
  contractNameHint = '',
  analysisType = 'comprehensive',
}) {
  const validation = validateContractInput(contractAddress, blockchain, analysisType);
  if (!validation.valid) {
    throw new AppError(validation.error, 400);
  }

  if (!isLiveChainSupported(validation.blockchain)) {
    throw new AppError(
      `Live smart contract analysis is currently supported on Ethereum Mainnet only; "${validation.blockchain}" does not have a live provider configured.`,
      400
    );
  }

  if (!env.ETHERSCAN_API_KEY && !env.ALCHEMY_API_KEY) {
    throw new AppError(
      'No live blockchain data provider is configured. Set ETHERSCAN_API_KEY or ALCHEMY_API_KEY in backend/.env.',
      503
    );
  }

  const address = validation.normalizedAddress;

  // 1. Verify deployed bytecode exists (do not assume every valid address is a contract)
  const bytecode = await rpcCall('eth_getCode', [address, 'latest']);
  if (!bytecode || bytecode === '0x' || bytecode === '0x0') {
    throw new AppError(
      `Address ${address} has no deployed smart contract bytecode on ${validation.blockchain} (appears to be an Externally Owned Account / EOA or undeployed address).`,
      400
    );
  }

  // 2. Fetch balance, source code/ABI, deployment details, and proxy storage slots in parallel
  const [balanceHex, sourceLookup, creationInfo, probes] = await Promise.all([
    rpcCall('eth_getBalance', [address, 'latest']).catch(() => null),
    fetchEtherscanSourceAndAbi(address),
    fetchContractCreationInfo(address),
    probeStorageAndSelectors(address),
  ]);

  let contractBalanceEth = null;
  let contractBalanceWei = null;
  if (typeof balanceHex === 'string' && balanceHex.startsWith('0x')) {
    try {
      const weiBig = BigInt(balanceHex);
      contractBalanceWei = weiBig.toString();
      contractBalanceEth = parseWeiToEth(contractBalanceWei);
    } catch {
      contractBalanceEth = null;
    }
  }

  const rawMeta = sourceLookup.raw || {};
  const explorerContractName = sanitizeContractName(rawMeta.ContractName || '');
  const sanitizedHint = sanitizeContractName(contractNameHint || '');
  const contractName = explorerContractName || sanitizedHint || null;

  const { abiAvailable, abi } = parseAbiSafely(rawMeta.ABI);
  const parsedSource = parseSoliditySourcePayload(rawMeta.SourceCode || '', contractName || 'Contract');

  let verificationStatus = 'Source Code Unavailable';
  if (sourceLookup.status === 'ok') {
    if (parsedSource.files.length > 0 && abiAvailable && !parsedSource.truncated) {
      verificationStatus = 'Verified Source Code';
    } else if (parsedSource.files.length > 0 || abiAvailable) {
      verificationStatus = 'Partially Available Source Code';
    } else {
      verificationStatus = 'Unverified Source Code';
    }
  } else if (sourceLookup.status === 'not_found') {
    verificationStatus = 'Unverified Source Code';
  }

  const compilerVersion = rawMeta.CompilerVersion
    ? sanitizeUntrustedText(rawMeta.CompilerVersion, 80)
    : null;

  const minimalProxyImpl = detectEip1167MinimalProxy(bytecode);
  const explorerImpl =
    rawMeta.Implementation && /^0x[a-fA-F0-9]{40}$/.test(rawMeta.Implementation)
      ? rawMeta.Implementation.toLowerCase()
      : null;

  const implementationAddress =
    explorerImpl || probes.slotImpl || probes.implFromCall || minimalProxyImpl || null;

  const isProxy = Boolean(
    rawMeta.Proxy === '1' ||
      implementationAddress ||
      probes.slotBeacon ||
      (probes.slotAdmin && probes.slotAdmin !== ZERO_ADDRESS)
  );

  // If proxy detected with an implementation address, optionally fetch implementation source/ABI
  let implementationDetails = null;
  if (isProxy && implementationAddress && implementationAddress !== address) {
    const [implBytecode, implSourceLookup] = await Promise.all([
      rpcCall('eth_getCode', [implementationAddress, 'latest']).catch(() => null),
      fetchEtherscanSourceAndAbi(implementationAddress),
    ]);
    const implRaw = implSourceLookup.raw || {};
    const implAbiParsed = parseAbiSafely(implRaw.ABI);
    const implSourceParsed = parseSoliditySourcePayload(
      implRaw.SourceCode || '',
      implRaw.ContractName || 'Implementation'
    );
    implementationDetails = {
      address: implementationAddress,
      contractName: sanitizeContractName(implRaw.ContractName || '') || null,
      compilerVersion: implRaw.CompilerVersion
        ? sanitizeUntrustedText(implRaw.CompilerVersion, 80)
        : null,
      abiAvailable: implAbiParsed.abiAvailable,
      abi: implAbiParsed.abi,
      sourceFiles: implSourceParsed.files,
      bytecode: typeof implBytecode === 'string' ? implBytecode : null,
      verificationStatus:
        implSourceParsed.files.length > 0 && implAbiParsed.abiAvailable
          ? 'Verified Source Code'
          : implSourceParsed.files.length > 0 || implAbiParsed.abiAvailable
            ? 'Partially Available Source Code'
            : 'Unverified Source Code',
    };
  }

  const contractType = inferContractType({
    abi,
    sourceFiles: parsedSource.files,
    isProxy,
    minimalProxyImpl,
    bytecode,
  });

  const sourceLimitations = buildSourceLimitations(verificationStatus);

  return {
    contractAddress: address,
    normalizedAddress: address,
    contractName,
    blockchain: validation.blockchain,
    contractCreator: creationInfo.contractCreator,
    deploymentTxHash: creationInfo.deploymentTxHash,
    deploymentBlock: creationInfo.deploymentBlock,
    deploymentTimestamp: creationInfo.deploymentTimestamp,
    contractBalanceEth,
    contractBalanceWei,
    contractType,
    verificationStatus,
    compilerVersion,
    optimizationUsed:
      rawMeta.OptimizationUsed === '1'
        ? true
        : rawMeta.OptimizationUsed === '0'
          ? false
          : null,
    runs: rawMeta.Runs ? Number.parseInt(rawMeta.Runs, 10) || null : null,
    evmVersion: rawMeta.EVMVersion ? sanitizeUntrustedText(rawMeta.EVMVersion, 40) : null,
    licenseType: rawMeta.LicenseType ? sanitizeUntrustedText(rawMeta.LicenseType, 60) : null,
    abiAvailable,
    abi,
    bytecode,
    bytecodeSizeBytes: Math.max(0, (bytecode.length - 2) / 2),
    isProxy,
    proxyType: minimalProxyImpl
      ? 'EIP-1167 Minimal Proxy'
      : probes.slotBeacon
        ? 'Beacon Proxy'
        : probes.slotImpl
          ? 'EIP-1967 Proxy'
          : isProxy
            ? 'Detected Proxy'
            : null,
    implementationAddress,
    proxyAdminAddress: probes.slotAdmin || probes.adminFromCall || null,
    onChainOwnerAddress: probes.ownerFromCall || null,
    sourceFiles: parsedSource.files,
    isMultiFile: parsedSource.isMultiFile,
    sourceBytes: parsedSource.totalBytes,
    sourceTruncated: parsedSource.truncated,
    sourceLimitations,
    implementationDetails,
  };
}

module.exports = {
  fetchContractMetadata,
  parseSoliditySourcePayload,
  parseAbiSafely,
  detectEip1167MinimalProxy,
  extractAddressFromStorageWord,
  inferContractType,
  buildSourceLimitations,
};
