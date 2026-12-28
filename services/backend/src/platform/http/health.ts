import { Controller, Get, Inject, Res } from '@nestjs/common'
import type { FastifyReply } from 'fastify'
import type { DatabaseProbe } from '../db/probe.js'

export const DB_PROBE = Symbol('DB_PROBE')

@Controller('health')
export class HealthController {
  constructor(@Inject(DB_PROBE) private readonly database: DatabaseProbe) {}

  @Get('live')
  live() {
    return { status: 'ok' } as const
  }

  @Get('ready')
  async ready(@Res({ passthrough: true }) reply: FastifyReply) {
    // Only infrastructure readiness; domain endpoints, migrations and jobs aren't implemented.
    const available = (await this.database.check()) === 'available'
    reply.code(available ? 200 : 503)
    return { status: available ? 'ok' : 'unavailable' }
  }
}
