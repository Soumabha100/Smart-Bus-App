/**
 * Encodes a (stopId, cityId) composite key identically to Java
 * AdminCatalogResourceService.encodeCompositeStopCity(stopId, cityId).
 */
export function encodeStopCityKey(stopId: string, cityId: string): string {
  const bytes = new TextEncoder().encode(`${stopId}\0${cityId}`)
  let binary = ''
  bytes.forEach((b) => {
    binary += String.fromCharCode(b)
  })
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
