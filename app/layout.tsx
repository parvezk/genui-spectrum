import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "GenUI Spectrum", template: "%s · GenUI Spectrum" },
  description:
    "One prompt answered three ways, live and side by side: Markdown text, generated HTML and an A2UI surface, each with its tokens, cost and timing.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <header className="sticky top-0 z-20 border-b border-zinc-200 bg-white/90 backdrop-blur">
          <nav className="mx-auto flex max-w-[1800px] items-center gap-6 px-4 py-3 text-sm">
            <Link href="/" className="font-semibold tracking-tight text-zinc-950">
              GenUI Spectrum
            </Link>
            <span className="text-zinc-500">Text, HTML and A2UI, generated live</span>
            <a
              href="https://github.com/parvezk/genui-spectrum"
              className="ml-auto text-zinc-500 hover:text-zinc-950"
              rel="noreferrer"
            >
              Source
            </a>
          </nav>
        </header>
        <div className="flex-1">{children}</div>
        <footer className="border-t border-zinc-200 px-4 py-4 text-center text-xs text-zinc-500">
          Every panel is generated live by Claude from real ESPN data. Nothing on this page is a saved fixture.
        </footer>
      </body>
    </html>
  );
}
