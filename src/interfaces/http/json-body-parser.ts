import type { FastifyInstance } from 'fastify'

export const registerJsonBodyParser = (app: FastifyInstance): void => {
  app.removeContentTypeParser('application/json')
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_request, body, done) => {
    const rawBody = typeof body === 'string' ? body : body.toString('utf8')
    if (rawBody.length === 0) {
      done(null, undefined)
      return
    }

    try {
      done(null, JSON.parse(rawBody) as unknown)
    } catch (error) {
      const parseError = error instanceof Error ? error : new Error('Invalid JSON')
      ;(parseError as { statusCode?: number }).statusCode = 400
      done(parseError, undefined)
    }
  })
}
