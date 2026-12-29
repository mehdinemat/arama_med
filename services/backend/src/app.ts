import 'reflect-metadata'
import { Module, RequestMethod, type DynamicModule } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { Config } from './platform/config/config.js'
import { createDatabaseProbe, type DatabaseProbe } from './platform/db/probe.js'
import { HealthController, DB_PROBE } from './platform/http/health.js'
import { SafeHttpErrorFilter } from './platform/http/errors.js'
import { IamController, IAM_SERVICE } from './modules/iam/controller.js'
import { IamService, type OtpDelivery } from './modules/iam/service.js'

@Module({})
class AppModule {
  static withProbe(database: DatabaseProbe, iam?: IamService): DynamicModule {
    return { module: AppModule, controllers: [HealthController, ...(iam ? [IamController] : [])], providers: [{ provide: DB_PROBE, useValue: database }, ...(iam ? [{provide:IAM_SERVICE,useValue:iam}] : [])] }
  }
}

export interface ApiHandle {
  app: NestFastifyApplication
  close(): Promise<void>
}

export async function createApi(config: Readonly<Config>, database = createDatabaseProbe(config), delivery?: OtpDelivery): Promise<ApiHandle> {
  const tls=config.iam?.web
  // Explicit local TLS only. Do not trust forwarded protocol/host headers.
  const https=tls?{key:await readFile(tls.keyFile),cert:await readFile(tls.certFile),minVersion:'TLSv1.2' as const}:undefined
  const adapter = new FastifyAdapter({
    ...(https?{https}:{}),
    logger: false,
    bodyLimit: 16 * 1024,
    trustProxy: false,
    requestIdHeader: false,
    genReqId: () => randomUUID(),
  })
  if(config.iam) adapter.getInstance().addContentTypeParser('application/octet-stream',{parseAs:'buffer',bodyLimit:8192},(_request,body,done)=>done(null,body))
  // Register before Nest routes; CORS remains disabled; cookie sessions are explicitly TLS/Origin gated.
  adapter.getInstance().addHook('onRequest', async (request, reply) => {
    reply.header('x-correlation-id', request.id)
    reply.header('cache-control', 'no-store')
    reply.header('x-content-type-options', 'nosniff')
    reply.header('referrer-policy', 'no-referrer')
  })
  const iam = config.iam ? new IamService(config, delivery) : undefined
  let app: NestFastifyApplication | undefined
  let closed: Promise<void> | undefined
  const close = () => closed ??= (async () => {
    try { await app?.close() } finally { await Promise.all([database.close(), iam?.close()]) }
  })()
  try {
    app = await NestFactory.create<NestFastifyApplication>(AppModule.withProbe(database, iam), adapter, {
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
