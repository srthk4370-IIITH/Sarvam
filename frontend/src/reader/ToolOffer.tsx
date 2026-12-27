/**
 * Tool offers now arrive through the one moment queue (GET /books/{id}/moments, see @/moments). These keep the
 * reader page's old call sites working and render nothing.
 */
export function useToolOffer(..._: unknown[]) {
  return null;
}

export function ToolOfferCard(_: { tool: ReturnType<typeof useToolOffer> }) {
  return null;
}
