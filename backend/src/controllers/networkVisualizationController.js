const networkVisualizationService = require('../services/networkVisualizationService');

/**
 * GET /api/network-visualization/:address
 */
async function getInitialNetwork(req, res, next) {
  return networkVisualizationService.getInitialNetwork(req, res, next);
}

/**
 * GET /api/network-visualization/:address/connections?depth=2
 */
async function getWalletConnections(req, res, next) {
  return networkVisualizationService.getWalletConnections(req, res, next);
}

/**
 * POST /api/network-visualization/clusters
 */
async function analyzeClusters(req, res, next) {
  return networkVisualizationService.analyzeClusters(req, res, next);
}

/**
 * GET /api/network-visualization/wallet/:address/details
 */
async function getWalletDetails(req, res, next) {
  return networkVisualizationService.getWalletDetails(req, res, next);
}

/**
 * GET /api/network-visualization/relationships
 */
async function getFilteredRelationships(req, res, next) {
  return networkVisualizationService.getFilteredRelationships(req, res, next);
}

module.exports = {
  getInitialNetwork,
  getWalletConnections,
  analyzeClusters,
  getWalletDetails,
  getFilteredRelationships,
};
