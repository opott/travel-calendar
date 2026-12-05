import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Travel calendar", robots: { index: false } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB">
      <body>
        <ClerkProvider>{children}</ClerkProvider>
        <footer>
          Public transport data: <a href="https://transitous.org/sources/">Transitous sources</a>. Map data{" "}
          <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>. Road routing: TomTom.
        </footer>
      </body>
    </html>
  );
}
