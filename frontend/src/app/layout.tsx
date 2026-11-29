import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

// Load Inter (clean UI text) and JetBrains Mono (terminal commands & error codes)
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Incident Triage Agent | Autonomous SRE Copilot",
  description:
    "Self-correcting Agentic RAG platform that diagnoses production outages with hybrid search, human-in-the-loop safety gates, and verified citations.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`dark ${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-surface-container-lowest text-on-surface font-sans flex flex-col">
        {children}
      </body>
    </html>
  );
}
