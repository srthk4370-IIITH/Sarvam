/** The route to a book's page (FY4): the catalogue number when it has one, else the shelf copy. */
export function bookPageLink(b: { gutenberg_id?: number | null; book_id?: string | null }): string {
  if (b.gutenberg_id) return `/book/${b.gutenberg_id}`;
  if (b.book_id) return `/book/shelf/${encodeURIComponent(b.book_id)}`;
  return "/library";
}
