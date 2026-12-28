import 'reflect-metadata'
import { Module, RequestMethod, type DynamicModule } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { randomUUID } from 'node:crypto'
import type { Config } from './platform/config/config.js'
import { createDatabaseProbe, type DatabaseProbe } from './platform/db/probe.js'
import { HealthController, DB_PROBE } from './platform/http/health.js'
import { SafeHttpErrorFilter } from './platform/http/errors.js'

@Module({})
class AppModule {
  static withProbe(database: DatabaseProbe): DynamicModule {
    return { module: AppModule, controllers: [HealthController], providers: [{ provide: DB_PROBE, useValue: database }] }
  }
}

export interface ApiHandle {
  app: NestFastifyApplication
  close(): Promise<void>
}

export async function createApi(config: Readonly<Config>, database = createDatabaseProbe(config)): Promise<ApiHandle> {
  const adapter = new FastifyAdapter({
    logger: false,
    bodyLimit: 16 * 1024,
    trustProxy: false,
    requestIdHeader: false,
    genReqId: () => randomUUID(),
  })
  // Register before Nest routes; do not enable CORS, cookies, Swagger or business routes before authorization.
  adapter.getInstance().addHook('onRequest', async (request, reply) => {
    reply.header('x-correlation-id', request.id)
    reply.header('cache-control', 'no-store')
    reply.header('x-content-type-options', 'nosniff')
    reply.header('referrer-policy', 'no-referrer')
  })
  let app: NestFastifyApplication | undefined
  let closed: Promise<void> | undefined
  const close = () => closed ??= (async () => {
    try { await app?.close() } finally { await database.close() }
  })()
  try {
    app = await NestFactory.create<NestFastifyApplication>(AppModule.withProbe(database), adapter, {
      logger: false,
      abortOnError: false,
    })
    app.setGlobalPrefix('v1', { exclude: [
      { path: 'health/live', method: RequestMethod.GET },
      { path: 'health/ready', method: RequestMethod.GET },
    ] })
    app.useGlobalFilters(new SafeHttpErrorFilter())
    await app.init()
    await adapter.getInstance().ready()
    return { app, close }
  } catch (error) {
    await close().catch(() => {})
    throw error
  }
}
