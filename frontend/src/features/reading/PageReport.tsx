import { readingApi } from "@/lib/api-reading";
import { Empty, Loaded, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { PageGrid } from "./Digitise";

export default function PageReport({ bookId }: FeatureProps) {
  const state = useLoad(() => readingApi.pageReport(bookId), [bookId]);
  if (!bookId) return <Empty>Open a scanned book to see how each page came through.</Empty>;
  return (
    <Loaded state={state} label="opening the page report…">
      {(r) => (r.pages.length ? <PageGrid report={r} /> : <Empty>{r.summary || "No scanned pages here; every line came as text."}</Empty>)}
    </Loaded>
  );
}
