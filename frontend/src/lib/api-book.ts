/** The book page and its reviews (PRD 7.15, FY4), typed from backend/SOCIAL_API.md. */
import type { Category } from "@/lib/api-catalogue";
import { req, type UserCard } from "@/lib/api-social";
import { send } from "@/lib/api-you";

export type ReviewSummary = { count: number; average: number | null };
export type BookPageData = {
  work_id: string;
  gutenberg_id: number | null;
  /** set when the book is on the shelf */
  book_id: string | null;
  title: string;
  author: string | null;
  category: Category | null;
  subgenre: string | null;
  language: string | null;
  cover: string | null;
  description: string;
  description_source: "gutenberg" | "ai" | "shelf" | null;
  chapters: number | null;
  reviews: ReviewSummary;
};
export type Review = {
  id: string;
  user: UserCard;
  rating: number;
  text: string;
  at: number;
  edited_at: number | null;
  helpful: number;
  my_helpful: boolean; read_all?: boolean;
  mine: boolean;
};
export type ReviewSort = "newest" | "helpful";
export type ReviewList = ReviewSummary & { reviews: Review[]; mine: Review | null };

const e = encodeURIComponent;

export const bookApi = {
  page: (gid: string | undefined, bookId: string | undefined) => req<BookPageData>(gid ? `/book-page/${e(gid)}` : `/book-page/shelf/${e(bookId ?? "")}`),
  reviews: (workId: string, sort: ReviewSort) => req<ReviewList>(`/works/${e(workId)}/reviews?sort=${sort}`),
  write: (workId: string, rating: number, text: string) => req<Review>(`/works/${e(workId)}/reviews`, send("POST", { rating, text })),
  remove: (workId: string) => req<{ ok: boolean }>(`/works/${e(workId)}/reviews`, { method: "DELETE" }),
  helpful: (id: string) => req<{ helpful: number; my_helpful: boolean }>(`/reviews/${e(id)}/helpful`, send("POST", {})),
};
