import { Catch, HttpException, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common'
import type { FastifyReply, FastifyRequest } from 'fastify'

const safeErrors: Readonly<Record<number, readonly [string, string]>> = {
  400: ['invalid_request', 'Invalid request'],
  401: ['unauthenticated', 'Authentication required'],
  403: ['forbidden', 'Forbidden'],
  404: ['not_found', 'Not found'],
  409: ['invalid_transition', 'Conflict'],
  412: ['revision_conflict', 'Precondition failed'],
  413: ['limit_exceeded', 'Request too large'],
  415: ['invalid_request', 'Unsupported content type'],
  422: ['invalid_request', 'Invalid request'],
  429: ['rate_limited', 'Too many requests'],
  500: ['temporarily_unavailable', 'Temporarily unavailable'],
  503: ['temporarily_unavailable', 'Temporarily unavailable'],
}

export class SlotUnavailableError extends HttpException { constructor(){super('Requested time is unavailable',409)} }

@Catch()
export class SafeHttpErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp()
    const reply = context.getResponse<FastifyReply>()
    const request = context.getRequest<FastifyRequest>()
    if (reply.sent) return
    const proposed = error instanceof HttpException ? error.getStatus() : 500
    const status = Object.hasOwn(safeErrors, proposed) ? proposed : 500
    const [code, message] = error instanceof SlotUnavailableError ? ['slot_unavailable','Requested time is unavailable'] : safeErrors[status] ?? safeErrors[500]!
    if (status === 429) reply.header('retry-after', '30')
    // Never echo exception messages, raw URL, raw validation errors or request body.
    void reply.code(status).send({ code, message, correlationId: request.id })
  }
}
