"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, type BookSummary, type Language } from "@/lib/api";

export default function Library() {
  const [books, setBooks] = useState<BookSummary[]>([]);
  const [languages, setLanguages] = useState<Language[]>([]);
  const [bookLanguage, setBookLanguage] = useState("en-IN");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.books().then(setBooks).catch((e) => setError(e.message));
    api.languages().then(setLanguages).catch(() => {});
  }, []);

  async function upload() {
    if (!file) return;
    setUploading(true);
    setError("");
    try {
      const book = await api.upload(file, bookLanguage);
      setBooks((b) => [book, ...b.filter((x) => x.id !== book.id)]);
      setFile(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f7f1e3] px-6 py-10 text-[#2b2118]">
      <div className="mx-auto max-w-3xl">
        <h1 className="font-serif text-4xl">Your library</h1>
        <p className="mt-2 text-[#6b5a48]">Bring any book. Read it or listen to it in your language.</p>

        <section className="mt-8 rounded-xl border border-[#d8cbb3] bg-[#fffaf0] p-5 shadow-sm">
          <h2 className="font-serif text-xl">Add a book</h2>
          <p className="mt-1 text-sm text-[#6b5a48]">PDF, EPUB or TXT. Scanned pages and photos are coming next.</p>
          <div className="mt-4 flex flex-wrap items-end gap-4">
            <label className="block">
              <span className="text-sm font-medium">File</span>
              <input
                type="file"
                accept=".pdf,.epub,.txt"
                className="mt-1 block text-sm file:mr-3 file:rounded-md file:border-0 file:bg-[#e9dcc3] file:px-3 file:py-2"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>
            <label className="block">
              <span className="text-sm font-medium">Book is written in</span>
              <select
                className="mt-1 block rounded-lg border border-[#d8cbb3] bg-white px-3 py-2"
                value={bookLanguage}
                onChange={(e) => setBookLanguage(e.target.value)}
              >
                {(languages.length ? languages : [{ code: "en-IN", name: "English" }]).map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              onClick={upload}
              disabled={!file || uploading}
              className="rounded-lg bg-[#a5733b] px-5 py-2 font-medium text-white disabled:opacity-50"
            >
              {uploading ? "Reading your book…" : "Add to library"}
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-4 rounded-lg bg-red-100 p-3 text-red-800">
              {error}
            </p>
          )}
        </section>

        <section className="mt-10 grid gap-4 sm:grid-cols-2">
          {books.length === 0 && <p className="text-[#6b5a48]">No books yet. Add one above.</p>}
          {books.map((b) => (
            <Link
              key={b.id}
              href={`/read/${b.id}`}
              className="group rounded-xl border border-[#d8cbb3] bg-[#fffaf0] p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="font-serif text-xl group-hover:text-[#a5733b]">{b.title}</div>
              {b.author && <div className="text-sm text-[#6b5a48]">{b.author}</div>}
              <div className="mt-3 text-xs uppercase tracking-wide text-[#8a7862]">
                {b.chapters} chapters · {b.format}
              </div>
            </Link>
          ))}
        </section>
      </div>
    </main>
  );
}
