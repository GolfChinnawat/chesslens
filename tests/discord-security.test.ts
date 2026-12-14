import { expect, it, vi } from 'vitest'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  DiscordSDK,
  DiscordSDKMock,
  Responses,
} from '@discord/embedded-app-sdk'

const requireFile = createRequire(import.meta.url)
for (const file of [
  'output/lib/zod/lib/index.mjs',
  'output/lib/zod/lib/index.cjs',
  'node_modules/zod/v3/types.js',
  'node_modules/zod/v3/types.cjs',
]) {
  const path = resolve('node_modules/@discord/embedded-app-sdk', file)
  for (const asyncMode of [false, true]) {
    it(file + ' async=' + asyncMode, async () => {
      const z = file.endsWith('.cjs')
        ? requireFile(path)
        : await import(/* @vite-ignore */ pathToFileURL(path).href)
      const item = vi.fn(() => true)
      const outer = vi.fn(() => true)
      const value = z.string().refine(asyncMode ? async () => item() : item)
      for (const set of [false, true]) {
        const input = (...values: string[]) => (set ? new Set(values) : values)
        for (const exact of [true, false]) {
          const base = set ? z.set(value) : z.array(value)
          const schema = (
            exact ? (set ? base.size(2) : base.length(2)) : base.max(2)
          ).refine(outer)
          const parse = (v: unknown) =>
            asyncMode ? schema.safeParseAsync(v) : schema.safeParse(v)
          expect((await parse(input('a', 'b'))).data).toEqual(input('a', 'b'))
          expect((await parse(input('a'))).success).toBe(!exact)
          expect((await parse(42)).success).toBe(false)
          item.mockClear()
          outer.mockClear()
          const result = await parse(input('a', 'b', 'c'))
          expect(result.error.issues).toMatchObject([
            { code: 'too_big', maximum: 2 },
          ])
          expect(item).not.toHaveBeenCalled()
          expect(outer).not.toHaveBeenCalled()
        }
      }
    })
  }
}
it('loads Discord and validates mock authorization responses', async () => {
  expect(typeof DiscordSDK).toBe('function')
  const sdk = new DiscordSDKMock('1', '2', '3', '4')
  await sdk.ready()
  const options = {
    client_id: '1',
    response_type: 'code' as const,
    scope: ['identify' as const],
  }
  const response = await sdk.commands.authorize(options)
  expect(Responses.AuthorizeResponse.parse(response)).toEqual(response)
  expect(Responses.AuthorizeResponse.safeParse({ code: 42 }).success).toBe(
    false,
  )
  vi.spyOn(sdk.commands, 'authorize').mockRejectedValueOnce(new Error('denied'))
  await expect(sdk.commands.authorize(options)).rejects.toThrow('denied')
})
