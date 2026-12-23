import { router } from 'expo-router'

/** Close this screen. One opened by a link may have nothing under it but Home. */
export function goBack(): void {
  if (router.canGoBack()) router.back()
  else router.dismissTo('/')
}
