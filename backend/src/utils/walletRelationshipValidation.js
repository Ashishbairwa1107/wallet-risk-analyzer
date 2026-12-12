const { AppError } = require('../middleware/errorMiddleware');
const {
  SUPPORTED_CHAINS,
  isLiveChainSupported,
  isValidWalletAddress,
} = require('./validators');

const MIN_DEPTH = 1;
const MAX_DEPTH = 3;
const DEFAULT_DEPTH = 2;

const DEFAULT_RELATIONSHIP_THRESHOLDS = Object.freeze({
  repeatedMinCount: 3,
  shortIntervalMinutes: 60,
  highFrequencyDailyMultiplier: 3,
  concentrationThresholdRatio: 0.5,
  smallValueEthThreshold: 0.01,
  smallValueTokenThreshold: 10,
  minReciprocalCount: 1,
  sequentialWindowMinutes: 120,
});

function parseNumericThreshold(raw, fallback, { min, max, integer = false, name }) {
  if (raw === undefined || raw === null || raw === '') {
    return fallback;
  }
  const num = Number(raw);
  if (Number.isNaN(num) || !Number.isFinite(num)) {
    throw new AppError(`Invalid threshold "${name}": must be a valid number.`, 400);
  }
  if (integer && !Number.isInteger(num)) {
    throw new AppError(`Invalid threshold "${name}": must be an integer.`, 400);
  }
  if (num < min || num > max) {
    throw new AppError(`Invalid threshold "${name}": must be between ${min} and ${max}.`, 400);
  }
  return num;
}

function resolveThresholds(rawThresholds = {}) {
  if (rawThresholds !== undefined && rawThresholds !== null && typeof rawThresholds !== 'object') {
    throw new AppError('thresholds must be an object of numeric configuration parameters.', 400);
  }
  const src = rawThresholds || {};
  return {
    repeatedMinCount: parseNumericThreshold(
      src.repeatedMinCount,
      DEFAULT_RELATIONSHIP_THRESHOLDS.repeatedMinCount,
      { min: 2, max: 100, integer: true, name: 'repeatedMinCount' }
    ),
    shortIntervalMinutes: parseNumericThreshold(
      src.shortIntervalMinutes,
      DEFAULT_RELATIONSHIP_THRESHOLDS.shortIntervalMinutes,
      { min: 1, max: 1440, integer: true, name: 'shortIntervalMinutes' }
    ),
    highFrequencyDailyMultiplier: parseNumericThreshold(
      src.highFrequencyDailyMultiplier,
      DEFAULT_RELATIONSHIP_THRESHOLDS.highFrequencyDailyMultiplier,
      { min: 1.5, max: 20, integer: false, name: 'highFrequencyDailyMultiplier' }
    ),
    concentrationThresholdRatio: parseNumericThreshold(
      src.concentrationThresholdRatio,
      DEFAULT_RELATIONSHIP_THRESHOLDS.concentrationThresholdRatio,
      { min: 0.2, max: 0.99, integer: false, name: 'concentrationThresholdRatio' }
    ),
    smallValueEthThreshold: parseNumericThreshold(
      src.smallValueEthThreshold,
      DEFAULT_RELATIONSHIP_THRESHOLDS.smallValueEthThreshold,
      { min: 0.000001, max: 10, integer: false, name: 'smallValueEthThreshold' }
    ),
    smallValueTokenThreshold: parseNumericThreshold(
      src.smallValueTokenThreshold,
      DEFAULT_RELATIONSHIP_THRESHOLDS.smallValueTokenThreshold,
      { min: 0.0001, max: 1000000, integer: false, name: 'smallValueTokenThreshold' }
    ),
    minReciprocalCount: parseNumericThreshold(
      src.minReciprocalCount,
      DEFAULT_RELATIONSHIP_THRESHOLDS.minReciprocalCount,
      { min: 1, max: 50, integer: true, name: 'minReciprocalCount' }
    ),
    sequentialWindowMinutes: parseNumericThreshold(
      src.sequentialWindowMinutes,
      DEFAULT_RELATIONSHIP_THRESHOLDS.sequentialWindowMinutes,
      { min: 1, max: 10080, integer: true, name: 'sequentialWindowMinutes' }
    ),
  };
}

/**
 * Validate and normalize payload for POST /api/wallet-relationships/analyze.
 */
function validateRelationshipAnalyzeInput(body = {}) {
  const blockchain = String(body.blockchain || body.chain || 'ethereum')
    .trim()
    .toLowerCase();

  if (!SUPPORTED_CHAINS.includes(blockchain)) {
    throw new AppError(`Unsupported blockchain network: ${blockchain}`, 400);
  }

  const rawAddress = body.walletAddress || body.wallet_address || '';
  const addrCheck = isValidWalletAddress(rawAddress, blockchain);
  if (!addrCheck.valid) {
    throw new AppError(addrCheck.error, 400);
  }

  if (!isLiveChainSupported(blockchain)) {
    throw new AppError(
      `Live relationship detection is currently supported for Ethereum Mainnet only; "${blockchain}" does not have an active provider configured.`,
      400
    );
  }

  const rawDepth =
    body.depth === undefined || body.depth === null || body.depth === ''
      ? DEFAULT_DEPTH
      : Number(body.depth);

  if (!Number.isInteger(rawDepth) || rawDepth < MIN_DEPTH || rawDepth > MAX_DEPTH) {
    throw new AppError(`depth must be an integer between ${MIN_DEPTH} and ${MAX_DEPTH}.`, 400);
  }

  const thresholds = resolveThresholds(body.thresholds);

  return {
    rootWalletAddress: addrCheck.normalized,
    blockchain,
    depth: rawDepth,
    thresholds,
    forceRefresh: Boolean(body.forceRefresh),
  };
}

module.exports = {
  MIN_DEPTH,
  MAX_DEPTH,
  DEFAULT_DEPTH,
  DEFAULT_RELATIONSHIP_THRESHOLDS,
  resolveThresholds,
  validateRelationshipAnalyzeInput,
};
