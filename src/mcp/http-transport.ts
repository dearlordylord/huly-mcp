/**
 * HTTP transport for MCP server using Streamable HTTP protocol.
 *
 * Uses SDK's StreamableHTTPServerTransport with Express.
 * Stateless mode: each request creates a new transport instance.
 *
 * @module
 */
import { timingSafeEqual } from "node:crypto"
import type http from "node:http"

import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js"
import type { Server } from "@modelcontextprotocol/sdk/server/index.js"
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js"
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js"
import type { Scope } from "effect"
import { Context, Effect, Layer, Schema } from "effect"
import type { Express, Request, Response } from "express"

import { dispatchMcp2026Request, shouldDispatchMcp2026Request } from "./http-2026-dispatcher.js"
import type { McpProtocolHandlers } from "./protocol-handlers.js"

export const DEFAULT_HTTP_PORT = 3000
const HTTP_OK = 200
const HTTP_METHOD_NOT_ALLOWED = 405
const HTTP_UNAUTHORIZED = 401
const HTTP_INTERNAL_SERVER_ERROR = 500
const SSE_HEARTBEAT_INTERVAL_MS = 15_000
// Padding comment large enough to blow past intermediary buffer thresholds so the
// stream's 200 + headers reach the client immediately. Streaming proxies
// (Cloudflare, nginx) withhold a body-less streaming response until the first
// bytes arrive, which hangs clients that open this stream during their handshake.
const SSE_STREAM_PREAMBLE = `:${" ".repeat(2048)}\n\n`
const writeStderr = (message: string): void => {
  process.stderr.write(message)
}

/**
 * Open the standalone GET SSE stream.
 *
 * Clients open GET /mcp to receive server-initiated messages and treat a 405
 * there as a fatal connection error, so the endpoint must return a live SSE
 * stream even though this stateless server never pushes session-scoped messages.
 * We flush a padded comment immediately (defeating proxy response buffering) and
 * heartbeat periodically to keep the connection from being reaped while idle.
 */
const openStandaloneSseStream = (req: Request, res: Response): void => {
  res.writeHead(HTTP_OK, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    // identity encoding stops a compression middleware from gzip-buffering the stream.
    "Content-Encoding": "identity",
    // Disable proxy response buffering (honored by nginx and compatibles).
    "X-Accel-Buffering": "no"
  })
  // Put the headers on the wire immediately; writeHead alone can be lazy in Node.
  res.flushHeaders()
  res.write(SSE_STREAM_PREAMBLE)

  const heartbeat = setInterval(() => {
    res.write(": ping\n\n")
  }, SSE_HEARTBEAT_INTERVAL_MS)

  const stop = (): void => {
    clearInterval(heartbeat)
  }
  req.on("close", stop)
  res.on("close", stop)
}

/**
 * HTTP transport configuration.
 */
interface HttpTransportConfig {
  readonly port: number
  readonly host: string
  readonly authToken?: string | undefined
}

/**
 * Error during HTTP transport operations.
 */
export class HttpTransportError extends Schema.TaggedError<HttpTransportError>()(
  "HttpTransportError",
  {
    message: Schema.String,
    cause: Schema.optional(Schema.Defect)
  }
) {}

/**
 * HTTP server abstraction for DI/testing.
 */
export interface HttpServerFactory {
  /**
   * Create an Express app configured for MCP.
   */
  readonly createApp: (host: string) => Express

  /**
   * Start listening on the given port/host.
   * Returns the underlying http.Server for shutdown.
   */
  readonly listen: (
    app: Express,
    port: number,
    host: string
  ) => Effect.Effect<http.Server, HttpTransportError>

  readonly writeError?: (message: string) => void
}

/**
 * Default HTTP server factory using SDK's createMcpExpressApp.
 */
const defaultHttpServerFactory: HttpServerFactory = {
  createApp: (host: string) => createMcpExpressApp({ host }),

  listen: (app, port, host) =>
    Effect.async<http.Server, HttpTransportError>((resume) => {
      const server = app.listen(port, host, (error?: Error) => {
        if (error) {
          resume(
            Effect.fail(
              new HttpTransportError({
                message: `Failed to start HTTP server on ${host}:${port}: ${error.message}`,
                cause: error
              })
            )
          )
        } else {
          resume(Effect.succeed(server))
        }
      })
    }),

  writeError: writeStderr
}

export interface HttpTransportDependencies {
  readonly createTransport: () => StreamableHTTPServerTransport
  readonly writeError: (message: string) => void
}

type HttpProtocolHandlerFactory = (req: Request) => McpProtocolHandlers

const defaultTransportDependencies: HttpTransportDependencies = {
  createTransport: () => new StreamableHTTPServerTransport({}),
  writeError: writeStderr
}

const activeAuthToken = (authToken: string | undefined): string | undefined => {
  const trimmed = authToken?.trim()
  return trimmed === undefined || trimmed === "" ? undefined : trimmed
}

const extractBearerToken = (authorization: unknown): string | undefined => {
  if (typeof authorization !== "string") return undefined

  const match = /^Bearer ([^ ]+)$/iu.exec(authorization)
  return match?.[1]
}

const tokenMatches = (received: string, expected: string): boolean => {
  const receivedBuffer = Buffer.from(received, "utf8")
  const expectedBuffer = Buffer.from(expected, "utf8")
  if (receivedBuffer.length !== expectedBuffer.length) return false
  return timingSafeEqual(receivedBuffer, expectedBuffer)
}

const isAuthorizedMcpRequest = (req: Request, authToken: string | undefined): boolean => {
  const expected = activeAuthToken(authToken)
  if (expected === undefined) return true

  const received = extractBearerToken(req.headers.authorization)
  return received !== undefined && tokenMatches(received, expected)
}

const writeUnauthorized = (res: Response): void => {
  res.setHeader("WWW-Authenticate", "Bearer")
  res.status(HTTP_UNAUTHORIZED).json({
    jsonrpc: "2.0",
    error: { code: -32000, message: "Unauthorized" },
    id: null
  })
}

const writeMethodNotAllowed = (res: Response, message: string): void => {
  res.status(HTTP_METHOD_NOT_ALLOWED).json({
    jsonrpc: "2.0",
    error: {
      code: -32000,
      message
    },
    id: null
  })
}

/**
 * Service tag for HTTP server factory - allows DI for testing.
 */
export class HttpServerFactoryService extends Context.Tag("@hulymcp/HttpServerFactory")<
  HttpServerFactoryService,
  HttpServerFactory
>() {
  static readonly defaultLayer: Layer.Layer<HttpServerFactoryService> = Layer.succeed(
    HttpServerFactoryService,
    defaultHttpServerFactory
  )
}

/**
 * Create HTTP request handlers for the MCP endpoint.
 * Uses stateless mode - each request creates a new server/transport pair.
 *
 * @param createServer - Factory function to create MCP Server instance per request
 */
export const createMcpHandlers = (
  createServer: (req: Request) => Server,
  dependencies: HttpTransportDependencies = defaultTransportDependencies,
  authToken?: string,
  createProtocolHandlers?: HttpProtocolHandlerFactory
): {
  post: (req: Request, res: Response) => Promise<void>
  get: (req: Request, res: Response) => void
  delete: (req: Request, res: Response) => void
} => {
  const post = async (req: Request, res: Response): Promise<void> => {
    try {
      if (!isAuthorizedMcpRequest(req, authToken)) {
        writeUnauthorized(res)
        return
      }

      if (createProtocolHandlers !== undefined && shouldDispatchMcp2026Request(req)) {
        await dispatchMcp2026Request(req, res, createProtocolHandlers(req))
        return
      }

      const server = createServer(req)
      // Stateless mode: no session ID generator, each request is independent
      const transport = dependencies.createTransport()

      // SDK's StreamableHTTPServerTransport declares `implements Transport` but its
      // property types (onmessage, send options) don't satisfy Transport under
      // exactOptionalPropertyTypes. SDK bug — safe because the class genuinely
      // implements the interface at runtime.
      // eslint-disable-next-line no-restricted-syntax -- see above
      await server.connect(transport as Transport)
      await transport.handleRequest(req, res, req.body)

      req.on("close", () => {
        transport.close().catch((err) => {
          dependencies.writeError(`Transport cleanup error: ${String(err)}\n`)
        })
        server.close().catch((err) => {
          dependencies.writeError(`Server cleanup error: ${String(err)}\n`)
        })
      })
    } catch (error) {
      if (!res.headersSent) {
        res.status(HTTP_INTERNAL_SERVER_ERROR).json({
          jsonrpc: "2.0",
          error: {
            code: -32603,
            message: `Internal server error: ${String(error)}`
          },
          id: null
        })
      }
    }
  }

  const get = (req: Request, res: Response): void => {
    if (!isAuthorizedMcpRequest(req, authToken)) {
      writeUnauthorized(res)
      return
    }

    openStandaloneSseStream(req, res)
  }

  const del = (req: Request, res: Response): void => {
    if (!isAuthorizedMcpRequest(req, authToken)) {
      writeUnauthorized(res)
      return
    }

    writeMethodNotAllowed(res, "Method not allowed (stateless mode - no sessions)")
  }

  return { post, get, delete: del }
}

const LOGGED_REQUEST_HEADERS = [
  "mcp-method",
  "mcp-protocol-version",
  "mcp-session-id",
  "accept",
  "content-type",
  "authorization",
  "user-agent"
] as const

const describeHeaderValue = (name: string, value: unknown): string => {
  // Never log credential material — record only that the header was present.
  if (name === "authorization") return "<present>"
  return Array.isArray(value) ? value.join(",") : String(value)
}

const describeRequestHeaders = (req: Request): string =>
  LOGGED_REQUEST_HEADERS
    .filter((name) => req.headers[name] !== undefined)
    .map((name) => `${name}=${describeHeaderValue(name, req.headers[name])}`)
    .join(" ")

const describeRequestBody = (body: unknown): string => {
  if (typeof body !== "object" || body === null) return ""
  const method = Reflect.get(body, "method")
  return typeof method === "string" ? ` jsonrpc-method=${method}` : ""
}

/**
 * Express middleware that logs one line per request to stderr.
 *
 * Enabled by setting MCP_LOG_REQUESTS=1. Self-hosted deployments otherwise have
 * no way to tell whether a client's requests are reaching the server at all, or
 * what protocol version and headers it negotiates with — which makes connection
 * failures behind a proxy impossible to diagnose from the server side.
 */
export const createRequestLogger = (
  write: (message: string) => void
): (req: Request, res: Response, next: () => void) => void =>
(req, res, next) => {
  const path = req.originalUrl
  write(`--> ${req.method} ${path} ${describeRequestHeaders(req)}${describeRequestBody(req.body)}\n`)
  res.on("finish", () => {
    write(`<-- ${req.method} ${path} ${res.statusCode}\n`)
  })
  next()
}

const requestLoggingEnabled = (): boolean => {
  const flag = process.env["MCP_LOG_REQUESTS"]?.trim()
  return flag !== undefined && flag !== "" && flag !== "0" && flag.toLowerCase() !== "false"
}

/**
 * Close an HTTP server with proper error handling.
 */
const closeHttpServer = (
  server: http.Server
): Effect.Effect<void, HttpTransportError> =>
  Effect.async<void, HttpTransportError>((resume) => {
    server.close((err?: Error) => {
      if (err) {
        resume(
          Effect.fail(
            new HttpTransportError({
              message: `Error closing HTTP server: ${err.message}`,
              cause: err
            })
          )
        )
      } else {
        resume(Effect.void)
      }
    })
  })

/**
 * Start an HTTP transport server.
 *
 * @param config - HTTP transport configuration
 * @param createServer - Factory to create MCP Server instances
 * @returns Effect that completes when server is stopped (via interrupt)
 */
export const startHttpTransport = (
  config: HttpTransportConfig,
  createServer: (req: Request) => Server,
  dependencies?: Partial<HttpTransportDependencies>,
  createProtocolHandlers?: HttpProtocolHandlerFactory
): Effect.Effect<void, HttpTransportError, HttpServerFactoryService | Scope.Scope> =>
  Effect.gen(function*() {
    const factory = yield* HttpServerFactoryService
    const writeError: (message: string) => void = dependencies?.writeError ?? factory.writeError ?? writeStderr

    const app = factory.createApp(config.host)
    const handlers = createMcpHandlers(
      createServer,
      {
        createTransport: dependencies?.createTransport ?? defaultTransportDependencies.createTransport,
        writeError
      },
      config.authToken,
      createProtocolHandlers
    )
    if (requestLoggingEnabled()) {
      app.use(createRequestLogger(writeError))
      writeError("MCP request logging enabled (MCP_LOG_REQUESTS)\n")
    }

    app.post("/mcp", handlers.post)
    app.get("/mcp", handlers.get)
    app.delete("/mcp", handlers.delete)

    yield* Effect.acquireRelease(
      factory.listen(app, config.port, config.host),
      (srv) =>
        closeHttpServer(srv).pipe(
          Effect.catchAll((err) =>
            Effect.sync(() => {
              writeError(`Server close error: ${err.message}\n`)
            })
          )
        )
    )

    // Log startup (to stderr, not stdout which is reserved)
    yield* Effect.sync(() => {
      writeError(`MCP HTTP server listening on http://${config.host}:${config.port}/mcp\n`)
    })

    yield* Effect.async<void, never>((resume) => {
      const cleanup = () => {
        process.off("SIGINT", shutdown)
        process.off("SIGTERM", shutdown)
      }

      const shutdown = () => {
        cleanup()
        resume(Effect.void)
      }

      process.on("SIGINT", shutdown)
      process.on("SIGTERM", shutdown)

      return Effect.sync(cleanup)
    })
  })
