import crypto from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { authenticateBearer, runWithAuthContext } from '../middleware/auth.js';
import { CommerceGuardrailError } from '../services/security.js';
import { MCP_TOOLS, executeMcpToolByName } from './tools.js';

const sessions = new Map();

function getAuthenticatedUserId(extra) {
  const fromExtra = extra?.authInfo?.extra?.userId;
  if (typeof fromExtra === 'string' && fromExtra.length > 0) return fromExtra;
  if (extra?.authInfo?.clientId) return extra.authInfo.clientId;
  throw new CommerceGuardrailError('UNAUTHORIZED', 'Authenticated user context missing.', 401);
}

export function createTwiggyMcpServer() {
  const server = new McpServer({
    name: 'twiggy-genie-mcp',
    version: '1.0.0',
  });

  for (const tool of MCP_TOOLS) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.schema.shape,
        outputSchema: tool.outputSchema.shape,
        annotations: {
          ...(tool.readOnlyHint !== undefined ? { readOnlyHint: tool.readOnlyHint } : {}),
          ...(tool.destructiveHint !== undefined ? { destructiveHint: tool.destructiveHint } : {}),
        },
      },
      async (args, extra) => {
        try {
          const userId = getAuthenticatedUserId(extra);
          const outcome = await executeMcpToolByName(userId, tool.name, args);
          if (outcome.ok) {
            return {
              content: [{ type: 'text', text: JSON.stringify(outcome.data, null, 2) }],
              structuredContent: outcome.data,
            };
          }
          return {
            isError: true,
            content: [{ type: 'text', text: JSON.stringify(outcome.error, null, 2) }],
          };
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Unexpected MCP tool error';
          return {
            isError: true,
            content: [{ type: 'text', text: JSON.stringify({ error: 'INTERNAL_ERROR', message }) }],
          };
        }
      }
    );
  }

  return server;
}

export async function handleMcpRequest(req, res) {
  let auth;
  let rawToken = '';
  try {
    const authHeader = req.headers.authorization;
    auth = await authenticateBearer(authHeader);
    rawToken = authHeader.split(/\s+/)[1] ?? '';
  } catch (err) {
    res.status(401).json({
      jsonrpc: '2.0',
      error: {
        code: -32001,
        message: err instanceof Error ? err.message : 'Unauthorized',
      },
      id: null,
    });
    return;
  }

  req.auth = {
    token: rawToken,
    clientId: auth.userId,
    scopes: ['mcp:commerce'],
    extra: {
      userId: auth.userId,
      email: auth.email,
      isEvalUser: auth.isEvalUser,
    },
  };

  const sessionIdHeader = req.headers['mcp-session-id'];
  const sessionId = typeof sessionIdHeader === 'string' ? sessionIdHeader : undefined;

  try {
    await runWithAuthContext(auth, async () => {
      if (sessionId) {
        const existing = sessions.get(sessionId);
        if (existing) {
          if (existing.userId !== auth.userId) {
            res.status(403).json({
              jsonrpc: '2.0',
              error: { code: -32003, message: 'Forbidden: MCP session belongs to another user' },
              id: null,
            });
            return;
          }
          await existing.transport.handleRequest(req, res, req.body);
          return;
        }

        if (process.env.VERCEL && req.method === 'POST') {
          const server = createTwiggyMcpServer();
          const transport = new StreamableHTTPServerTransport({
            sessionIdGenerator: undefined,
          });
          res.on('close', () => {
            void transport.close();
            void server.close();
          });
          await server.connect(transport);
          await transport.handleRequest(req, res, req.body);
          return;
        }

        res.status(404).json({
          jsonrpc: '2.0',
          error: { code: -32001, message: 'MCP session not found' },
          id: null,
        });
        return;
      }

      if (req.method === 'POST' && isInitializeRequest(req.body)) {
        const server = createTwiggyMcpServer();
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => crypto.randomUUID(),
          onsessioninitialized: (newSessionId) => {
            sessions.set(newSessionId, {
              userId: auth.userId,
              server,
              transport,
              createdAt: Date.now(),
            });
          },
          onsessionclosed: (closedSessionId) => {
            sessions.delete(closedSessionId);
          },
        });

        transport.onclose = () => {
          if (transport.sessionId) {
            sessions.delete(transport.sessionId);
          }
        };

        await server.connect(transport);
        await transport.handleRequest(req, res, req.body);
        return;
      }

      if (req.method === 'POST') {
        const server = createTwiggyMcpServer();
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: undefined,
        });
        res.on('close', () => {
          void transport.close();
          void server.close();
        });
        await server.connect(transport);
        await transport.handleRequest(req, res, req.body);
        return;
      }

      res.status(400).json({
        jsonrpc: '2.0',
        error: { code: -32000, message: 'Bad Request: Missing mcp-session-id header' },
        id: null,
      });
    });
  } catch (err) {
    console.error('[MCP] Request handling error:', err);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32603, message: 'Internal MCP server error' },
        id: null,
      });
    }
  }
}

