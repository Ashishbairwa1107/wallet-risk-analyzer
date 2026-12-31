const swaggerJsdoc = require('swagger-jsdoc');
const env = require('./environment');

const options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'Wallet Risk Analyzer API',
      version: '1.0.0',
      description:
        'Backend API for Blockchain-Based Suspicious Wallet Detection Using Machine Learning. Analyze. Detect. Understand Blockchain Wallet Risks.',
    },
    servers: [
      {
        url: env.BACKEND_PUBLIC_URL || '/',
        description: env.BACKEND_PUBLIC_URL ? 'Configured Backend Server' : 'Current Origin',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
        cookieAuth: {
          type: 'apiKey',
          in: 'cookie',
          name: 'wra_token',
        },
      },
    },
    paths: {
      '/api/health': {
        get: {
          tags: ['System'],
          summary: 'Backend and dependency health check',
          responses: {
            200: { description: 'Service status report' },
          },
        },
      },
      '/api/auth/register': {
        post: {
          tags: ['Authentication'],
          summary: 'Register a new user account',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['fullName', 'email', 'password'],
                  properties: {
                    fullName: { type: 'string', example: 'Ashish Bairwa' },
                    email: { type: 'string', format: 'email', example: 'user@example.com' },
                    password: { type: 'string', minLength: 8, example: 'Password123' },
                  },
                },
              },
            },
          },
          responses: {
            201: { description: 'User registered with JWT token' },
            400: { description: 'Validation error' },
            409: { description: 'Email already registered' },
          },
        },
      },
      '/api/auth/login': {
        post: {
          tags: ['Authentication'],
          summary: 'Authenticate user and issue JWT',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['email', 'password'],
                  properties: {
                    email: { type: 'string', format: 'email', example: 'user@example.com' },
                    password: { type: 'string', example: 'Password123' },
                    rememberMe: { type: 'boolean', example: true },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: 'Authenticated user and JWT token' },
            401: { description: 'Invalid credentials' },
          },
        },
      },
      '/api/auth/me': {
        get: {
          tags: ['Authentication'],
          summary: 'Get authenticated user profile',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: {
            200: { description: 'Current user profile' },
            401: { description: 'Unauthorized' },
          },
        },
      },
      '/api/auth/logout': {
        post: {
          tags: ['Authentication'],
          summary: 'Logout and clear authentication cookie',
          responses: {
            200: { description: 'Logged out' },
          },
        },
      },
      '/api/auth/change-password': {
        post: {
          tags: ['Authentication'],
          summary: 'Update password for authenticated user',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['currentPassword', 'newPassword'],
                  properties: {
                    currentPassword: { type: 'string' },
                    newPassword: { type: 'string', minLength: 8 },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: 'Password updated' },
            401: { description: 'Current password incorrect or unauthorized' },
          },
        },
      },
      '/api/wallet/analyze': {
        post: {
          tags: ['Wallet Analysis'],
          summary: 'Analyze a public blockchain wallet address',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['wallet_address'],
                  properties: {
                    wallet_address: {
                      type: 'string',
                      example: '0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a',
                    },
                    chain: { type: 'string', enum: ['ethereum', 'polygon', 'arbitrum', 'bsc'], default: 'ethereum' },
                    mode: { type: 'string', enum: ['live', 'demo'], default: 'live' },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: 'Structured wallet risk assessment' },
            400: { description: 'Invalid wallet address or unsupported chain' },
            503: { description: 'Blockchain provider unavailable or unconfigured' },
          },
        },
      },
      '/api/wallet/intelligence-profile': {
        post: {
          tags: ['Wallet Intelligence Profile'],
          summary: 'Generate a behavioral Wallet Intelligence Profile from historical transaction data',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['walletAddress'],
                  properties: {
                    walletAddress: {
                      type: 'string',
                      example: '0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a',
                    },
                    blockchain: {
                      type: 'string',
                      enum: ['ethereum', 'polygon', 'arbitrum', 'bsc'],
                      default: 'ethereum',
                    },
                    dateRange: {
                      type: 'object',
                      properties: {
                        preset: { type: 'string', enum: ['all', '7d', '30d', '90d', '1y', 'custom'] },
                        startDate: { type: 'string', format: 'date-time' },
                        endDate: { type: 'string', format: 'date-time' },
                      },
                    },
                    dormancyDays: { type: 'integer', default: 90, minimum: 7, maximum: 3650 },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: 'Generated wallet intelligence profile' },
            400: { description: 'Invalid wallet address, chain, or date range' },
            503: { description: 'Blockchain provider unavailable or unconfigured' },
          },
        },
      },
      '/api/wallet/intelligence-profile/history': {
        get: {
          tags: ['Wallet Intelligence Profile'],
          summary: 'List previously generated intelligence profiles for the authenticated user',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [
            { name: 'walletAddress', in: 'query', schema: { type: 'string' } },
            { name: 'blockchain', in: 'query', schema: { type: 'string' } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 25 } },
          ],
          responses: {
            200: { description: 'List of saved intelligence profile summaries' },
            401: { description: 'Unauthorized' },
          },
        },
      },
      '/api/wallet/intelligence-profile/{profileId}': {
        get: {
          tags: ['Wallet Intelligence Profile'],
          summary: 'Retrieve a saved wallet intelligence profile by ID (owner only)',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [{ name: 'profileId', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            200: { description: 'Full saved wallet intelligence profile' },
            403: { description: 'Forbidden' },
            404: { description: 'Profile not found' },
          },
        },
        delete: {
          tags: ['Wallet Intelligence Profile'],
          summary: 'Delete a saved wallet intelligence profile (owner only)',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [{ name: 'profileId', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            200: { description: 'Profile deleted' },
            403: { description: 'Forbidden' },
            404: { description: 'Profile not found' },
          },
        },
      },
      '/api/wallet/history': {
        get: {
          tags: ['History'],
          summary: 'Get authenticated user wallet analysis history',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [
            { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 50 } },
            { name: 'search', in: 'query', schema: { type: 'string' } },
            { name: 'chain', in: 'query', schema: { type: 'string' } },
            { name: 'riskCategory', in: 'query', schema: { type: 'string', enum: ['Low', 'Medium', 'High', 'Critical'] } },
            { name: 'sortBy', in: 'query', schema: { type: 'string', enum: ['createdAt', 'riskScore'], default: 'createdAt' } },
            { name: 'order', in: 'query', schema: { type: 'string', enum: ['asc', 'desc'], default: 'desc' } },
          ],
          responses: {
            200: { description: 'List of saved wallet analyses' },
            401: { description: 'Unauthorized' },
          },
        },
      },
      '/api/wallet/compare': {
        post: {
          tags: ['Comparison'],
          summary: 'Compare two blockchain wallet addresses side by side',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    walletA: { type: 'string' },
                    walletB: { type: 'string' },
                    wallet_a: { type: 'string' },
                    wallet_b: { type: 'string' },
                    chain: { type: 'string', default: 'ethereum' },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: 'Side-by-side wallet comparison result' },
            400: { description: 'Invalid wallet inputs' },
          },
        },
      },
      '/api/wallet/reports': {
        get: {
          tags: ['Reports'],
          summary: 'List available reports for authenticated user analyses',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: {
            200: { description: 'List of report metadata records' },
            401: { description: 'Unauthorized' },
          },
        },
      },
      '/api/wallet/report/{analysisId}': {
        get: {
          tags: ['Reports'],
          summary: 'Generate and download PDF risk assessment report',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [
            { name: 'analysisId', in: 'path', required: true, schema: { type: 'string' } },
          ],
          responses: {
            200: { description: 'PDF binary document' },
            403: { description: 'Forbidden (not owner)' },
            404: { description: 'Analysis not found' },
          },
        },
      },
      '/api/wallet/{analysisId}': {
        get: {
          tags: ['History'],
          summary: 'Get detailed analysis by ID (owner only)',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [
            { name: 'analysisId', in: 'path', required: true, schema: { type: 'string' } },
          ],
          responses: {
            200: { description: 'Full wallet analysis record' },
            403: { description: 'Forbidden' },
            404: { description: 'Not found' },
          },
        },
        delete: {
          tags: ['History'],
          summary: 'Delete saved analysis record (owner only)',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [
            { name: 'analysisId', in: 'path', required: true, schema: { type: 'string' } },
          ],
          responses: {
            200: { description: 'Deleted successfully' },
            403: { description: 'Forbidden' },
            404: { description: 'Not found' },
          },
        },
      },
      '/api/dashboard/metrics': {
        get: {
          tags: ['Dashboard'],
          summary: 'Aggregated risk metrics for the authenticated user',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: {
            200: { description: 'Dashboard summary metrics and chart datasets' },
            401: { description: 'Unauthorized' },
          },
        },
      },
      '/api/watchlist': {
        get: {
          tags: ['Watchlist'],
          summary: 'List saved watchlist wallets for the authenticated user with latest analysis summary',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [
            { name: 'search', in: 'query', schema: { type: 'string' } },
            { name: 'blockchain', in: 'query', schema: { type: 'string' } },
            { name: 'riskCategory', in: 'query', schema: { type: 'string', enum: ['Low', 'Medium', 'High', 'Critical', 'Not Analyzed'] } },
            { name: 'sortBy', in: 'query', schema: { type: 'string', enum: ['createdAt', 'lastAnalyzed', 'riskScore'], default: 'createdAt' } },
            { name: 'order', in: 'query', schema: { type: 'string', enum: ['asc', 'desc'], default: 'desc' } },
          ],
          responses: {
            200: { description: 'Saved watchlist wallets and summary metrics' },
            401: { description: 'Unauthorized' },
          },
        },
        post: {
          tags: ['Watchlist'],
          summary: 'Save a blockchain wallet address to the user watchlist',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['walletAddress'],
                  properties: {
                    walletAddress: { type: 'string', example: '0x7a3d91b4c2e8f0519a6d33b8472e1c4095f1e28a' },
                    blockchain: { type: 'string', enum: ['ethereum', 'polygon', 'arbitrum', 'bsc'], default: 'ethereum' },
                    label: { type: 'string', example: 'Treasury Hot Wallet' },
                    notes: { type: 'string', example: 'Monitor manually after large transfers.' },
                  },
                },
              },
            },
          },
          responses: {
            201: { description: 'Wallet added to watchlist' },
            400: { description: 'Invalid wallet address or payload' },
            401: { description: 'Unauthorized' },
            409: { description: 'Duplicate wallet entry for user and blockchain' },
          },
        },
      },
      '/api/watchlist/{id}': {
        get: {
          tags: ['Watchlist'],
          summary: 'Get a single saved watchlist wallet and its latest available analyses (owner only)',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            200: { description: 'Watchlist entry and recent analysis history' },
            403: { description: 'Forbidden' },
            404: { description: 'Watchlist entry not found' },
          },
        },
        put: {
          tags: ['Watchlist'],
          summary: 'Update custom label and notes for a watchlist entry (owner only)',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          requestBody: {
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    label: { type: 'string' },
                    notes: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: 'Watchlist entry updated' },
            403: { description: 'Forbidden' },
            404: { description: 'Not found' },
          },
        },
        delete: {
          tags: ['Watchlist'],
          summary: 'Remove a wallet from the watchlist without deleting analysis history (owner only)',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            200: { description: 'Watchlist entry removed' },
            403: { description: 'Forbidden' },
            404: { description: 'Not found' },
          },
        },
      },
      '/api/notifications': {
        get: {
          tags: ['Notifications'],
          summary: 'List authenticated user notifications with pagination and filtering',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [
            { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } },
            { name: 'status', in: 'query', schema: { type: 'string', enum: ['all', 'unread', 'read'] } },
            { name: 'type', in: 'query', schema: { type: 'string', enum: ['all', 'analysis_completed', 'high_risk', 'report_generated'] } },
          ],
          responses: {
            200: { description: 'Paginated notifications list and unreadCount' },
            401: { description: 'Unauthorized' },
          },
        },
        delete: {
          tags: ['Notifications'],
          summary: 'Clear all notifications for the authenticated user',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: {
            200: { description: 'All notifications cleared' },
            401: { description: 'Unauthorized' },
          },
        },
      },
      '/api/notifications/unread-count': {
        get: {
          tags: ['Notifications'],
          summary: 'Get unread notification count for the authenticated user',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: {
            200: { description: 'Unread count' },
            401: { description: 'Unauthorized' },
          },
        },
      },
      '/api/notifications/mark-all-read': {
        patch: {
          tags: ['Notifications'],
          summary: 'Mark all user notifications as read',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: {
            200: { description: 'All notifications marked read' },
            401: { description: 'Unauthorized' },
          },
        },
      },
      '/api/notifications/{id}/read': {
        patch: {
          tags: ['Notifications'],
          summary: 'Mark a single notification as read (owner only)',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            200: { description: 'Notification marked as read' },
            403: { description: 'Forbidden' },
            404: { description: 'Not found' },
          },
        },
      },
      '/api/notifications/{id}': {
        delete: {
          tags: ['Notifications'],
          summary: 'Delete an individual notification (owner only)',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            200: { description: 'Notification deleted' },
            403: { description: 'Forbidden' },
            404: { description: 'Not found' },
          },
        },
      },
      '/api/notifications/preferences': {
        get: {
          tags: ['Notifications'],
          summary: 'Get notification preferences for the authenticated user',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: {
            200: { description: 'Notification preferences' },
          },
        },
        put: {
          tags: ['Notifications'],
          summary: 'Update notification preferences for the authenticated user',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: {
            200: { description: 'Notification preferences updated' },
          },
        },
      },
      '/api/fund-flow/trace': {
        post: {
          tags: ['Fund Flow Tracing'],
          summary: 'Trace multi-hop fund movements from a source wallet (with optional destination wallet and filters)',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['sourceWallet'],
                  properties: {
                    sourceWallet: { type: 'string' },
                    destinationWallet: { type: 'string', nullable: true },
                    blockchain: { type: 'string', enum: ['ethereum', 'polygon', 'arbitrum', 'bsc'], default: 'ethereum' },
                    maxHops: { type: 'integer', minimum: 1, maximum: 5, default: 3 },
                    startDate: { type: 'string', nullable: true },
                    endDate: { type: 'string', nullable: true },
                    minimumValue: { type: 'number', minimum: 0, nullable: true },
                    traceDirection: { type: 'string', enum: ['both', 'outgoing', 'incoming'], default: 'both' },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: 'Fund flow graph, multi-hop paths, summaries, timeline, and unusual movement findings' },
            400: { description: 'Validation error' },
            503: { description: 'Blockchain provider unavailable or unconfigured' },
          },
        },
      },
      '/api/fund-flow/history': {
        get: {
          tags: ['Fund Flow Tracing'],
          summary: 'List saved fund flow trace investigations for the authenticated user',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: {
            200: { description: 'List of saved fund flow traces' },
            401: { description: 'Unauthorized' },
          },
        },
      },
      '/api/fund-flow/{id}': {
        get: {
          tags: ['Fund Flow Tracing'],
          summary: 'Retrieve a saved fund flow trace by ID (owner only)',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            200: { description: 'Full saved fund flow trace' },
            403: { description: 'Forbidden' },
            404: { description: 'Not found' },
          },
        },
        delete: {
          tags: ['Fund Flow Tracing'],
          summary: 'Delete a saved fund flow trace by ID (owner only)',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            200: { description: 'Deleted successfully' },
            403: { description: 'Forbidden' },
            404: { description: 'Not found' },
          },
        },
      },
      '/api/contracts/analyze': {
        post: {
          tags: ['Smart Contract Risk Analysis'],
          summary: 'Analyze a deployed smart contract address for security risks, permissions, and behavior',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['contractAddress'],
                  properties: {
                    contractAddress: { type: 'string' },
                    blockchain: { type: 'string', enum: ['ethereum', 'polygon', 'arbitrum', 'bsc'], default: 'ethereum' },
                    contractName: { type: 'string' },
                    analysisType: { type: 'string', enum: ['basic', 'vulnerability', 'permissions', 'comprehensive'], default: 'comprehensive' },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: 'Smart contract security analysis report' },
            400: { description: 'Invalid address, EOA address, or unsupported chain' },
            503: { description: 'Blockchain provider unavailable' },
          },
        },
      },
      '/api/contracts/history': {
        get: {
          tags: ['Smart Contract Risk Analysis'],
          summary: 'List authenticated user contract analysis history',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: { 200: { description: 'Contract analysis history items' }, 401: { description: 'Unauthorized' } },
        },
      },
      '/api/contracts/compare': {
        post: {
          tags: ['Smart Contract Risk Analysis'],
          summary: 'Compare two analyzed smart contracts',
          responses: { 200: { description: 'Comparison report with compatibility checks' } },
        },
      },
      '/api/contracts/{id}': {
        get: {
          tags: ['Smart Contract Risk Analysis'],
          summary: 'Retrieve a saved smart contract analysis (owner only)',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 200: { description: 'Full contract analysis' }, 403: { description: 'Forbidden' }, 404: { description: 'Not found' } },
        },
        delete: {
          tags: ['Smart Contract Risk Analysis'],
          summary: 'Delete a saved smart contract analysis (owner only)',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 200: { description: 'Deleted' } },
        },
      },
      '/api/contracts/{id}/findings': {
        get: {
          tags: ['Smart Contract Risk Analysis'],
          summary: 'Get vulnerability and behavioral findings for a contract analysis (owner only)',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 200: { description: 'Findings list' } },
        },
      },
      '/api/contracts/{id}/report': {
        get: {
          tags: ['Smart Contract Risk Analysis'],
          summary: 'Generate and download PDF Smart Contract Security Analysis Report (owner only)',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 200: { description: 'PDF security report' } },
        },
      },
      '/api/xai/explain': {
        post: {
          tags: ['Explainable AI (XAI)'],
          summary: 'Generate or retrieve SHAP / baseline feature explanation for an analyzed wallet',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    walletAnalysisId: { type: 'string' },
                    walletAddress: { type: 'string' },
                    blockchain: { type: 'string', enum: ['ethereum', 'polygon', 'arbitrum', 'bsc'] },
                    refreshAnalysis: { type: 'boolean' },
                    forceRegenerate: { type: 'boolean' },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: 'Local XAI feature contributions and narrative' },
            403: { description: 'Forbidden' },
            404: { description: 'Analysis not found' },
          },
        },
      },
      '/api/xai/history': {
        get: {
          tags: ['Explainable AI (XAI)'],
          summary: 'List persisted XAI explanations for the authenticated user',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: { 200: { description: 'XAI explanation history' } },
        },
      },
      '/api/xai/global-importance': {
        get: {
          tags: ['Explainable AI (XAI)'],
          summary: 'Retrieve global model feature importance and evaluation metrics',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: { 200: { description: 'Global explainability metrics' } },
        },
      },
      '/api/xai/compare': {
        post: {
          tags: ['Explainable AI (XAI)'],
          summary: 'Compare two analyzed wallets and their local XAI feature contributions',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: { 200: { description: 'Side-by-side XAI comparison' } },
        },
      },
      '/api/xai/{analysisId}': {
        get: {
          tags: ['Explainable AI (XAI)'],
          summary: 'Retrieve persisted XAI explanation for a wallet analysis (owner only)',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [{ name: 'analysisId', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            200: { description: 'XAI explanation details' },
            403: { description: 'Forbidden' },
            404: { description: 'Not found' },
          },
        },
      },
      '/api/wallet-relationships/analyze': {
        post: {
          tags: ['Suspicious Wallet Relationship Detection'],
          summary: 'Analyze multi-hop wallet relationships, shared counterparties, and interaction patterns',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['walletAddress'],
                  properties: {
                    walletAddress: { type: 'string' },
                    blockchain: { type: 'string', enum: ['ethereum', 'polygon', 'arbitrum', 'bsc'], default: 'ethereum' },
                    depth: { type: 'integer', minimum: 1, maximum: 3, default: 2 },
                    thresholds: { type: 'object' },
                  },
                },
              },
            },
          },
          responses: {
            200: { description: 'Relationship graph, shared counterparties, repeated relationships, patterns, and summary' },
            400: { description: 'Validation error' },
            401: { description: 'Unauthorized' },
          },
        },
      },
      '/api/wallet-relationships/history': {
        get: {
          tags: ['Suspicious Wallet Relationship Detection'],
          summary: 'List saved wallet relationship analyses for the authenticated user',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: { 200: { description: 'Paginated relationship analysis history' } },
        },
      },
      '/api/wallet-relationships/{id}': {
        get: {
          tags: ['Suspicious Wallet Relationship Detection'],
          summary: 'Retrieve a saved wallet relationship analysis (owner only)',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 200: { description: 'Full relationship analysis' } },
        },
        delete: {
          tags: ['Suspicious Wallet Relationship Detection'],
          summary: 'Delete a saved wallet relationship analysis (owner only)',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 200: { description: 'Deleted successfully' } },
        },
      },
      '/api/wallet-relationships/{id}/graph': {
        get: {
          tags: ['Suspicious Wallet Relationship Detection'],
          summary: 'Get graph nodes and edges for a relationship analysis (owner only)',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 200: { description: 'Graph nodes and edges' } },
        },
      },
      '/api/wallet-relationships/{id}/counterparties': {
        get: {
          tags: ['Suspicious Wallet Relationship Detection'],
          summary: 'Get paginated shared counterparties for a relationship analysis (owner only)',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 200: { description: 'Shared counterparties' } },
        },
      },
      '/api/wallet-relationships/{id}/patterns': {
        get: {
          tags: ['Suspicious Wallet Relationship Detection'],
          summary: 'Get paginated detected interaction patterns for a relationship analysis (owner only)',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          responses: { 200: { description: 'Detected interaction patterns' } },
        },
      },
      '/api/search': {
        get: {
          tags: ['Global Search'],
          summary: 'Search across authenticated user wallets, transactions, investigation cases, and wallet analyses',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          parameters: [
            { name: 'q', in: 'query', required: true, schema: { type: 'string', minLength: 2 } },
            { name: 'type', in: 'query', schema: { type: 'string', enum: ['all', 'wallet', 'transaction', 'case', 'analysis'], default: 'all' } },
            { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', default: 5 } },
            { name: 'chain', in: 'query', schema: { type: 'string', enum: ['all', 'ethereum', 'polygon', 'arbitrum', 'bsc'] } },
            { name: 'riskCategory', in: 'query', schema: { type: 'string', enum: ['all', 'Low', 'Medium', 'High', 'Critical'] } },
            { name: 'status', in: 'query', schema: { type: 'string' } },
          ],
          responses: {
            200: { description: 'Categorized global search results' },
            400: { description: 'Invalid or too-short search query' },
            401: { description: 'Unauthorized' },
          },
        },
      },
      '/api/risk-heatmap/overview': {
        get: {
          tags: ['Risk Heatmap'],
          summary: 'Get real data-driven overview statistics and metadata for Risk Heatmap',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: {
            200: { description: 'Heatmap overview statistics, volume by asset, available filters, and methodology' },
            401: { description: 'Unauthorized' },
          },
        },
      },
      '/api/risk-heatmap/time': {
        get: {
          tags: ['Risk Heatmap'],
          summary: 'Get time-based risk heatmap (period grid and 7x24 hour-by-day matrix)',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: { 200: { description: 'Time-based heatmap buckets and hour/day matrix' } },
        },
      },
      '/api/risk-heatmap/volume': {
        get: {
          tags: ['Risk Heatmap'],
          summary: 'Get asset-separated transaction volume heatmap with baseline spike rules',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: { 200: { description: 'Volume heatmap separated by asset symbol' } },
        },
      },
      '/api/risk-heatmap/wallets': {
        get: {
          tags: ['Risk Heatmap'],
          summary: 'Get paginated wallet-versus-time risk heatmap matrix',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: { 200: { description: 'Wallet rows x time columns matrix' } },
        },
      },
      '/api/risk-heatmap/clusters': {
        get: {
          tags: ['Risk Heatmap'],
          summary: 'Get relationship cluster heatmap derived from Network Visualization clustering',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: { 200: { description: 'Cluster metrics, member wallets, and period activity' } },
        },
      },
      '/api/risk-heatmap/anomalies': {
        get: {
          tags: ['Risk Heatmap'],
          summary: 'Get suspicious activity intensity heatmap grouped by detection method and category',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: { 200: { description: 'Category x period anomaly matrix' } },
        },
      },
      '/api/risk-heatmap/cell-details': {
        get: {
          tags: ['Risk Heatmap'],
          summary: 'Get paginated underlying transaction and anomaly evidence for a clicked heatmap cell',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: { 200: { description: 'Drill-down transactions, anomalies, and cross-module links' } },
        },
      },
      '/api/risk-heatmap/export/csv': {
        get: {
          tags: ['Risk Heatmap'],
          summary: 'Export Risk Heatmap data as CSV (formula-injection safe)',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: { 200: { description: 'CSV download' } },
        },
      },
      '/api/risk-heatmap/export/pdf': {
        post: {
          tags: ['Risk Heatmap'],
          summary: 'Export Risk Heatmap PDF report with optional SHA-256 Evidence Integrity registration',
          security: [{ bearerAuth: [] }, { cookieAuth: [] }],
          responses: { 201: { description: 'Generated PDF metadata, SHA-256 hash, and evidenceId' } },
        },
      },
    },
  },
  apis: [],
};

const swaggerSpec = swaggerJsdoc(options);

module.exports = swaggerSpec;
