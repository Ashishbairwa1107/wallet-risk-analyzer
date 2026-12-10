const { execFile } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const env = require('../config/environment');

const ANALYZER_VERSION = 'wra-static-analyzer-v1.0.0';

/**
 * Strip comments from Solidity source while preserving exact newline structure
 * so line numbers remain 1:1 with the original source.
 */
function stripSolidityCommentsPreserveLines(source) {
  let out = '';
  let i = 0;
  const len = source.length;
  let inSingleQuote = false;
  let inDoubleQuote = false;
  let inLineComment = false;
  let inBlockComment = false;

  while (i < len) {
    const ch = source[i];
    const next = i + 1 < len ? source[i + 1] : '';

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        out += '\n';
      } else {
        out += ' ';
      }
      i += 1;
      continue;
    }

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        out += '  ';
        i += 2;
      } else {
        out += ch === '\n' ? '\n' : ' ';
        i += 1;
      }
      continue;
    }

    if (inSingleQuote) {
      out += ch;
      if (ch === '\\' && i + 1 < len) {
        out += source[i + 1];
        i += 2;
        continue;
      }
      if (ch === "'") inSingleQuote = false;
      i += 1;
      continue;
    }

    if (inDoubleQuote) {
      out += ch;
      if (ch === '\\' && i + 1 < len) {
        out += source[i + 1];
        i += 2;
        continue;
      }
      if (ch === '"') inDoubleQuote = false;
      i += 1;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      out += '  ';
      i += 2;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      out += '  ';
      i += 2;
      continue;
    }
    if (ch === "'") {
      inSingleQuote = true;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inDoubleQuote = true;
      out += ch;
      i += 1;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

function getLineNumberAt(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i += 1) {
    if (text[i] === '\n') line += 1;
  }
  return line;
}

function parsePragmaVersion(cleanSource) {
  const match = cleanSource.match(/pragma\s+solidity\s+([^;]+);/i);
  if (!match) return { raw: null, minor: null, isPre08: false };
  const raw = match[1].trim();
  const verMatch = raw.match(/0\.(\d+)\.(\d+)/) || raw.match(/0\.(\d+)/);
  const minor = verMatch ? Number.parseInt(verMatch[1], 10) : null;
  const isPre08 = minor !== null && minor < 8 && !/>=\s*0\.8|\^\s*0\.8/.test(raw);
  return { raw, minor, isPre08 };
}

/**
 * Extract Solidity functions with brace matching, visibility, mutability, modifiers, and line spans.
 */
function extractSolidityFunctions(cleanSource, rawSource, filePath) {
  const functions = [];
  const fnRegex = /\bfunction\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)\s*([^{;]*)\{/g;
  let match;

  while ((match = fnRegex.exec(cleanSource)) !== null) {
    const fnName = match[1];
    const params = match[2].trim();
    const headerTail = match[3].trim();
    const bodyStartIdx = match.index + match[0].length - 1;

    // Brace matching while ignoring string literals
    let depth = 0;
    let bodyEndIdx = bodyStartIdx;
    let inSingle = false;
    let inDouble = false;

    for (let i = bodyStartIdx; i < cleanSource.length; i += 1) {
      const ch = cleanSource[i];
      if (inSingle) {
        if (ch === '\\') {
          i += 1;
          continue;
        }
        if (ch === "'") inSingle = false;
        continue;
      }
      if (inDouble) {
        if (ch === '\\') {
          i += 1;
          continue;
        }
        if (ch === '"') inDouble = false;
        continue;
      }
      if (ch === "'") {
        inSingle = true;
        continue;
      }
      if (ch === '"') {
        inDouble = true;
        continue;
      }
      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          bodyEndIdx = i;
          break;
        }
      }
    }

    const body = cleanSource.slice(bodyStartIdx + 1, bodyEndIdx);
    const rawBody = rawSource.slice(bodyStartIdx + 1, bodyEndIdx);
    const startLine = getLineNumberAt(cleanSource, match.index);
    const endLine = getLineNumberAt(cleanSource, bodyEndIdx);

    const visibilityMatch = headerTail.match(/\b(public|external|internal|private)\b/);
    const visibility = visibilityMatch ? visibilityMatch[1] : 'public';
    const mutabilityMatch = headerTail.match(/\b(view|pure|payable)\b/);
    const stateMutability = mutabilityMatch ? mutabilityMatch[1] : 'nonpayable';

    // Extract modifier tokens (anything in headerTail other than visibility/mutability/virtual/override/returns)
    const strippedTail = headerTail
      .replace(/\breturns\s*\([^)]*\)/g, '')
      .replace(/\b(public|external|internal|private|view|pure|payable|virtual|override)\b/g, ' ');
    const modifierTokens = [];
    const modRegex = /\b([A-Za-z_][A-Za-z0-9_]*)(?:\s*\([^)]*\))?/g;
    let m;
    while ((m = modRegex.exec(strippedTail)) !== null) {
      if (m[1]) modifierTokens.push(m[1]);
    }

    functions.push({
      file: filePath,
      name: fnName,
      signature: `${fnName}(${params})`,
      visibility,
      stateMutability,
      modifiers: modifierTokens,
      headerTail,
      body,
      rawBody,
      startLine,
      endLine,
    });
  }

  return functions;
}

/**
 * Disassemble EVM bytecode stream skipping PUSH1..PUSH32 immediate operands
 * so arbitrary constants are never misread as opcodes.
 */
function inspectBytecodeOpcodes(bytecode) {
  if (typeof bytecode !== 'string' || bytecode === '0x' || bytecode.length < 4) {
    return {
      analyzed: false,
      opcodeCounts: {},
      bytesLength: 0,
    };
  }

  const hex = bytecode.startsWith('0x') ? bytecode.slice(2) : bytecode;
  const bytesLength = Math.floor(hex.length / 2);

  const tracked = {
    0x32: 'ORIGIN',
    0x40: 'BLOCKHASH',
    0x42: 'TIMESTAMP',
    0x43: 'NUMBER',
    0x44: 'PREVRANDAO',
    0xf0: 'CREATE',
    0xf1: 'CALL',
    0xf2: 'CALLCODE',
    0xf4: 'DELEGATECALL',
    0xf5: 'CREATE2',
    0xfa: 'STATICCALL',
    0xff: 'SELFDESTRUCT',
  };

  const counts = {};
  let pc = 0;
  while (pc < bytesLength) {
    const byteHex = hex.slice(pc * 2, pc * 2 + 2);
    const opcode = Number.parseInt(byteHex, 16);
    if (Number.isNaN(opcode)) break;

    if (tracked[opcode]) {
      const name = tracked[opcode];
      counts[name] = (counts[name] || 0) + 1;
    }

    // PUSH1 (0x60) .. PUSH32 (0x7f) skip N immediate bytes
    if (opcode >= 0x60 && opcode <= 0x7f) {
      pc += 1 + (opcode - 0x5f);
    } else {
      pc += 1;
    }
  }

  return {
    analyzed: true,
    bytesLength,
    opcodeCounts: counts,
  };
}

function hasAccessControlProtection(fn) {
  const authModPattern =
    /^(only|auth|require|is|check|restrict|governance|admin|owner|role|guardian|minter|pauser|timelock)/i;
  if (fn.modifiers.some((m) => authModPattern.test(m))) {
    return true;
  }
  const body = fn.body;
  return (
    /\bmsg\.sender\s*==\s*[A-Za-z_][A-Za-z0-9_]*|\b[A-Za-z_][A-Za-z0-9_]*\s*==\s*msg\.sender/.test(body) ||
    /\b_checkOwner\s*\(|\b_checkRole\s*\(|\bhasRole\s*\(|\brequire\s*\([^;]*msg\.sender/.test(body)
  );
}

function hasReentrancyGuard(fn, fullSource) {
  if (fn.modifiers.some((m) => /nonreentrant|lock|noReentrant/i.test(m))) {
    return true;
  }
  if (/\b_status\s*==\s*_ENTERED\b|\blocked\s*=\s*true\b|\breentrancy/i.test(fn.body)) {
    return true;
  }
  return false;
}

function createFinding({
  dedupSeed,
  vulnerabilityName,
  category,
  severity,
  confidence = 'Potential Concern',
  findingOrigin = 'Static Analysis Finding',
  affectedFunction = 'Contract-level',
  sourceLocation = null,
  explanation,
  potentialImpact,
  evidence,
  recommendedMitigation,
}) {
  const id = `fnd-${crypto.createHash('sha1').update(dedupSeed).digest('hex').slice(0, 12)}`;
  return {
    id,
    dedupKey: dedupSeed,
    vulnerabilityName,
    category,
    severity,
    confidence,
    findingOrigin,
    affectedFunction,
    sourceLocation,
    explanation,
    potentialImpact,
    evidence,
    recommendedMitigation,
  };
}

/**
 * Analyze Solidity source files across Vulnerability Categories A–L.
 */
function analyzeSoliditySources(sourceFiles, metadata = {}) {
  const findings = [];
  const combinedRaw = sourceFiles.map((f) => f.content).join('\n');
  const usesSafeMathGlobal = /\busing\s+SafeMath\s+for\b/i.test(combinedRaw);
  const hasReentrancyGuardInheritance = /\bReentrancyGuard\b/.test(combinedRaw);

  for (const file of sourceFiles) {
    const clean = stripSolidityCommentsPreserveLines(file.content);
    const pragma = parsePragmaVersion(clean);
    const functions = extractSolidityFunctions(clean, file.content, file.path);
    const fileUsesSafeMath = usesSafeMathGlobal || /\busing\s+SafeMath\s+for\b/.test(clean);
    const hasEip712Domain = /\bDOMAIN_SEPARATOR\b|\b_domainSeparatorV4\b|\bEIP712\b/.test(clean);
    const hasNonceTracking = /\bnonces?\b/i.test(clean);

    // Check Solidity compiler version globally per file
    if (pragma.isPre08 && !fileUsesSafeMath) {
      findings.push(
        createFinding({
          dedupSeed: `arithmetic-pre08:${file.path}`,
          vulnerabilityName: 'Solidity Pre-0.8 Arithmetic Without SafeMath',
          category: 'Integer Arithmetic',
          severity: 'Medium',
          confidence: 'Confirmed Pattern',
          findingOrigin: 'Static Analysis Finding',
          affectedFunction: 'File-wide arithmetic',
          sourceLocation: { file: file.path, startLine: 1, endLine: 10 },
          explanation: `File declares pragma "${pragma.raw}" (<0.8.0) where integer overflow/underflow wraps silently, and no SafeMath library binding was detected.`,
          potentialImpact:
            'Arithmetic wrap-around could corrupt token balances, allowances, fee calculations, or lock durations.',
          evidence: `pragma solidity ${pragma.raw}; (SafeMath not detected in ${file.path})`,
          recommendedMitigation:
            'Upgrade to Solidity >=0.8.0 with built-in checked arithmetic, or apply OpenZeppelin SafeMath to arithmetic operations.',
        })
      );
    }

    for (const fn of functions) {
      const loc = { file: fn.file, startLine: fn.startLine, endLine: fn.endLine };
      const isPublicCallable = fn.visibility === 'public' || fn.visibility === 'external';
      const isReadOnly = fn.stateMutability === 'view' || fn.stateMutability === 'pure';
      const bodyLines = fn.body.split('\n');

      // A. Reentrancy Risk (External call before state mutation without ReentrancyGuard)
      if (!isReadOnly && !hasReentrancyGuard(fn, clean)) {
        let firstExternalCallLine = -1;
        let firstExternalCallText = '';
        let stateWriteAfterCallLine = -1;
        let stateWriteText = '';

        bodyLines.forEach((lineText, idx) => {
          const lineNum = fn.startLine + idx;
          if (
            firstExternalCallLine === -1 &&
            (/\.\s*call\s*(\{[^}]*\})?\s*\(/.test(lineText) ||
              /\.\s*(send|transfer)\s*\(/.test(lineText) ||
              /\bsafeTransferFrom\s*\(|\bsafeTransfer\s*\(/.test(lineText))
          ) {
            firstExternalCallLine = lineNum;
            firstExternalCallText = lineText.trim();
          } else if (
            firstExternalCallLine !== -1 &&
            stateWriteAfterCallLine === -1 &&
            !(/\b(uint|int|bool|address|bytes|string|memory|calldata)\b/.test(lineText)) &&
            /([A-Za-z_][A-Za-z0-9_]*(?:\[[^\]]+\])?\s*(?:\+=|-=|\*=|\/=|=(?!=))|\bdelete\s+[A-Za-z_])/.test(
              lineText
            )
          ) {
            stateWriteAfterCallLine = lineNum;
            stateWriteText = lineText.trim();
          }
        });

        if (firstExternalCallLine !== -1 && stateWriteAfterCallLine !== -1) {
          findings.push(
            createFinding({
              dedupSeed: `reentrancy-cei:${fn.file}:${fn.name}`,
              vulnerabilityName: 'Potential Reentrancy (Checks-Effects-Interactions Violation)',
              category: 'Reentrancy Risk',
              severity: 'High',
              confidence: 'Confirmed Pattern',
              findingOrigin: 'Static Analysis Finding',
              affectedFunction: fn.signature,
              sourceLocation: loc,
              explanation: `Function "${fn.name}" executes an external call on line ${firstExternalCallLine} before updating contract state on line ${stateWriteAfterCallLine}, without a detected nonReentrant guard.`,
              potentialImpact:
                'A malicious recipient contract could re-enter this function via its fallback/receive handler before state balances or flags are updated.',
              evidence: `External call at line ${firstExternalCallLine}: "${firstExternalCallText.slice(0, 110)}" followed by state update at line ${stateWriteAfterCallLine}: "${stateWriteText.slice(0, 110)}"`,
              recommendedMitigation:
                'Follow the Checks-Effects-Interactions pattern (update all state variables prior to external calls) and protect state-mutating external-call paths with OpenZeppelin ReentrancyGuard (nonReentrant).',
            })
          );
        } else if (
          /\.\s*call\s*\{[^}]*value\s*:/.test(fn.body) &&
          !hasReentrancyGuardInheritance &&
          isPublicCallable
        ) {
          findings.push(
            createFinding({
              dedupSeed: `reentrancy-value-call:${fn.file}:${fn.name}`,
              vulnerabilityName: 'ETH Call Without Explicit Reentrancy Guard',
              category: 'Reentrancy Risk',
              severity: 'Low',
              confidence: 'Potential Concern',
              findingOrigin: 'Rule-Based Finding',
              affectedFunction: fn.signature,
              sourceLocation: loc,
              explanation: `Function "${fn.name}" forwards ETH using low-level .call{value: ...} without an explicit ReentrancyGuard modifier.`,
              potentialImpact:
                'Forwards all available gas to the recipient; if cross-function state dependencies exist, reentrancy could be possible.',
              evidence: `Low-level value call in ${fn.signature} (${fn.file}:${fn.startLine}-${fn.endLine})`,
              recommendedMitigation:
                'Consider adding nonReentrant and verifying cross-function state invariants remain safe during external value transfers.',
            })
          );
        }
      }

      // B. Access Control Vulnerabilities
      if (!isReadOnly && /\btx\.origin\b/.test(fn.body) && /\b(require|if|==|!=)\b/.test(fn.body)) {
        findings.push(
          createFinding({
            dedupSeed: `access-tx-origin:${fn.file}:${fn.name}`,
            vulnerabilityName: 'Authorization Using tx.origin',
            category: 'Access Control',
            severity: 'High',
            confidence: 'Confirmed Pattern',
            findingOrigin: 'Static Analysis Finding',
            affectedFunction: fn.signature,
            sourceLocation: loc,
            explanation: `Function "${fn.name}" references tx.origin in conditional or authorization logic.`,
            potentialImpact:
              'If a privileged user interacts with a malicious intermediary contract, that contract can relay calls and pass tx.origin checks.',
            evidence: `tx.origin check detected inside ${fn.signature} (${fn.file}:${fn.startLine})`,
            recommendedMitigation:
              'Replace tx.origin with msg.sender or EIP-2771 trusted forwarder verification.',
          })
        );
      }

      const sensitiveNamePattern =
        /^(withdraw|withdrawAll|sweep|drain|emergencyWithdraw|setOwner|transferOwnership|changeOwner|setAdmin|grantRole|revokeRole|mint|burnFrom|pause|unpause|upgradeTo|upgradeToAndCall|kill|destroy|setFee|setTreasury|setRouter|setOracle|blacklist|freeze)$/i;
      if (
        isPublicCallable &&
        !isReadOnly &&
        sensitiveNamePattern.test(fn.name) &&
        !hasAccessControlProtection(fn) &&
        !/^renounceOwnership$/i.test(fn.name)
      ) {
        findings.push(
          createFinding({
            dedupSeed: `access-unprotected-sensitive:${fn.file}:${fn.name}`,
            vulnerabilityName: 'Sensitive Function Missing Access Control',
            category: 'Access Control',
            severity: /^(setOwner|transferOwnership|changeOwner|setAdmin|grantRole|upgradeTo|upgradeToAndCall|kill|destroy|withdrawAll|drain|sweep)$/i.test(
              fn.name
            )
              ? 'Critical'
              : 'High',
            confidence: 'Potential Concern',
            findingOrigin: 'Static Analysis Finding',
            affectedFunction: fn.signature,
            sourceLocation: loc,
            explanation: `Public/external function "${fn.name}" performs privileged-sounding operations without a recognized authorization modifier (e.g. onlyOwner, onlyRole) or inline msg.sender check.`,
            potentialImpact:
              'Any external account could invoke this function, potentially altering ownership, minting supply, upgrading logic, or draining contract funds.',
            evidence: `Function ${fn.visibility} ${fn.signature} in ${fn.file}:${fn.startLine} has modifiers [${fn.modifiers.join(', ') || 'none'}] and no explicit msg.sender guard.`,
            recommendedMitigation:
              'Restrict access with Ownable (onlyOwner), AccessControl (onlyRole), or explicit msg.sender validation.',
          })
        );
      }

      // C. Integer Arithmetic Risks (unchecked {} blocks in >=0.8)
      if (!pragma.isPre08 && /\bunchecked\s*\{/.test(fn.body)) {
        const uncheckedMatch = fn.body.match(/\bunchecked\s*\{([\s\S]*?)\}/);
        const uncheckedBody = uncheckedMatch ? uncheckedMatch[1] : '';
        const trivialLoopInc = /^\s*\+\+i;\s*$|^\s*i\+\+;\s*$/.test(uncheckedBody.trim());
        if (!trivialLoopInc) {
          findings.push(
            createFinding({
              dedupSeed: `arithmetic-unchecked:${fn.file}:${fn.name}`,
              vulnerabilityName: 'Unchecked Arithmetic Block Detected',
              category: 'Integer Arithmetic',
              severity: 'Low',
              confidence: 'Potential Concern',
              findingOrigin: 'Static Analysis Finding',
              affectedFunction: fn.signature,
              sourceLocation: loc,
              explanation: `Function "${fn.name}" contains an unchecked { ... } block that disables Solidity >=0.8 overflow/underflow checks.`,
              potentialImpact:
                'If user-supplied inputs or unvalidated balances enter the unchecked block, silent integer wrap-around can occur.',
              evidence: `unchecked { ${uncheckedBody.trim().slice(0, 120)} }`,
              recommendedMitigation:
                'Verify strict preconditions (e.g., require(a >= b)) immediately before any unchecked arithmetic, or remove unchecked if gas savings are unnecessary.',
            })
          );
        }
      }

      // D. Unchecked External Calls
      if (!isReadOnly) {
        const uncheckedCallMatches = bodyLines.filter((line) => {
          const hasLowLevel = /\.\s*(call|delegatecall|staticcall|send)\s*(\{[^}]*\})?\s*\(/.test(line);
          if (!hasLowLevel) return false;
          const capturesReturn =
            /\(\s*bool\s+[A-Za-z_][A-Za-z0-9_]*/.test(line) ||
            /\bbool\s+[A-Za-z_][A-Za-z0-9_]*\s*=/.test(line) ||
            /\brequire\s*\(/.test(line) ||
            /\bif\s*\(/.test(line) ||
            /\breturn\b/.test(line);
          return !capturesReturn;
        });

        if (uncheckedCallMatches.length > 0) {
          findings.push(
            createFinding({
              dedupSeed: `unchecked-call:${fn.file}:${fn.name}`,
              vulnerabilityName: 'Unchecked Low-Level External Call Return Value',
              category: 'Unchecked External Calls',
              severity: 'Medium',
              confidence: 'Confirmed Pattern',
              findingOrigin: 'Static Analysis Finding',
              affectedFunction: fn.signature,
              sourceLocation: loc,
              explanation: `Function "${fn.name}" executes a low-level call/send/delegatecall without capturing or checking the boolean success return value.`,
              potentialImpact:
                'Failed external transfers or sub-calls will silently continue execution, leaving contract accounting inconsistent.',
              evidence: uncheckedCallMatches[0].trim().slice(0, 140),
              recommendedMitigation:
                'Capture (bool success, ) = target.call(...) and validate require(success, "Call failed"), or use OpenZeppelin Address.sendValue / SafeERC20.',
            })
          );
        }
      }

      // E. Dangerous Delegatecall Usage
      if (!isReadOnly && /\.\s*delegatecall\s*\(/.test(fn.body)) {
        const isKnownProxy = Boolean(metadata.isProxy) || /Proxy|Upgradeable/i.test(fn.file);
        const targetControlled = hasAccessControlProtection(fn);
        const severity = isKnownProxy && targetControlled ? 'Informational' : !targetControlled ? 'Critical' : 'High';

        findings.push(
          createFinding({
            dedupSeed: `delegatecall:${fn.file}:${fn.name}`,
            vulnerabilityName:
              isKnownProxy && targetControlled
                ? 'Controlled Proxy Delegatecall Pattern'
                : 'Dangerous or Unvalidated Delegatecall Usage',
            category: 'Dangerous Delegatecall',
            severity,
            confidence: severity === 'Informational' ? 'Informational' : 'Potential Concern',
            findingOrigin: 'Static Analysis Finding',
            affectedFunction: fn.signature,
            sourceLocation: loc,
            explanation: `Function "${fn.name}" performs delegatecall, executing external contract bytecode within this contract's storage context.`,
            potentialImpact:
              'If the delegatecall target is attacker-controlled or storage layouts diverge, arbitrary storage corruption, owner takeover, or fund loss can occur.',
            evidence: `delegatecall invoked in ${fn.signature} (${fn.file}:${fn.startLine}); access control detected: ${targetControlled}`,
            recommendedMitigation:
              'Ensure delegatecall targets are strictly immutable or restricted to verified, storage-layout-compatible implementation contracts governed by multisig/timelock.',
          })
        );
      }

      // F. Self-Destruct Risk
      if (!isReadOnly && /\b(selfdestruct|suicide)\s*\(/.test(fn.body)) {
        const restricted = hasAccessControlProtection(fn);
        findings.push(
          createFinding({
            dedupSeed: `selfdestruct:${fn.file}:${fn.name}`,
            vulnerabilityName: restricted
              ? 'Privileged Self-Destruct Capability'
              : 'Unprotected Self-Destruct Vulnerability',
            category: 'Self-Destruct Risk',
            severity: restricted ? 'High' : 'Critical',
            confidence: 'Confirmed Pattern',
            findingOrigin: 'Static Analysis Finding',
            affectedFunction: fn.signature,
            sourceLocation: loc,
            explanation: `Function "${fn.name}" invokes selfdestruct/suicide. Note: Post-Cancun (EIP-6780) on Ethereum, selfdestruct only clears contract code/storage if called in the same transaction as deployment, though it still forcibly sends the contract's ETH balance to the target address.`,
            potentialImpact: restricted
              ? 'A compromised or malicious privileged key can drain the contract ETH balance (and destroy legacy/same-tx contracts).'
              : 'Any caller can trigger selfdestruct to drain contract ETH and potentially render the contract unusable.',
            evidence: `selfdestruct/suicide call inside ${fn.signature} (restricted: ${restricted})`,
            recommendedMitigation:
              'Remove selfdestruct functionality and replace with explicit pause/deprecation and controlled withdrawal mechanisms.',
          })
        );
      }

      // G. Flash Loan & Price Manipulation Exposure
      if (
        !isReadOnly &&
        (/\bgetReserves\s*\(/.test(fn.body) || /\bbalanceOf\s*\([^)]+\)\s*[/*]/.test(fn.body)) &&
        !/\b(latestRoundData|consult|observe|twap)\b/i.test(fn.body)
      ) {
        findings.push(
          createFinding({
            dedupSeed: `oracle-spot-price:${fn.file}:${fn.name}`,
            vulnerabilityName: 'Potential Spot-Price / Reserve Manipulation Exposure',
            category: 'Flash Loan & Price Manipulation',
            severity: 'Medium',
            confidence: 'Potential Concern',
            findingOrigin: 'Rule-Based Finding',
            affectedFunction: fn.signature,
            sourceLocation: loc,
            explanation: `Function "${fn.name}" reads pool reserves or token balances in a state-changing path without a visible TWAP or decentralized oracle check (e.g. Chainlink latestRoundData).`,
            potentialImpact:
              'If spot AMM reserves are used to price assets, collateral, or mint/burn ratios, a flash loan could temporarily skew the ratio within a single transaction.',
            evidence: `Spot reserve/balance calculation detected in ${fn.signature} without TWAP/oracle safeguard.`,
            recommendedMitigation:
              'Use time-weighted average prices (TWAP) or Chainlink price feeds with staleness and circuit-breaker checks instead of instantaneous spot reserves.',
          })
        );
      }

      // H. Timestamp & Block Dependency
      if (
        !isReadOnly &&
        /\b(block\.timestamp|now|block\.number)\b/.test(fn.body) &&
        /[<>]=?|==|%/.test(fn.body)
      ) {
        findings.push(
          createFinding({
            dedupSeed: `timestamp-dep:${fn.file}:${fn.name}`,
            vulnerabilityName: 'Block Timestamp / Block Number Dependency',
            category: 'Timestamp & Block Dependency',
            severity: 'Low',
            confidence: 'Potential Concern',
            findingOrigin: 'Static Analysis Finding',
            affectedFunction: fn.signature,
            sourceLocation: loc,
            explanation: `Function "${fn.name}" uses block.timestamp or block.number in conditional comparison logic.`,
            potentialImpact:
              'Validators/proposers have minor leeway over block timestamps; tight second-level timing windows or deterministic block-number thresholds can be slightly skewed.',
            evidence: `block.timestamp / block.number comparison in ${fn.signature} (${fn.file}:${fn.startLine})`,
            recommendedMitigation:
              'Avoid sub-minute precision requirements on block.timestamp and never rely on block properties for security-critical randomness.',
          })
        );
      }

      // I. Randomness Weakness
      if (
        !isReadOnly &&
        /\b(blockhash|block\.prevrandao|block\.difficulty|block\.timestamp)\b/.test(fn.body) &&
        (/\bkeccak256\b/.test(fn.body) || /%\s*[A-Za-z0-9_]+/.test(fn.body))
      ) {
        findings.push(
          createFinding({
            dedupSeed: `weak-randomness:${fn.file}:${fn.name}`,
            vulnerabilityName: 'Predictable On-Chain Randomness Pattern',
            category: 'Randomness Weakness',
            severity: 'High',
            confidence: 'Potential Concern',
            findingOrigin: 'Static Analysis Finding',
            affectedFunction: fn.signature,
            sourceLocation: loc,
            explanation: `Function "${fn.name}" derives pseudo-random values using block attributes (blockhash, timestamp, or prevrandao/difficulty) combined with hashing or modulo.`,
            potentialImpact:
              'Block proposers or callers simulating transactions can predict or bias outcomes in lotteries, mints, or reward distributions.',
            evidence: `Block-attribute hash/modulo operation in ${fn.signature}`,
            recommendedMitigation:
              'Use verifiable off-chain randomness such as Chainlink VRF or a commit-reveal scheme with economic collateral.',
          })
        );
      }

      // J. Unprotected Initialization
      if (
        isPublicCallable &&
        !isReadOnly &&
        /^(__[A-Za-z0-9_]*_init|initialize|init|setup)[A-Za-z0-9_]*$/i.test(fn.name)
      ) {
        const hasInitModifier = fn.modifiers.some((m) =>
          /^(initializer|reinitializer|onlyInitializing)$/i.test(m)
        );
        const hasInitGuard = /\b_initialized\b|\binitialized\b/.test(fn.body);

        if (!hasInitModifier && !hasInitGuard) {
          findings.push(
            createFinding({
              dedupSeed: `unprotected-init:${fn.file}:${fn.name}`,
              vulnerabilityName: 'Unprotected Initializer Function',
              category: 'Unprotected Initialization',
              severity: 'Critical',
              confidence: 'Confirmed Pattern',
              findingOrigin: 'Static Analysis Finding',
              affectedFunction: fn.signature,
              sourceLocation: loc,
              explanation: `Initialization function "${fn.name}" is ${fn.visibility} and lacks an OpenZeppelin initializer/reinitializer modifier or an explicit initialized state guard.`,
              potentialImpact:
                'An attacker could re-initialize the contract (or initialize an uninitialized proxy implementation) to seize ownership or alter critical configuration.',
              evidence: `${fn.visibility} function ${fn.signature} lacks initializer guard.`,
              recommendedMitigation:
                'Add OpenZeppelin Initializable (initializer modifier) and call _disableInitializers() in implementation constructors.',
            })
          );
        }
      }

      // K. Signature and Replay Protection
      if (/\becrecover\s*\(|\bECDSA\.recover\s*\(/.test(fn.body)) {
        const fnHasNonce = /\bnonce/i.test(fn.body) || hasNonceTracking;
        const fnHasDeadline = /\b(deadline|expir|validUntil|validBefore)\b/i.test(fn.body);
        const fnHasChainId = /\bchainid\b|\bblock\.chainid\b/.test(fn.body) || hasEip712Domain;
        const missing = [];
        if (!fnHasNonce) missing.push('nonce tracking');
        if (!fnHasChainId) missing.push('chain ID / EIP-712 domain separator');
        if (!fnHasDeadline) missing.push('signature expiration deadline');

        if (missing.length > 0) {
          findings.push(
            createFinding({
              dedupSeed: `sig-replay:${fn.file}:${fn.name}`,
              vulnerabilityName: 'Incomplete Signature Replay Protection',
              category: 'Signature & Replay Protection',
              severity: !fnHasNonce ? 'High' : 'Medium',
              confidence: 'Potential Concern',
              findingOrigin: 'Static Analysis Finding',
              affectedFunction: fn.signature,
              sourceLocation: loc,
              explanation: `Signature verification in "${fn.name}" uses ecrecover/ECDSA without detected ${missing.join(', ')}.`,
              potentialImpact:
                'Signed authorizations could be replayed across transactions, across chains (post-fork), or remain valid indefinitely.',
              evidence: `ecrecover/ECDSA.recover found in ${fn.signature}; missing detected guards: ${missing.join(', ')}.`,
              recommendedMitigation:
                'Implement EIP-712 typed structured data hashing (with block.chainid and verifyingContract), per-signer nonces incremented on use, and explicit deadline checks.',
            })
          );
        }
      }

      // L. Centralization & Administrative Risks (only for protected privileged functions)
      if (isPublicCallable && !isReadOnly && hasAccessControlProtection(fn)) {
        const adminCaps = [
          {
            regex: /^(mint|_mint|mintTo)$/i,
            title: 'Privileged Token Minting Capability',
            severity: 'Medium',
            desc: 'Privileged role can mint new tokens, potentially diluting holders if uncapped.',
          },
          {
            regex: /^(pause|unpause|setPaused)$/i,
            title: 'Privileged Contract Pause Control',
            severity: 'Low',
            desc: 'Privileged role can halt user transfers or protocol interactions.',
          },
          {
            regex: /^(blacklist|addBlacklist|freeze|setFrozen|ban|blockAddress)$/i,
            title: 'Privileged Address Blacklisting / Freezing',
            severity: 'Medium',
            desc: 'Privileged role can freeze or restrict specific addresses from transacting.',
          },
          {
            regex: /^(upgradeTo|upgradeToAndCall|setImplementation)$/i,
            title: 'Privileged Contract Logic Upgradeability',
            severity: 'Medium',
            desc: 'Privileged admin can replace implementation logic via proxy upgrade.',
          },
          {
            regex: /^(withdraw|withdrawAll|sweep|drain|emergencyWithdraw|rescueTokens|claimFees)$/i,
            title: 'Privileged Fund / Treasury Withdrawal',
            severity: 'Medium',
            desc: 'Privileged role can withdraw or sweep assets held by the contract.',
          },
        ];

        for (const cap of adminCaps) {
          if (cap.regex.test(fn.name)) {
            findings.push(
              createFinding({
                dedupSeed: `centralization:${fn.file}:${fn.name}`,
                vulnerabilityName: cap.title,
                category: 'Centralization & Administrative Risk',
                severity: cap.severity,
                confidence: 'Confirmed Pattern',
                findingOrigin: 'Rule-Based Finding',
                affectedFunction: fn.signature,
                sourceLocation: loc,
                explanation: `${cap.desc} Controlled via [${fn.modifiers.join(', ') || 'inline sender check'}].`,
                potentialImpact:
                  'Compromise or unilateral misuse of the privileged key directly impacts protocol users.',
                evidence: `Protected privileged function ${fn.signature} (${fn.file}:${fn.startLine})`,
                recommendedMitigation:
                  'Enforce a hardware-backed multisig (e.g. Safe) and a public TimelockController delay for sensitive administrative actions.',
              })
            );
            break;
          }
        }
      }
    }
  }

  return findings;
}

/**
 * Analyze bytecode opcodes (especially valuable when source code is unavailable).
 */
function analyzeBytecodeFindings(metadata) {
  const opcodeInfo = inspectBytecodeOpcodes(metadata.bytecode);
  if (!opcodeInfo.analyzed) return { opcodeInfo, findings: [] };

  const findings = [];
  const counts = opcodeInfo.opcodeCounts;
  const sourceAvailable = metadata.sourceLimitations?.sourceAvailable;

  if (!sourceAvailable) {
    if (counts.SELFDESTRUCT > 0) {
      findings.push(
        createFinding({
          dedupSeed: `bytecode-selfdestruct:${metadata.normalizedAddress}`,
          vulnerabilityName: 'SELFDESTRUCT Opcode Present in Unverified Bytecode',
          category: 'Self-Destruct Risk',
          severity: 'High',
          confidence: 'Confirmed Pattern',
          findingOrigin: 'Bytecode Analysis Finding',
          affectedFunction: 'Unverified Bytecode',
          explanation: `Bytecode disassembly identified ${counts.SELFDESTRUCT} SELFDESTRUCT (0xff) instruction(s). Because source code is unavailable, caller access restrictions cannot be verified.`,
          potentialImpact:
            'Depending on access guards inside the unverified bytecode and EIP-6780 rules, the contract could forcibly transfer ETH or self-destruct if triggered in creation context.',
          evidence: `Opcode SELFDESTRUCT (0xff) count: ${counts.SELFDESTRUCT} across ${opcodeInfo.bytesLength} bytes.`,
          recommendedMitigation:
            'Require source code verification on Etherscan and inspect the function guarding SELFDESTRUCT before trusting funds to this contract.',
        })
      );
    }

    if (counts.DELEGATECALL > 0 && !metadata.isProxy) {
      findings.push(
        createFinding({
          dedupSeed: `bytecode-delegatecall:${metadata.normalizedAddress}`,
          vulnerabilityName: 'DELEGATECALL Opcode in Unverified Non-Standard Bytecode',
          category: 'Dangerous Delegatecall',
          severity: 'Medium',
          confidence: 'Potential Concern',
          findingOrigin: 'Bytecode Analysis Finding',
          affectedFunction: 'Unverified Bytecode',
          explanation: `Bytecode contains ${counts.DELEGATECALL} DELEGATECALL (0xf4) instruction(s) without verified source code.`,
          potentialImpact:
            'Delegatecall executes external code in the contract storage context; unverified targets may allow logic changes or storage manipulation.',
          evidence: `Opcode DELEGATECALL (0xf4) count: ${counts.DELEGATECALL} across ${opcodeInfo.bytesLength} bytes.`,
          recommendedMitigation:
            'Verify source code and confirm whether this contract is a standard proxy pointing to an audited implementation.',
        })
      );
    }

    if (counts.ORIGIN > 0) {
      findings.push(
        createFinding({
          dedupSeed: `bytecode-origin:${metadata.normalizedAddress}`,
          vulnerabilityName: 'ORIGIN (tx.origin) Opcode in Unverified Bytecode',
          category: 'Access Control',
          severity: 'Medium',
          confidence: 'Potential Concern',
          findingOrigin: 'Bytecode Analysis Finding',
          affectedFunction: 'Unverified Bytecode',
          explanation: `Bytecode contains ${counts.ORIGIN} ORIGIN (0x32) instruction(s). If used for authorization instead of gas/EOA checks, phishing relay attacks may apply.`,
          potentialImpact:
            'Contracts relying on tx.origin for authentication are vulnerable when privileged users call malicious contracts.',
          evidence: `Opcode ORIGIN (0x32) count: ${counts.ORIGIN}.`,
          recommendedMitigation: 'Inspect verified source code to ensure tx.origin is not used for authorization.',
        })
      );
    }
  }

  return { opcodeInfo, findings };
}

/**
 * Extract Contract Permissions & Ownership analysis from ABI, source code, and live probes.
 */
function analyzePermissionsAndOwnership(metadata) {
  const abi = Array.isArray(metadata.abi) ? metadata.abi : [];
  const sourceFiles = Array.isArray(metadata.sourceFiles) ? metadata.sourceFiles : [];
  const combinedClean = sourceFiles.map((f) => stripSolidityCommentsPreserveLines(f.content)).join('\n');

  const sourceFunctions = [];
  for (const f of sourceFiles) {
    const clean = stripSolidityCommentsPreserveLines(f.content);
    sourceFunctions.push(...extractSolidityFunctions(clean, f.content, f.path));
  }

  const fnByName = new Map();
  for (const sf of sourceFunctions) {
    if (!fnByName.has(sf.name)) fnByName.set(sf.name, sf);
  }

  const permissionEntries = [];
  const seenNames = new Set();

  const classifyAbiOrSourceFn = (name, stateMutability = 'nonpayable', sourceFn = null) => {
    const lower = name.toLowerCase();
    const mods = sourceFn?.modifiers || [];
    const hasMod = mods.length > 0;
    const modLabel = hasMod ? mods.join(', ') : null;

    let accessModifierOrRole = modLabel || 'Unverified / Public';
    let permissionHolder = 'Unknown';
    if (mods.some((m) => /onlyowner/i.test(m)) || metadata.onChainOwnerAddress) {
      if (mods.some((m) => /onlyowner/i.test(m))) {
        permissionHolder = metadata.onChainOwnerAddress || 'Contract Owner (onlyOwner)';
      }
    }
    const roleMatch = mods.find((m) => /onlyrole|role|admin/i.test(m));
    if (roleMatch) {
      permissionHolder = metadata.proxyAdminAddress || `Role Holder (${roleMatch})`;
    }

    const rules = [
      {
        test: /^transferownership$/i,
        desc: 'Transfers administrative ownership to a new address.',
        risk: 'Compromise of current owner key allows full administrative takeover.',
        severity: 'High',
      },
      {
        test: /^renounceownership$/i,
        desc: 'Permanently sets contract owner to the zero address.',
        risk: 'Renouncement disables owner-only controls, but does NOT automatically guarantee safety if other roles, proxy admins, or code bugs remain.',
        severity: 'Informational',
      },
      {
        test: /^(grantrole|revokerole|renouncerole|setadmin|changeadmin)$/i,
        desc: 'Modifies role-based access control permissions or proxy admin.',
        risk: 'Admin role holders can escalate privileges across protected functions.',
        severity: 'High',
      },
      {
        test: /^(upgradeto|upgradetoandcall|setimplementation)$/i,
        desc: 'Upgrades the proxy implementation contract address.',
        risk: 'Upgrade key can replace all contract logic and potentially access contract funds/storage.',
        severity: 'Critical',
      },
      {
        test: /^(pause|unpause|setpaused)$/i,
        desc: 'Pauses or unpauses core contract execution or transfers.',
        risk: 'Privileged entity can temporarily freeze user interactions.',
        severity: 'Medium',
      },
      {
        test: /^(mint|mintto|_mint|setminter)$/i,
        desc: 'Mints new token supply or authorizes minting addresses.',
        risk: 'Uncapped minting can dilute existing token holders.',
        severity: 'High',
      },
      {
        test: /^(burn|burnfrom)$/i,
        desc: 'Destroys tokens from supply or balances.',
        risk: 'If callable on arbitrary accounts without allowance, could destroy user holdings.',
        severity: 'Medium',
      },
      {
        test: /^(blacklist|addblacklist|freeze|ban|setblacklisted)$/i,
        desc: 'Restricts or freezes specific addresses from transferring or interacting.',
        risk: 'Centralized censorship risk over user addresses.',
        severity: 'Medium',
      },
      {
        test: /^(emergencywithdraw|withdraw|withdrawall|sweep|drain|rescuetokens)$/i,
        desc: 'Withdraws native currency or ERC-20 tokens from contract reserves.',
        risk: 'Privileged or unprotected withdrawal could drain contract treasury or user deposits.',
        severity: 'High',
      },
      {
        test: /^(settreasury|setfee|setfeerecipient|setoracle|setrouter)$/i,
        desc: 'Updates critical economic, treasury, or dependency addresses.',
        risk: 'Parameter manipulation can redirect fees or alter protocol pricing behavior.',
        severity: 'Medium',
      },
    ];

    for (const r of rules) {
      if (r.test.test(name)) {
        if (!sourceFn && stateMutability !== 'view' && stateMutability !== 'pure') {
          accessModifierOrRole = metadata.abiAvailable ? 'ABI Mutating Function (verify modifier in source)' : 'Unknown';
        }
        return {
          functionName: sourceFn ? sourceFn.signature : name,
          accessModifierOrRole,
          permissionHolder,
          functionDescription: r.desc,
          potentialRisk: r.risk,
          severity: r.severity,
        };
      }
    }

    // Also include any source function that uses an explicit auth modifier
    if (
      sourceFn &&
      (sourceFn.visibility === 'public' || sourceFn.visibility === 'external') &&
      stateMutability !== 'view' &&
      stateMutability !== 'pure' &&
      mods.some((m) => /^(only|auth|admin|owner|role|governance)/i.test(m))
    ) {
      return {
        functionName: sourceFn.signature,
        accessModifierOrRole: mods.join(', '),
        permissionHolder: metadata.onChainOwnerAddress || `Modifier (${mods[0]})`,
        functionDescription: `Privileged state-changing function guarded by ${mods.join(', ')}.`,
        potentialRisk: 'Administrative control exposed to the designated role or owner.',
        severity: 'Low',
      };
    }

    return null;
  };

  for (const item of abi) {
    if (!item || item.type !== 'function' || !item.name) continue;
    const name = String(item.name);
    if (seenNames.has(name)) continue;
    const sf = fnByName.get(name) || null;
    const entry = classifyAbiOrSourceFn(name, item.stateMutability, sf);
    if (entry) {
      seenNames.add(name);
      permissionEntries.push(entry);
    }
  }

  for (const sf of sourceFunctions) {
    if (seenNames.has(sf.name)) continue;
    const entry = classifyAbiOrSourceFn(sf.name, sf.stateMutability, sf);
    if (entry) {
      seenNames.add(sf.name);
      permissionEntries.push(entry);
    }
  }

  const hasOwnershipTransfer =
    seenNames.has('transferOwnership') || /\btransferOwnership\b/.test(combinedClean);
  const hasRenounceOwnership =
    seenNames.has('renounceOwnership') || /\brenounceOwnership\b/.test(combinedClean);
  const hasRoleBasedAccess =
    /\bAccessControl\b|\bhasRole\s*\(|\bgrantRole\b/.test(combinedClean) || seenNames.has('grantRole');
  const isPausable =
    /\bPausable\b|\bpaused\b/.test(combinedClean) || seenNames.has('pause') || seenNames.has('unpause');
  const isUpgradeable =
    Boolean(metadata.isProxy) ||
    /\bUUPSUpgradeable\b|\bTransparentUpgradeableProxy\b|\bupgradeTo\b/.test(combinedClean) ||
    seenNames.has('upgradeTo') ||
    seenNames.has('upgradeToAndCall');
  const hasMinting = seenNames.has('mint') || seenNames.has('mintTo');
  const hasBurning = seenNames.has('burn') || seenNames.has('burnFrom');
  const hasBlacklisting =
    seenNames.has('blacklist') || seenNames.has('addBlacklist') || seenNames.has('freeze');
  const hasEmergencyWithdraw =
    seenNames.has('emergencyWithdraw') || seenNames.has('withdrawAll') || seenNames.has('sweep');

  const hasOwnable =
    /\bOwnable\b|\bonlyOwner\b/.test(combinedClean) ||
    Boolean(metadata.onChainOwnerAddress) ||
    hasOwnershipTransfer;

  const controlClassifications = [];
  if (hasOwnable) controlClassifications.push('Owner Controlled');
  if (hasRoleBasedAccess) controlClassifications.push('Role Controlled');
  if (isUpgradeable) controlClassifications.push('Upgradeable');
  if (isPausable) controlClassifications.push('Pausable');

  if (controlClassifications.length === 0) {
    if (metadata.sourceLimitations?.sourceAvailable || metadata.abiAvailable) {
      controlClassifications.push('Permissionless');
    } else {
      controlClassifications.push('Unknown / Insufficient Data');
    }
  }

  const ZERO = '0x0000000000000000000000000000000000000000';
  const ownershipRenouncedOnChain = metadata.onChainOwnerAddress === ZERO;

  return {
    ownerAddress: metadata.onChainOwnerAddress || null,
    proxyAdminAddress: metadata.proxyAdminAddress || null,
    ownershipRenouncedOnChain,
    hasOwnershipTransfer,
    hasRenounceOwnership,
    hasRoleBasedAccess,
    isUpgradeable,
    isPausable,
    hasMinting,
    hasBurning,
    hasBlacklisting,
    hasEmergencyWithdraw,
    controlClassifications,
    primaryControlModel: controlClassifications[0],
    privilegedFunctions: permissionEntries,
    safetyCaveat:
      'Ownership renouncement does not automatically make a contract safe: proxy admins, secondary roles, immutable logic flaws, or centralization hooks in external dependencies may still pose risk.',
  };
}

/**
 * Safely execute Slither in an isolated temporary directory if SLITHER_ENABLED=true.
 * Never passes shell interpolation or user-controlled binary paths.
 */
async function runIsolatedSlither(sourceFiles) {
  if (!env.SLITHER_ENABLED) {
    return {
      status: 'disabled',
      findings: [],
      message: 'Slither CLI integration is disabled (SLITHER_ENABLED=false). Built-in Solidity & bytecode static analyzer executed.',
    };
  }

  if (!Array.isArray(sourceFiles) || sourceFiles.length === 0) {
    return {
      status: 'skipped_no_source',
      findings: [],
      message: 'Slither skipped because verified Solidity source files were not available.',
    };
  }

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'wra-slither-'));
  try {
    const writtenPaths = [];
    for (let idx = 0; idx < sourceFiles.length; idx += 1) {
      const safeRel = String(sourceFiles[idx].path || `Contract_${idx}.sol`)
        .replace(/[^A-Za-z0-9_./-]/g, '_')
        .replace(/^\/+/, '');
      const destPath = path.resolve(tmpRoot, safeRel);
      if (!destPath.startsWith(tmpRoot + path.sep) && destPath !== tmpRoot) {
        continue; // Prevent path traversal
      }
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.writeFileSync(destPath, sourceFiles[idx].content, 'utf8');
      writtenPaths.push(destPath);
    }

    if (writtenPaths.length === 0) {
      return { status: 'skipped_no_source', findings: [], message: 'No valid Solidity source files to analyze.' };
    }

    const result = await new Promise((resolve) => {
      execFile(
        'slither',
        [tmpRoot, '--json', '-'],
        {
          timeout: env.CONTRACT_ANALYZER_TIMEOUT_MS,
          maxBuffer: 2 * 1024 * 1024,
          windowsHide: true,
        },
        (error, stdout, stderr) => {
          if (error) {
            if (error.code === 'ENOENT') {
              return resolve({
                status: 'unavailable',
                findings: [],
                message: 'Slither binary is not installed in the host PATH. No Slither findings fabricated.',
              });
            }
            if (error.killed || error.signal === 'SIGTERM') {
              return resolve({
                status: 'timeout',
                findings: [],
                message: `Slither execution timed out after ${env.CONTRACT_ANALYZER_TIMEOUT_MS}ms.`,
              });
            }
            // Slither exits non-zero when detectors trigger, so still check stdout JSON
            if (stdout && stdout.trim().startsWith('{')) {
              return resolve({ status: 'ok', rawStdout: stdout });
            }
            return resolve({
              status: 'failed',
              findings: [],
              message: `Slither exited with error: ${(stderr || error.message || '').slice(0, 220)}`,
            });
          }
          return resolve({ status: 'ok', rawStdout: stdout });
        }
      );
    });

    if (result.status !== 'ok') {
      return result;
    }

    let parsed;
    try {
      parsed = JSON.parse(result.rawStdout);
    } catch {
      return {
        status: 'failed',
        findings: [],
        message: 'Slither returned non-JSON output.',
      };
    }

    const detectors = Array.isArray(parsed?.results?.detectors) ? parsed.results.detectors : [];
    const normalized = detectors.slice(0, 50).map((det, idx) => {
      const impact = String(det.impact || 'Informational');
      const sevMap = {
        High: 'High',
        Medium: 'Medium',
        Low: 'Low',
        Informational: 'Informational',
        Optimization: 'Informational',
      };
      const firstElem = Array.isArray(det.elements) ? det.elements[0] : null;
      return createFinding({
        dedupSeed: `slither:${det.check || idx}:${firstElem?.name || 'global'}`,
        vulnerabilityName: `Slither: ${det.check || 'Detector Finding'}`,
        category: mapSlitherCheckToCategory(det.check),
        severity: sevMap[impact] || 'Informational',
        confidence: det.confidence === 'High' ? 'Confirmed Pattern' : 'Potential Concern',
        findingOrigin: 'Slither Finding',
        affectedFunction: firstElem?.name || 'Contract-level',
        sourceLocation: firstElem?.source_mapping?.lines?.length
          ? {
              file: firstElem.source_mapping.filename_relative || 'Contract.sol',
              startLine: firstElem.source_mapping.lines[0],
              endLine: firstElem.source_mapping.lines[firstElem.source_mapping.lines.length - 1],
            }
          : null,
        explanation: String(det.description || 'Reported by Slither static analyzer.').slice(0, 800),
        potentialImpact: `Slither impact classification: ${impact} (confidence: ${det.confidence || 'Medium'}).`,
        evidence: String(det.description || '').slice(0, 300),
        recommendedMitigation: 'Review the flagged location and apply standard Solidity security remediation.',
      });
    });

    return {
      status: 'ok',
      findings: normalized,
      message: `Slither executed and returned ${normalized.length} normalized finding(s).`,
    };
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

function mapSlitherCheckToCategory(checkName = '') {
  const c = String(checkName).toLowerCase();
  if (c.includes('reentran')) return 'Reentrancy Risk';
  if (c.includes('tx-origin') || c.includes('suicidal') || c.includes('unprotected')) {
    return c.includes('suicidal') ? 'Self-Destruct Risk' : 'Access Control';
  }
  if (c.includes('delegatecall')) return 'Dangerous Delegatecall';
  if (c.includes('unchecked')) return 'Unchecked External Calls';
  if (c.includes('timestamp') || c.includes('block')) return 'Timestamp & Block Dependency';
  if (c.includes('divide-before-multiply') || c.includes('overflow')) return 'Integer Arithmetic';
  return 'Other Risks';
}

/**
 * Execute full static analysis pipeline according to requested analysisType.
 */
async function runContractStaticAnalysis(metadata, options = {}) {
  const analysisType = options.analysisType || 'comprehensive';
  const startMs = Date.now();
  const timeoutMs = options.timeoutMs || env.CONTRACT_ANALYZER_TIMEOUT_MS;

  const checkTimeout = () => {
    if (Date.now() - startMs > timeoutMs) {
      const err = new Error(`Static analysis timed out after ${timeoutMs}ms.`);
      err.code = 'ANALYZER_TIMEOUT';
      throw err;
    }
  };

  let allFindings = [];
  let slitherResult = {
    status: env.SLITHER_ENABLED ? 'not_run' : 'disabled',
    findings: [],
    message: env.SLITHER_ENABLED
      ? 'Slither not invoked for this analysis mode.'
      : 'Slither CLI integration is disabled (SLITHER_ENABLED=false).',
  };

  // Combine contract + implementation sources (for proxy contracts) if available
  const combinedSourceFiles = [...(metadata.sourceFiles || [])];
  if (metadata.implementationDetails?.sourceFiles?.length) {
    for (const implFile of metadata.implementationDetails.sourceFiles) {
      combinedSourceFiles.push({
        path: `implementation/${implFile.path}`,
        content: implFile.content,
      });
    }
  }

  checkTimeout();

  // Bytecode analysis always runs
  const { opcodeInfo, findings: bytecodeFindings } = analyzeBytecodeFindings(metadata);
  allFindings.push(...bytecodeFindings);

  // Proxy structural observation
  if (metadata.isProxy) {
    allFindings.push(
      createFinding({
        dedupSeed: `proxy-detected:${metadata.normalizedAddress}`,
        vulnerabilityName: `${metadata.proxyType || 'Proxy'} Pattern Detected`,
        category: 'Proxy & Upgradeability',
        severity: 'Informational',
        confidence: 'Confirmed Pattern',
        findingOrigin: 'Rule-Based Finding',
        affectedFunction: 'Proxy Architecture',
        explanation: `Contract delegates execution to implementation ${metadata.implementationAddress || 'address (unresolved)'}. Security posture depends heavily on both the proxy admin controls and the implementation contract.`,
        potentialImpact:
          'Upgradeable proxies allow implementation logic changes; verify whether upgrade authority is governed by a timelock/multisig.',
        evidence: `Proxy type: ${metadata.proxyType || 'Detected Proxy'}, Implementation: ${metadata.implementationAddress || 'Unknown'}, Proxy Admin: ${metadata.proxyAdminAddress || 'Unknown'}`,
        recommendedMitigation:
          'Inspect the implementation contract directly and verify proxy admin governance controls.',
      })
    );
  }

  // Source-level vulnerability detection
  if (analysisType !== 'permissions' && combinedSourceFiles.length > 0) {
    checkTimeout();
    const sourceFindings = analyzeSoliditySources(combinedSourceFiles, metadata);
    allFindings.push(...sourceFindings);

    if (analysisType === 'vulnerability' || analysisType === 'comprehensive') {
      if (typeof options.slitherRunner === 'function') {
        slitherResult = await options.slitherRunner(combinedSourceFiles);
      } else {
        slitherResult = await runIsolatedSlither(combinedSourceFiles);
      }
      if (Array.isArray(slitherResult.findings)) {
        allFindings.push(...slitherResult.findings);
      }
    }
  }

  // Permissions & Ownership analysis
  const ownershipAndPermissions = analyzePermissionsAndOwnership(metadata);

  // If permissions-only or basic mode, ensure administrative findings from permissions also surface clearly
  if (analysisType === 'permissions') {
    allFindings = allFindings.filter(
      (f) =>
        f.category === 'Access Control' ||
        f.category === 'Centralization & Administrative Risk' ||
        f.category === 'Proxy & Upgradeability' ||
        f.category === 'Unprotected Initialization'
    );
  }

  // Deduplicate findings by dedupKey (prevents artificial score inflation)
  const dedupMap = new Map();
  for (const finding of allFindings) {
    const key = finding.dedupKey || `${finding.category}:${finding.vulnerabilityName}:${finding.affectedFunction}`;
    if (!dedupMap.has(key)) {
      dedupMap.set(key, finding);
    }
  }

  const deduplicatedFindings = Array.from(dedupMap.values());

  return {
    analyzerVersion: ANALYZER_VERSION,
    analysisEngine:
      slitherResult.status === 'ok'
        ? 'Slither + WRA Solidity & Bytecode Static Analyzer'
        : 'WRA Solidity & Bytecode Static Analyzer',
    slitherStatus: slitherResult.status,
    slitherMessage: slitherResult.message,
    opcodeSummary: opcodeInfo,
    findings: deduplicatedFindings,
    ownershipAndPermissions,
    durationMs: Date.now() - startMs,
  };
}

module.exports = {
  ANALYZER_VERSION,
  runContractStaticAnalysis,
  analyzeSoliditySources,
  analyzeBytecodeFindings,
  analyzePermissionsAndOwnership,
  inspectBytecodeOpcodes,
  stripSolidityCommentsPreserveLines,
  extractSolidityFunctions,
  runIsolatedSlither,
};
