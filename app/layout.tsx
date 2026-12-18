import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import "./globals.css";

export const metadata: Metadata = {
  title: "우리 밴드 겨울 단합회 · 12월 16일",
  description: "출발지에서 중앙역까지, 여섯 명의 하루. 일정과 길찾기, 오후 4시에 열리는 마니또 앨범을 한 곳에서 만나요.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#faf9f3",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // CSP nonces must be generated per request, never reused from a static page.
  await connection();
  return <html lang="ko"><body>{children}</body></html>;
}
