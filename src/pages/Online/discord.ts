import type { DiscordSDK as Activity } from '@discord/embedded-app-sdk'

export const discordAppId = '1577623993525993523'
// Each constructor installs a window message listener for the Activity lifetime.
let connection: Activity | undefined

export async function authorizeDiscord() {
  const { DiscordSDK } = await import('@discord/embedded-app-sdk')
  const sdk = (connection ??= new DiscordSDK(discordAppId))
  await sdk.ready()
  const { code } = await sdk.commands.authorize({
    client_id: discordAppId,
    response_type: 'code',
    state: '',
    prompt: 'none',
    scope: ['identify'],
  })
  return { code, instance: sdk.instanceId }
}
